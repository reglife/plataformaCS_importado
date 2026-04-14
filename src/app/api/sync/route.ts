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
    const creds = validateCredentials();
    if (!creds.valid) {
      return NextResponse.json(
        { error: "Credenciais do Curseduca nao configuradas", details: creds.error },
        { status: 400 }
      );
    }

    try {
      await prisma.csMember.count();
    } catch (dbErr) {
      return NextResponse.json(
        { error: "Database not available", details: String(dbErr) },
        { status: 503 }
      );
    }

    // Support ?onlyActive=true to sync only active Curseduca members
    const url = new URL(req.url);
    const onlyActive = url.searchParams.get("onlyActive") === "true";

    console.log(`[Sync] Starting full sync... onlyActive=${onlyActive}`);

    const results = {
      dedup: { merged: 0, removed: 0 },
      curseduca: { imported: 0, updated: 0, skipped: 0, errors: 0, total: 0, firstErrors: [] as string[] },
      enrollments: { imported: 0, updated: 0, errors: 0, firstErrors: [] as string[] },
      clint: { linked: 0, errors: 0 },
      distribution: { assigned: 0 },
    };

    // ========== STEP 0: Deduplicate existing students by email ==========
    console.log("[Sync] Step 0: Deduplicating existing students by email...");
    await deduplicateStudents(results);
    console.log(`[Sync] Step 0 done: ${results.dedup.merged} merged, ${results.dedup.removed} duplicates removed`);

    // ========== STEP 1: Sync members from Curseduca (unique by email) ==========
    console.log("[Sync] Step 1: Syncing members from Curseduca...");

    // Build a set of emails already processed in this sync to skip dupes from API
    const processedEmails = new Set<string>();

    // When onlyActive: also collect active emails to later mark/remove inativos
    const activeEmails = new Set<string>();

    try {
      for await (const batch of iterateAllMembers(100, onlyActive)) {
        for (const member of batch) {
          results.curseduca.total++;
          try {
            const emailLower = member.email?.toLowerCase().trim();
            if (!emailLower) {
              results.curseduca.skipped++;
              continue;
            }

            // Client-side filter: if onlyActive, skip INACTIVE members
            // (API filter may not be supported, so we double-check here)
            if (onlyActive && member.situation !== "ACTIVE") {
              results.curseduca.skipped++;
              continue;
            }

            // Skip duplicate emails within same sync batch
            if (processedEmails.has(emailLower)) {
              results.curseduca.skipped++;
              continue;
            }
            processedEmails.add(emailLower);

            if (onlyActive) activeEmails.add(emailLower);

            await syncMember(member, results);
          } catch (err) {
            results.curseduca.errors++;
            const errMsg = `Member ${member.id} (${member.email}): ${String(err)}`;
            if (results.curseduca.firstErrors.length < 5) {
              results.curseduca.firstErrors.push(errMsg);
            }
          }
        }
      }
    } catch (err) {
      console.error("[Sync] FATAL: iterateAllMembers failed:", err);
      return NextResponse.json(
        {
          error: "Falha ao buscar membros do Curseduca",
          details: String(err),
          partial_results: results,
        },
        { status: 502 }
      );
    }

    // When onlyActive: remove students whose emails were NOT seen as active
    if (onlyActive && activeEmails.size > 0) {
      console.log(`[Sync] onlyActive: removing students not in active list (${activeEmails.size} active found)...`);
      const deleted = await prisma.student.deleteMany({
        where: {
          email: { notIn: Array.from(activeEmails) },
          status: "INACTIVE",
        },
      });
      results.dedup.removed += deleted.count;
      console.log(`[Sync] Removed ${deleted.count} inactive students not found in Curseduca active list`);
    }

    console.log(`[Sync] Step 1 done: ${results.curseduca.imported} imported, ${results.curseduca.updated} updated, ${results.curseduca.skipped} skipped (dupes), ${results.curseduca.errors} errors out of ${results.curseduca.total} total`);

    // ========== STEP 2: Sync enrollments ==========
    console.log("[Sync] Step 2: Syncing enrollments...");
    let enrollmentCount = 0;
    const maxEnrollments = 10000;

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
          }
        }
        if (enrollmentCount >= maxEnrollments) break;
      }
    } catch (err) {
      console.error("[Sync] Enrollment iteration failed:", err);
    }

    console.log(`[Sync] Step 2 done: ${results.enrollments.imported} imported, ${results.enrollments.updated} updated`);

    // ========== STEP 3: Link Clint contacts ==========
    console.log("[Sync] Step 3: Linking Clint contacts...");
    try {
      await linkClintContacts(results);
    } catch (err) {
      results.clint.errors++;
    }

    // ========== STEP 4: Distribute students ==========
    console.log("[Sync] Step 4: Distributing students...");
    await distributeStudents(results);

    // ========== STEP 5: Recalculate health scores ==========
    console.log("[Sync] Step 5: Recalculating health scores...");
    await recalculateHealthScores();

    // Get final count
    const finalCount = await prisma.student.count();

    console.log("[Sync] Full sync completed!");

    return NextResponse.json({
      success: true,
      results,
      totalStudents: finalCount,
      message: `${finalCount} alunos${onlyActive ? " ativos" : ""}. Novos: ${results.curseduca.imported}, atualizados: ${results.curseduca.updated}, ignorados: ${results.curseduca.skipped}${results.dedup.removed > 0 ? `, removidos: ${results.dedup.removed}` : ""}. Matriculas: ${results.enrollments.imported} novas. CSMs: ${results.distribution.assigned} distribuidos.`,
    });
  } catch (error) {
    console.error("[Sync] Unexpected error:", error);
    return NextResponse.json({ error: "Sync failed", details: String(error) }, { status: 500 });
  }
}

