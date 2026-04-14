import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  iterateAllMembers,
  iterateAllEnrollments,
  formatPhone,
  validateCredentials,
  type CursEducaMember,
  type CursEducaEnrollment,
} from "@/services/curseduca";
import * as clint from "@/services/clint";

export async function POST(req: NextRequest) {
  try {
    // ========== PRE-FLIGHT CHECKS ==========

    // 1. Validate Curseduca credentials
    const creds = validateCredentials();
    if (!creds.valid) {
      console.error("[Sync] Credential check failed:", creds.error);
      return NextResponse.json(
        {
          error: "Credenciais do Curseduca não configuradas",
          details: creds.error,
          hint: "Configure CURSEDUCA_API_KEY e CURSEDUCA_ACCESS_TOKEN nas variáveis de ambiente do Easypanel",
        },
        { status: 400 }
      );
    }

    // 2. Validate DB connection
    try {
      await prisma.csMember.count();
    } catch (dbErr) {
      console.error("[Sync] Database connection failed:", dbErr);
      return NextResponse.json(
        {
          error: "Database not available",
          details: String(dbErr),
        },
        { status: 503 }
      );
    }

    console.log("[Sync] Starting full sync...");

    const results = {
      curseduca: { imported: 0, updated: 0, errors: 0, total: 0, firstErrors: [] as string[] },
      enrollments: { imported: 0, updated: 0, errors: 0, firstErrors: [] as string[] },
      clint: { linked: 0, errors: 0 },
      distribution: { assigned: 0 },
    };

    // ========== STEP 1: Sync members from Curseduca ==========
    console.log("[Sync] Step 1: Syncing members from Curseduca...");
    try {
      for await (const batch of iterateAllMembers(100)) {
        for (const member of batch) {
          results.curseduca.total++;
          try {
            await syncMember(member, results);
          } catch (err) {
            results.curseduca.errors++;
            const errMsg = `Member ${member.id} (${member.email}): ${String(err)}`;
            if (results.curseduca.firstErrors.length < 5) {
              results.curseduca.firstErrors.push(errMsg);
            }
            console.error(`[Sync] ${errMsg}`);
          }
        }
      }
    } catch (err) {
      console.error("[Sync] FATAL: iterateAllMembers failed:", err);
      return NextResponse.json(
        {
          error: "Falha ao buscar membros do Curseduca",
          details: String(err),
          hint: "Verifique se as credenciais CURSEDUCA_API_KEY e CURSEDUCA_ACCESS_TOKEN estão corretas",
          partial_results: results,
        },
        { status: 502 }
      );
    }

    console.log(`[Sync] Step 1 done: ${results.curseduca.imported} imported, ${results.curseduca.updated} updated, ${results.curseduca.errors} errors out of ${results.curseduca.total} total`);

    // ========== STEP 2: Sync enrollments from Curseduca ==========
    console.log("[Sync] Step 2: Syncing enrollments...");
    let enrollmentCount = 0;
    const maxEnrollments = 5000;

    try {
      for await (const batch of iterateAllEnrollments(100)) {
        for (const enrollment of batch) {
          if (enrollmentCount >= maxEnrollments) break;
          try {
            await syncEnrollment(enrollment, results);
            enrollmentCount++;
          } catch (err) {
            results.enrollments.errors++;
            const errMsg = `Enrollment ${enrollment.id}: ${String(err)}`;
            if (results.enrollments.firstErrors.length < 5) {
              results.enrollments.firstErrors.push(errMsg);
            }
            console.error(`[Sync] ${errMsg}`);
          }
        }
        if (enrollmentCount >= maxEnrollments) break;
      }
    } catch (err) {
      console.error("[Sync] Enrollment iteration failed:", err);
    }

    console.log(`[Sync] Step 2 done: ${results.enrollments.imported} imported, ${results.enrollments.updated} updated, ${results.enrollments.errors} errors`);

    // ========== STEP 3: Try to link Clint contacts ==========
    console.log("[Sync] Step 3: Linking Clint contacts...");
    try {
      await linkClintContacts(results);
    } catch (err) {
      console.error("[Sync] Clint linking failed:", err);
      results.clint.errors++;
    }

    console.log(`[Sync] Step 3 done: ${results.clint.linked} linked, ${results.clint.errors} errors`);

    // ========== STEP 4: Auto-distribute students without CSM ==========
    console.log("[Sync] Step 4: Distributing students...");
    await distributeStudents(results);
    console.log(`[Sync] Step 4 done: ${results.distribution.assigned} assigned`);

    // ========== STEP 5: Recalculate health scores ==========
    console.log("[Sync] Step 5: Recalculating health scores...");
    await recalculateHealthScores();
    console.log("[Sync] Step 5 done");

    console.log("[Sync] Full sync completed!");

    return NextResponse.json({
      success: true,
      results: {
        curseduca: {
          imported: results.curseduca.imported,
          updated: results.curseduca.updated,
          errors: results.curseduca.errors,
          total: results.curseduca.total,
          firstErrors: results.curseduca.firstErrors,
        },
        enrollments: {
          imported: results.enrollments.imported,
          updated: results.enrollments.updated,
          errors: results.enrollments.errors,
          firstErrors: results.enrollments.firstErrors,
        },
        clint: results.clint,
        distribution: results.distribution,
      },
      message: `Curseduca: ${results.curseduca.imported} importados, ${results.curseduca.updated} atualizados (${results.curseduca.total} processados, ${results.curseduca.errors} erros). Matrículas: ${results.enrollments.imported} novas, ${results.enrollments.updated} atualizadas. Clint: ${results.clint.linked} vinculados. CSMs: ${results.distribution.assigned} distribuídos.`,
    });
  } catch (error) {
    console.error("[Sync] Unexpected error:", error);
    return NextResponse.json({ error: "Sync failed", details: String(error) }, { status: 500 });
  }
}

