import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  iterateAllMembers,
  iterateAllEnrollments,
  formatPhone,
  type CursEducaMember,
  type CursEducaEnrollment,
} from "@/services/curseduca";
import * as clint from "@/services/clint";

export async function POST(req: NextRequest) {
  try {
    // Validate DB connection first
    try {
      await prisma.csMember.count();
    } catch (dbErr) {
      console.error("Database connection failed:", dbErr);
      return NextResponse.json(
        {
          error: "Database not available",
          details: "Certifique-se de que o banco esta rodando. Execute: npx prisma dev",
          hint: "O comando 'npx prisma dev' inicia um PostgreSQL local automaticamente.",
        },
        { status: 503 }
      );
    }

    const results = {
      curseduca: { imported: 0, updated: 0, errors: 0, total: 0 },
      enrollments: { imported: 0, updated: 0, errors: 0 },
      clint: { linked: 0, errors: 0 },
      distribution: { assigned: 0 },
    };

    // ========== STEP 1: Sync members from Curseduca ==========
    for await (const batch of iterateAllMembers(100)) {
      for (const member of batch) {
        results.curseduca.total++;
        try {
          await syncMember(member, results);
        } catch (err) {
          results.curseduca.errors++;
          if (results.curseduca.errors <= 3) {
            console.error(`Sync member ${member.id} failed:`, err);
          }
        }
      }
    }

    // ========== STEP 2: Sync enrollments from Curseduca ==========
    // Only sync first 5000 most recent for performance
    let enrollmentCount = 0;
    const maxEnrollments = 5000;

    for await (const batch of iterateAllEnrollments(100)) {
      for (const enrollment of batch) {
        if (enrollmentCount >= maxEnrollments) break;
        try {
          await syncEnrollment(enrollment, results);
          enrollmentCount++;
        } catch (err) {
          results.enrollments.errors++;
        }
      }
      if (enrollmentCount >= maxEnrollments) break;
    }

    // ========== STEP 3: Try to link Clint contacts ==========
    try {
      await linkClintContacts(results);
    } catch (err) {
      console.error("Clint linking failed:", err);
      results.clint.errors++;
    }

    // ========== STEP 4: Auto-distribute students without CSM ==========
    await distributeStudents(results);

    // ========== STEP 5: Recalculate health scores ==========
    await recalculateHealthScores();

    return NextResponse.json({
      success: true,
      results,
      message: `Curseduca: ${results.curseduca.imported} importados, ${results.curseduca.updated} atualizados (${results.curseduca.total} processados). Matriculas: ${results.enrollments.imported} novas. Clint: ${results.clint.linked} vinculados. CSMs: ${results.distribution.assigned} distribuidos.`,
    });
  } catch (error) {
    console.error("Sync error:", error);
    return NextResponse.json({ error: "Sync failed", details: String(error) }, { status: 500 });
  }
}

async function syncMember(member: CursEducaMember, results: typeof Object.prototype) {
  const r = results as { curseduca: { imported: number; updated: number } };
  const phone = formatPhone(member.phone);
  const cursEducaId = String(member.id);
  const groupName = member.groups?.[0]?.name || null;

  // Try to find existing student by curseduca ID or email
  const existing = await prisma.student.findFirst({
    where: {
      OR: [
        { cursEducaId },
        { email: member.email },
      ],
    },
  });

  if (existing) {
    await prisma.student.update({
      where: { id: existing.id },
      data: {
        name: member.name,
        cursEducaId,
        phone: phone || existing.phone,
        document: member.document?.value || existing.document,
        lastAccessAt: member.lastAccess ? new Date(member.lastAccess) : existing.lastAccessAt,
        status: member.situation === "INACTIVE" ? "INACTIVE" : existing.status,
      },
    });
    r.curseduca.updated++;
  } else {
    await prisma.student.create({
      data: {
        name: member.name,
        email: member.email,
        phone,
        document: member.document?.value || null,
        cursEducaId,
        status: member.situation === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        segment: "ONBOARDING",
        enrollmentDate: new Date(member.createdAt),
        lastAccessAt: member.lastAccess ? new Date(member.lastAccess) : null,
      },
    });
    r.curseduca.imported++;
  }

  // Sync tags if present
  if (member.tags && member.tags.length > 0) {
    for (const memberTag of member.tags) {
      const tag = await prisma.tag.upsert({
        where: { name: memberTag.title },
        update: {},
        create: { name: memberTag.title },
      });

      const student = await prisma.student.findFirst({
        where: { cursEducaId },
      });

      if (student) {
        await prisma.studentTag.upsert({
          where: {
            studentId_tagId: { studentId: student.id, tagId: tag.id },
          },
          update: {},
          create: { studentId: student.id, tagId: tag.id },
        });
      }
    }
  }
}