export async function GET() {
  const [total, active, inactive, atRisk, enrollments, duplicateEmails] = await Promise.all([
    prisma.student.count().catch(() => 0),
    prisma.student.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.student.count({ where: { status: "INACTIVE" } }).catch(() => 0),
    prisma.student.count({ where: { status: "AT_RISK" } }).catch(() => 0),
    prisma.enrollment.count().catch(() => 0),
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM (
        SELECT email FROM students GROUP BY email HAVING COUNT(*) > 1
      ) dupes
    `.then(r => Number(r[0]?.count || 0)).catch(() => 0),
  ]);

  return NextResponse.json({
    info: "Use POST para executar a sincronizacao. Use POST?onlyActive=true para sincronizar apenas membros ativos.",
    students: { total, active, inactive, atRisk, duplicateEmails },
    enrollments,
    hint: duplicateEmails > 0
      ? `Existem ${duplicateEmails} emails duplicados. Execute POST para remover.`
      : "Nenhum email duplicado encontrado.",
    credentials: {
      CURSEDUCA_API_KEY: process.env.CURSEDUCA_API_KEY ? "configurado" : "NAO configurado",
      CURSEDUCA_ACCESS_TOKEN: process.env.CURSEDUCA_ACCESS_TOKEN ? "configurado" : "NAO configurado",
      CLINT_API_TOKEN: process.env.CLINT_API_TOKEN ? "configurado" : "NAO configurado",
      DATABASE_URL: process.env.DATABASE_URL ? "configurado" : "NAO configurado",
    },
  });
}

// ==================== DEDUPLICATION ====================

async function deduplicateStudents(results: { dedup: { merged: number; removed: number } }) {
  // Find all emails that appear more than once
  const duplicates: { email: string; count: bigint }[] = await prisma.$queryRaw`
    SELECT email, COUNT(*) as count
    FROM students
    GROUP BY email
    HAVING COUNT(*) > 1
  `;

  if (duplicates.length === 0) {
    console.log("[Dedup] No duplicate emails found");
    return;
  }

  console.log(`[Dedup] Found ${duplicates.length} emails with duplicates`);

  for (const dup of duplicates) {
    try {
      // Get all students with this email, ordered by most data
      const students = await prisma.student.findMany({
        where: { email: dup.email },
        include: {
          _count: {
            select: { enrollments: true, touchpoints: true, messages: true, tags: true, notes: true },
          },
        },
        orderBy: { createdAt: "asc" }, // Keep the oldest
      });

      if (students.length <= 1) continue;

      // Keep the one with most data, or the oldest if tied
      const keeper = students.sort((a, b) => {
        const aScore = a._count.enrollments + a._count.touchpoints + a._count.messages + a._count.tags;
        const bScore = b._count.enrollments + b._count.touchpoints + b._count.messages + b._count.tags;
        if (bScore !== aScore) return bScore - aScore; // most data first
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); // oldest first
      })[0];

      const toRemove = students.filter((s) => s.id !== keeper.id);

      for (const dupe of toRemove) {
        // Move enrollments to keeper
        await prisma.enrollment.updateMany({
          where: { studentId: dupe.id },
          data: { studentId: keeper.id },
        });

        // Move touchpoints to keeper
        await prisma.touchpoint.updateMany({
          where: { studentId: dupe.id },
          data: { studentId: keeper.id },
        });

        // Move messages to keeper
        await prisma.message.updateMany({
          where: { studentId: dupe.id },
          data: { studentId: keeper.id },
        });

        // Move notes to keeper
        await prisma.studentNote.updateMany({
          where: { studentId: dupe.id },
          data: { studentId: keeper.id },
        });

        // Merge tags (ignore conflicts)
        const dupeTags = await prisma.studentTag.findMany({ where: { studentId: dupe.id } });
        for (const dt of dupeTags) {
          await prisma.studentTag.upsert({
            where: { studentId_tagId: { studentId: keeper.id, tagId: dt.tagId } },
            update: {},
            create: { studentId: keeper.id, tagId: dt.tagId },
          }).catch(() => {}); // ignore if already exists
        }
        await prisma.studentTag.deleteMany({ where: { studentId: dupe.id } });

        // Update keeper with best data from dupe
        await prisma.student.update({
          where: { id: keeper.id },
          data: {
            phone: keeper.phone || dupe.phone,
            document: keeper.document || dupe.document,
            cursEducaId: keeper.cursEducaId || dupe.cursEducaId,
            clintContactId: keeper.clintContactId || dupe.clintContactId,
            lastAccessAt: laterDate(keeper.lastAccessAt, dupe.lastAccessAt),
            progressPercent: Math.max(keeper.progressPercent, dupe.progressPercent),
            healthScore: Math.max(keeper.healthScore, dupe.healthScore),
          },
        });

        // Remove notifications pointing to dupe
        await prisma.notification.deleteMany({ where: { studentId: dupe.id } });

        // Remove tasks pointing to dupe (move would be complex)
        await prisma.task.updateMany({
          where: { studentId: dupe.id },
          data: { studentId: keeper.id },
        });

        // Now safe to delete the duplicate
        // Clear unique constraints that might conflict
        await prisma.student.update({
          where: { id: dupe.id },
          data: { email: `__deleted_${dupe.id}@dedup`, cursEducaId: null, clintContactId: null },
        });
        await prisma.student.delete({ where: { id: dupe.id } });

        results.dedup.removed++;
      }

      results.dedup.merged++;
    } catch (err) {
      console.error(`[Dedup] Error deduplicating ${dup.email}:`, err);
    }
  }
}

function laterDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

// ==================== SYNC MEMBER ====================

async function syncMember(member: CursEducaMember, results: { curseduca: { imported: number; updated: number } }) {
  const phone = formatPhone(member.phone);
  const cursEducaId = String(member.id);
  const emailLower = member.email.toLowerCase().trim();

  // Find existing by email (primary) or cursEducaId (secondary)
  const existing = await prisma.student.findFirst({
    where: {
      OR: [
        { email: emailLower },
        { cursEducaId },
      ],
    },
  });

  if (existing) {
    await prisma.student.update({
      where: { id: existing.id },
      data: {
        name: member.name,
        email: emailLower, // normalize
        cursEducaId,
        phone: phone || existing.phone,
        document: member.document?.value || existing.document,
        lastAccessAt: member.lastAccess ? new Date(member.lastAccess) : existing.lastAccessAt,
        status: member.situation === "INACTIVE" ? "INACTIVE" : existing.status,
      },
    });
    results.curseduca.updated++;

    await syncMemberTags(existing.id, member.tags);
  } else {
    const created = await prisma.student.create({
      data: {
        name: member.name,
        email: emailLower,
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
        where: { studentId_tagId: { studentId, tagId: tag.id } },
        update: {},
        create: { studentId, tagId: tag.id },
      });
    } catch {
      // Non-critical
    }
  }
}

// ==================== SYNC ENROLLMENT ====================

async function syncEnrollment(
  enrollment: CursEducaEnrollment,
  results: { enrollments: { imported: number; updated: number; errors: number } }
) {
  const cursEducaEnrollId = String(enrollment.id);
  const memberEmail = enrollment.member?.email?.toLowerCase().trim();

  if (!memberEmail) return;

  // Find student by email (single source of truth)
  const student = await prisma.student.findUnique({
    where: { email: memberEmail },
  });

  if (!student) {
    // Try by cursEducaId as fallback
    const byId = await prisma.student.findFirst({
      where: { cursEducaId: String(enrollment.member.id) },
    });
    if (!byId) return;
    return syncEnrollmentForStudent(byId.id, enrollment, cursEducaEnrollId, results);
  }

  return syncEnrollmentForStudent(student.id, enrollment, cursEducaEnrollId, results);
}

async function syncEnrollmentForStudent(
  studentId: string,
  enrollment: CursEducaEnrollment,
  cursEducaEnrollId: string,
  results: { enrollments: { imported: number; updated: number; errors: number } }
) {
  const existing = await prisma.enrollment.findFirst({
    where: { cursEducaEnrollId },
  });

  const data = {
    contentName: enrollment.content?.title || "Sem titulo",
    contentId: enrollment.content?.id ? String(enrollment.content.id) : null,
    progress: enrollment.progress ?? 0,
    situation: enrollment.situationId === 1 ? "ACTIVE" : enrollment.situationId === 2 ? "CANCELLED" : "EXPIRED",
    enrolledAt: enrollment.boughtAt ? new Date(enrollment.boughtAt) : new Date(),
    expiresAt: enrollment.expiresAt ? new Date(enrollment.expiresAt) : null,
  };

  if (existing) {
    await prisma.enrollment.update({ where: { id: existing.id }, data });
    results.enrollments.updated++;
  } else {
    await prisma.enrollment.create({
      data: { ...data, cursEducaEnrollId, studentId },
    });
    results.enrollments.imported++;
  }

  // Update student progress (average of active enrollments)
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, situation: "ACTIVE" },
    select: { progress: true },
  });

  if (enrollments.length > 0) {
    const avgProgress = enrollments.reduce((sum, e) => sum + e.progress, 0) / enrollments.length;
    await prisma.student.update({
      where: { id: studentId },
      data: { progressPercent: avgProgress },
    });
  }
}

// ==================== CLINT LINKING ====================

async function linkClintContacts(results: { clint: { linked: number; errors: number } }) {
  if (!process.env.CLINT_API_TOKEN) {
    console.log("[Sync] CLINT_API_TOKEN not configured, skipping");
    return;
  }

  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    try {
      const data = await clint.getContacts({ limit: 200, offset });
      const contacts = data.data || data || [];

      if (!Array.isArray(contacts) || contacts.length === 0) { hasMore = false; break; }

      for (const contact of contacts) {
        try {
          if (contact.email) {
            const student = await prisma.student.findUnique({
              where: { email: contact.email.toLowerCase().trim() },
            });
            if (student && !student.clintContactId) {
              await prisma.student.update({
                where: { id: student.id },
                data: { clintContactId: String(contact.id), phone: student.phone || contact.fullPhone || null },
              });
              results.clint.linked++;
            }
          }
        } catch { results.clint.errors++; }
      }

      hasMore = contacts.length === 200;
      offset += 200;
    } catch { hasMore = false; }
  }
}

// ==================== DISTRIBUTION ====================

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

  if (unassigned.length === 0) return;

  const memberCounts = csMembers.map((m) => ({
    id: m.id,
    count: m._count.students,
    max: m.maxStudents,
  }));

  for (const student of unassigned) {
    const best = memberCounts
      .filter((m) => m.count < m.max)
      .sort((a, b) => a.count - b.count)[0];

    if (best) {
      await prisma.student.update({
        where: { id: student.id },
        data: { csMemberId: best.id },
      });
      best.count++;
      results.distribution.assigned++;
    }
  }
}

// ==================== HEALTH SCORES ====================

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
    let score = 50;
    score += Math.min(30, Math.round(student.progressPercent * 0.3));

    if (student.lastAccessAt) {
      const days = Math.floor((Date.now() - new Date(student.lastAccessAt).getTime()) / 86400000);
      if (days <= 3) score += 30;
      else if (days <= 7) score += 20;
      else if (days <= 14) score += 10;
      else if (days <= 30) score += 0;
      else if (days <= 60) score -= 10;
      else score -= 20;
    } else {
      score -= 10;
    }

    const interactions = student._count.touchpoints + student._count.messages;
    score += Math.min(20, interactions * 2);
    score = Math.max(0, Math.min(100, score));

    let status: "ACTIVE" | "AT_RISK" | "INACTIVE" = student.status as "ACTIVE" | "AT_RISK" | "INACTIVE";
    if (student.status === "INACTIVE") status = "INACTIVE";
    else if (score < 30) status = "AT_RISK";
    else status = "ACTIVE";

    let segment: "ONBOARDING" | "ADOPTING" | "ENGAGED" | "POWER_USER" | "AT_RISK" = "ENGAGED";
    if (score < 50) segment = "AT_RISK";
    else if (score < 70) segment = "ADOPTING";
    else if (score >= 90 && student.progressPercent >= 80) segment = "POWER_USER";

    if (student.enrollmentDate) {
      const days = Math.floor((Date.now() - new Date(student.enrollmentDate).getTime()) / 86400000);
      if (days <= 30 && student.progressPercent < 20) segment = "ONBOARDING";
    }

    await prisma.student.update({
      where: { id: student.id },
      data: { healthScore: score, status, segment },
    });
  }
}