// Also support GET for easy testing from browser
export async function GET() {
  return NextResponse.json({
    info: "Use POST para executar a sincronização",
    hint: "curl -X POST https://seu-dominio/api/sync",
    credentials: {
      CURSEDUCA_API_KEY: process.env.CURSEDUCA_API_KEY ? "✅ configurado" : "❌ NÃO configurado",
      CURSEDUCA_ACCESS_TOKEN: process.env.CURSEDUCA_ACCESS_TOKEN ? "✅ configurado" : "❌ NÃO configurado",
      CLINT_API_TOKEN: process.env.CLINT_API_TOKEN ? "✅ configurado" : "❌ NÃO configurado",
      DATABASE_URL: process.env.DATABASE_URL ? "✅ configurado" : "❌ NÃO configurado",
    },
  });
}

async function syncMember(member: CursEducaMember, results: { curseduca: { imported: number; updated: number } }) {
  const phone = formatPhone(member.phone);
  const cursEducaId = String(member.id);

  // Use upsert for atomicity — find by cursEducaId first, then email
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
    results.curseduca.updated++;

    // Sync tags
    await syncMemberTags(existing.id, member.tags);
  } else {
    const created = await prisma.student.create({
      data: {
        name: member.name,
        email: member.email,
        phone,
        document: member.document?.value || null,
        cursEducaId,
        status: member.situation === "ACTIVE" ? "ACTIVE" : "INACTIVE",
        segment: "ONBOARDING",
        enrollmentDate: member.createdAt ? new Date(member.createdAt) : new Date(),
        lastAccessAt: member.lastAccess ? new Date(member.lastAccess) : null,
      },
    });
    results.curseduca.imported++;

    // Sync tags
    await syncMemberTags(created.id, member.tags);
  }
}

async function syncMemberTags(studentId: string, tags: CursEducaMember["tags"]) {
  if (!tags || tags.length === 0) return;

  for (const memberTag of tags) {
    try {
      const tag = await prisma.tag.upsert({
        where: { name: memberTag.title },
        update: {},
        create: { name: memberTag.title },
      });

      await prisma.studentTag.upsert({
        where: {
          studentId_tagId: { studentId, tagId: tag.id },
        },
        update: {},
        create: { studentId, tagId: tag.id },
      });
    } catch (err) {
      // Non-critical, log and continue
      console.warn(`[Sync] Tag sync failed for student ${studentId}, tag "${memberTag.title}":`, err);
    }
  }
}

async function syncEnrollment(
  enrollment: CursEducaEnrollment,
  results: { enrollments: { imported: number; updated: number; errors: number } }
) {
  const cursEducaEnrollId = String(enrollment.id);
  const memberEmail = enrollment.member?.email;

  if (!memberEmail) {
    console.warn(`[Sync] Enrollment ${enrollment.id} has no member email, skipping`);
    return;
  }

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
    contentName: enrollment.content?.title || "Sem título",
    contentId: enrollment.content?.id ? String(enrollment.content.id) : null,
    progress: enrollment.progress ?? 0,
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
  if (!process.env.CLINT_API_TOKEN) {
    console.log("[Sync] CLINT_API_TOKEN not configured, skipping Clint link");
    return;
  }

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
                  clintContactId: String(contact.id),
                  phone: student.phone || contact.fullPhone || null,
                },
              });
              results.clint.linked++;
            }
          }
        } catch (err) {
          console.warn("[Sync] Clint contact link error:", err);
          results.clint.errors++;
        }
      }

      clintHasMore = contacts.length === 200;
      clintOffset += 200;
    } catch (err) {
      console.error("[Sync] Clint API fetch failed:", err);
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

  if (csMembers.length === 0) {
    console.log("[Sync] No active CS members, skipping distribution");
    return;
  }

  const unassigned = await prisma.student.findMany({
    where: { csMemberId: null, status: { not: "CHURNED" } },
    select: { id: true },
  });

  if (unassigned.length === 0) return;

  console.log(`[Sync] Distributing ${unassigned.length} unassigned students to ${csMembers.length} CSMs`);

  // Track counts in memory — no N+1 queries
  const memberCounts = csMembers.map((m) => ({
    id: m.id,
    count: m._count.students,
    max: m.maxStudents,
  }));

  for (const student of unassigned) {
    // Find member with fewest students and room
    const best = memberCounts
      .filter((m) => m.count < m.max)
      .sort((a, b) => a.count - b.count)[0];

    if (best) {
      await prisma.student.update({
        where: { id: student.id },
        data: { csMemberId: best.id },
      });
      best.count++; // Increment in memory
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

  console.log(`[Sync] Recalculating health scores for ${students.length} students`);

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

    // Determine status and segment — NEVER override INACTIVE from Curseduca
    let status: "ACTIVE" | "AT_RISK" | "INACTIVE" = student.status as "ACTIVE" | "AT_RISK" | "INACTIVE";

    if (student.status === "INACTIVE") {
      // Preserve INACTIVE status from Curseduca — don't override
      status = "INACTIVE";
    } else if (score < 30) {
      status = "AT_RISK";
    } else {
      status = "ACTIVE";
    }

    let segment: "ONBOARDING" | "ADOPTING" | "ENGAGED" | "POWER_USER" | "AT_RISK" = "ENGAGED";

    if (score < 30) {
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