async function syncEnrollment(enrollment: CursEducaEnrollment, results: { enrollments: { imported: number; updated: number; errors: number } }) {
  const cursEducaEnrollId = String(enrollment.id);
  const memberEmail = enrollment.member?.email;

  if (!memberEmail) return;

  // Find the student
  const student = await prisma.student.findFirst({
    where: {
      OR: [
        { cursEducaId: String(enrollment.member.id) },
        { email: memberEmail },
      ],
    },
  });

  if (!student) return;

  const existing = await prisma.enrollment.findFirst({
    where: { cursEducaEnrollId },
  });

  const data = {
    contentName: enrollment.content?.title || "Sem titulo",
    contentId: enrollment.content?.id ? String(enrollment.content.id) : null,
    progress: enrollment.progress || 0,
    situation: enrollment.situationId === 1 ? "ACTIVE" : enrollment.situationId === 2 ? "CANCELLED" : "EXPIRED",
    enrolledAt: enrollment.boughtAt ? new Date(enrollment.boughtAt) : new Date(),
    expiresAt: enrollment.expiresAt ? new Date(enrollment.expiresAt) : null,
  };

  if (existing) {
    await prisma.enrollment.update({
      where: { id: existing.id },
      data,
    });
    results.enrollments.updated++;
  } else {
    await prisma.enrollment.create({
      data: {
        ...data,
        cursEducaEnrollId,
        studentId: student.id,
      },
    });
    results.enrollments.imported++;
  }

  // Update student's progress (average of all active enrollments)
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId: student.id, situation: "ACTIVE" },
    select: { progress: true },
  });

  if (enrollments.length > 0) {
    const avgProgress = enrollments.reduce((sum, e) => sum + e.progress, 0) / enrollments.length;
    await prisma.student.update({
      where: { id: student.id },
      data: { progressPercent: avgProgress },
    });
  }
}

async function linkClintContacts(results: { clint: { linked: number; errors: number } }) {
  let clintOffset = 0;
  let clintHasMore = true;

  while (clintHasMore) {
    try {
      const contactsData = await clint.getContacts({ limit: 200, offset: clintOffset });
      const contacts = contactsData.data || contactsData || [];

      if (!Array.isArray(contacts) || contacts.length === 0) {
        clintHasMore = false;
        break;
      }

      for (const contact of contacts) {
        try {
          if (contact.email) {
            const student = await prisma.student.findUnique({
              where: { email: contact.email },
            });
            if (student && !student.clintContactId) {
              await prisma.student.update({
                where: { id: student.id },
                data: {
                  clintContactId: contact.id,
                  phone: student.phone || contact.fullPhone || null,
                },
              });
              results.clint.linked++;
            }
          }
        } catch {
          results.clint.errors++;
        }
      }

      clintHasMore = contacts.length === 200;
      clintOffset += 200;
    } catch {
      clintHasMore = false;
    }
  }
}

async function distributeStudents(results: { distribution: { assigned: number } }) {
  const csMembers = await prisma.csMember.findMany({
    where: { isActive: true },
    include: { _count: { select: { students: true } } },
    orderBy: { createdAt: "asc" },
  });

  if (csMembers.length === 0) return;

  const unassigned = await prisma.student.findMany({
    where: { csMemberId: null, status: { not: "CHURNED" } },
    select: { id: true },
  });

  // Round-robin: assign to CSM with fewest students
  for (const student of unassigned) {
    // Refresh counts
    const memberCounts = await Promise.all(
      csMembers.map(async (m) => ({
        id: m.id,
        count: await prisma.student.count({ where: { csMemberId: m.id } }),
        max: m.maxStudents,
      }))
    );

    // Find member with fewest students and room
    const best = memberCounts
      .filter((m) => m.count < m.max)
      .sort((a, b) => a.count - b.count)[0];

    if (best) {
      await prisma.student.update({
        where: { id: student.id },
        data: { csMemberId: best.id },
      });
      results.distribution.assigned++;
    }
  }
}

async function recalculateHealthScores() {
  const students = await prisma.student.findMany({
    where: { status: { not: "CHURNED" } },
    select: {
      id: true,
      progressPercent: true,
      lastAccessAt: true,
      enrollmentDate: true,
      status: true,
      _count: { select: { touchpoints: true, messages: true } },
    },
  });

  for (const student of students) {
    let score = 50; // baseline

    // Progress factor (0-30 points)
    score += Math.min(30, Math.round(student.progressPercent * 0.3));

    // Recency factor (-20 to +30 points)
    if (student.lastAccessAt) {
      const daysSinceAccess = Math.floor(
        (Date.now() - new Date(student.lastAccessAt).getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysSinceAccess <= 3) score += 30;
      else if (daysSinceAccess <= 7) score += 20;
      else if (daysSinceAccess <= 14) score += 10;
      else if (daysSinceAccess <= 30) score += 0;
      else if (daysSinceAccess <= 60) score -= 10;
      else score -= 20;
    } else {
      score -= 10;
    }

    // Engagement factor (0-20 points)
    const interactions = student._count.touchpoints + student._count.messages;
    score += Math.min(20, interactions * 2);

    // Clamp to 0-100
    score = Math.max(0, Math.min(100, score));

    // Determine status and segment
    let status: "ACTIVE" | "AT_RISK" | "INACTIVE" = student.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
    let segment: "ONBOARDING" | "ADOPTING" | "ENGAGED" | "POWER_USER" | "AT_RISK" = "ENGAGED";

    if (score < 30) {
      status = "AT_RISK";
      segment = "AT_RISK";
    } else if (score < 50) {
      segment = "AT_RISK";
    } else if (score < 70) {
      segment = "ADOPTING";
    } else if (score >= 90 && student.progressPercent >= 80) {
      segment = "POWER_USER";
    }

    // New students (< 30 days) are ONBOARDING
    if (student.enrollmentDate) {
      const daysSinceEnroll = Math.floor(
        (Date.now() - new Date(student.enrollmentDate).getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysSinceEnroll <= 30 && student.progressPercent < 20) {
        segment = "ONBOARDING";
      }
    }

    await prisma.student.update({
      where: { id: student.id },
      data: { healthScore: score, status, segment },
    });
  }
}
