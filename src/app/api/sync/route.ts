import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withRankingClient } from "@/lib/ranking-db";
import {
  iterateAllMembers,
  iterateAllEnrollments,
  formatPhone,
  validateCredentials,
  type CursEducaMember,
  type CursEducaEnrollment,
} from "@/services/curseduca";
import * as clint from "@/services/clint";

// Allow up to 10 minutes for full sync (62k+ enrollments)
export const maxDuration = 600;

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
      enrollments: { imported: 0, updated: 0, errors: 0, transitions: 0, transitionErrors: 0, firstErrors: [] as string[] },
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
    console.log("[Sync] Step 2: Syncing ALL enrollments...");
    let enrollmentCount = 0;

    try {
      for await (const batch of iterateAllEnrollments(500)) {
        for (const enrollment of batch) {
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
        if (enrollmentCount % 5000 === 0) {
          console.log(`[Sync] Step 2 progress: ${enrollmentCount} enrollments processed...`);
        }
      }
    } catch (err) {
      console.error("[Sync] Enrollment iteration failed:", err);
    }

    console.log(`[Sync] Step 2 done: ${results.enrollments.imported} imported, ${results.enrollments.updated} updated, ${results.enrollments.transitions} transitions logged (${results.enrollments.transitionErrors} transition write errors)`);

    // ========== STEP 2.5: Derive student status from enrollments ==========
    // A student is ACTIVE only if they have at least one enrollment "em andamento" (situation=ACTIVE)
    console.log("[Sync] Step 2.5: Updating student status from enrollment status...");
    const statusUpdated = await updateStudentStatusFromEnrollments();
    console.log(`[Sync] Step 2.5 done: ${statusUpdated.activated} activated, ${statusUpdated.deactivated} deactivated`);

    // ========== STEP 2.6: Consolidar 1ª compra + alimentar régua ==========
    console.log("[Sync] Step 2.6: Consolidando 1ª compra por aluno...");
    try {
      const fp = await updateFirstPurchase();
      console.log(`[Sync] Step 2.6a: firstPurchaseAt atualizado em ${fp} alunos`);
      const bf = await upsertAlunoFichas();
      console.log(`[Sync] Step 2.6b: ficha (aluno/Supabase) upsertada p/ ${bf} alunos`);
    } catch (err) {
      console.error("[Sync] Step 2.6 falhou (nao critico):", err);
    }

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
  const countDupes = (field: string) =>
    prisma.$queryRawUnsafe<{ count: bigint }[]>(`
      SELECT COUNT(*) as count FROM (
        SELECT "${field}" FROM students
        WHERE "${field}" IS NOT NULL AND "${field}" != ''
        GROUP BY "${field}" HAVING COUNT(*) > 1
      ) d
    `).then(r => Number(r[0]?.count || 0)).catch(() => 0);

  const [total, active, inactive, atRisk, enrollments, dupEmail, dupDoc, dupPhone] = await Promise.all([
    prisma.student.count().catch(() => 0),
    prisma.student.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.student.count({ where: { status: "INACTIVE" } }).catch(() => 0),
    prisma.student.count({ where: { status: "AT_RISK" } }).catch(() => 0),
    prisma.enrollment.count().catch(() => 0),
    countDupes("email"),
    countDupes("document"),
    countDupes("phone"),
  ]);

  const totalDupes = dupEmail + dupDoc + dupPhone;

  return NextResponse.json({
    info: "POST = sync todos | POST?onlyActive=true = so ativos | POST?onlyActive=true remove inativos",
    students: { total, active, inactive, atRisk },
    enrollments,
    duplicates: {
      byEmail: dupEmail,
      byCPF: dupDoc,
      byPhone: dupPhone,
      total: totalDupes,
    },
    hint: totalDupes > 0
      ? `${totalDupes} grupos de duplicatas encontrados (email:${dupEmail} CPF:${dupDoc} tel:${dupPhone}). Execute POST para limpar.`
      : "Nenhuma duplicata encontrada.",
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
  // 1. Dedup by email (exact)
  await dedupByField("email", results);

  // 2. Dedup by CPF/document (same CPF = same person, even with different emails)
  await dedupByField("document", results);

  // 3. Dedup by phone (same phone = very likely same person)
  await dedupByField("phone", results);
}

async function dedupByField(
  field: "email" | "document" | "phone",
  results: { dedup: { merged: number; removed: number } }
) {
  // Find values that appear more than once (ignore null)
  const duplicates: { value: string; count: bigint }[] = await prisma.$queryRawUnsafe(`
    SELECT "${field}" as value, COUNT(*) as count
    FROM students
    WHERE "${field}" IS NOT NULL AND "${field}" != ''
    GROUP BY "${field}"
    HAVING COUNT(*) > 1
  `);

  if (duplicates.length === 0) {
    console.log(`[Dedup] No duplicate ${field}s found`);
    return;
  }

  console.log(`[Dedup] Found ${duplicates.length} duplicate ${field}s`);

  for (const dup of duplicates) {
    try {
      // Find all students matching this field value
      const where = field === "email"
        ? { email: dup.value }
        : field === "document"
        ? { document: dup.value }
        : { phone: dup.value };

      const students = await prisma.student.findMany({
        where,
        include: {
          _count: {
            select: { enrollments: true, touchpoints: true, messages: true, tags: true, notes: true },
          },
        },
      });

      if (students.length <= 1) continue;

      // Keep the record with the most data (enrollments + interactions)
      // Tiebreak: prefer ACTIVE over INACTIVE, then oldest createdAt
      const keeper = students.sort((a, b) => {
        const aScore = a._count.enrollments * 3 + a._count.touchpoints + a._count.messages + a._count.tags;
        const bScore = b._count.enrollments * 3 + b._count.touchpoints + b._count.messages + b._count.tags;
        if (bScore !== aScore) return bScore - aScore;
        // Prefer ACTIVE over INACTIVE
        if (a.status === "ACTIVE" && b.status !== "ACTIVE") return -1;
        if (b.status === "ACTIVE" && a.status !== "ACTIVE") return 1;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      })[0];

      const toRemove = students.filter((s) => s.id !== keeper.id);

      for (const dupe of toRemove) {
        await mergeStudentIntoKeeper(keeper.id, dupe, results);
      }

      results.dedup.merged++;
    } catch (err) {
      console.error(`[Dedup] Error deduplicating ${field}=${dup.value}:`, err);
    }
  }
}

async function mergeStudentIntoKeeper(
  keeperId: string,
  dupe: { id: string; phone: string | null; document: string | null; cursEducaId: string | null; clintContactId: string | null; lastAccessAt: Date | null; progressPercent: number; healthScore: number },
  results: { dedup: { removed: number } }
) {
  // Move all relations to keeper
  await prisma.enrollment.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });
  await prisma.touchpoint.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });
  await prisma.message.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });
  await prisma.studentNote.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });
  await prisma.task.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });
  await prisma.notification.updateMany({ where: { studentId: dupe.id }, data: { studentId: keeperId } });

  // Merge tags (skip if already exists on keeper)
  const dupeTags = await prisma.studentTag.findMany({ where: { studentId: dupe.id } });
  for (const dt of dupeTags) {
    await prisma.studentTag.upsert({
      where: { studentId_tagId: { studentId: keeperId, tagId: dt.tagId } },
      update: {},
      create: { studentId: keeperId, tagId: dt.tagId },
    }).catch(() => {});
  }
  await prisma.studentTag.deleteMany({ where: { studentId: dupe.id } });

  // Merge best data into keeper
  const keeper = await prisma.student.findUnique({ where: { id: keeperId } });
  if (keeper) {
    await prisma.student.update({
      where: { id: keeperId },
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
  }

  // Nullify unique fields on dupe before deleting
  await prisma.student.update({
    where: { id: dupe.id },
    data: {
      email: `__deleted_${dupe.id}@dedup`,
      cursEducaId: null,
      clintContactId: null,
      document: null,
      phone: null,
    },
  });
  await prisma.student.delete({ where: { id: dupe.id } });

  results.dedup.removed++;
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
  results: { enrollments: { imported: number; updated: number; errors: number; transitions: number; transitionErrors: number } }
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
  results: { enrollments: { imported: number; updated: number; errors: number; transitions: number; transitionErrors: number } }
) {
  const existing = await prisma.enrollment.findFirst({
    where: { cursEducaEnrollId },
  });

  const memberGroupName = enrollment.memberGroup?.name || null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = {
    contentName: enrollment.content?.title || "Sem titulo",
    contentId: enrollment.content?.id ? String(enrollment.content.id) : null,
    progress: enrollment.progress ?? 0,
    situation: enrollment.situationId === 1 ? "ACTIVE" : enrollment.situationId === 2 ? "CANCELLED" : "EXPIRED",
    memberGroup: memberGroupName,
    enrolledAt: enrollment.boughtAt ? new Date(enrollment.boughtAt) : new Date(),
    expiresAt: enrollment.expiresAt ? new Date(enrollment.expiresAt) : null,
  };

  if (existing) {
    const statusChanged = existing.situation !== data.situation;
    await prisma.enrollment.update({ where: { id: existing.id }, data });

    if (statusChanged) {
      // Best-effort audit: never fail the enrollment update because of an audit write.
      // If this throws, we log + count but allow the sync to continue.
      try {
        await prisma.enrollmentStatusChange.create({
          data: {
            enrollmentId: existing.id,
            studentId,
            memberGroup: data.memberGroup,
            fromStatus: existing.situation,
            toStatus: data.situation,
            expiresAtBefore: existing.expiresAt,
            expiresAtAfter: data.expiresAt,
          },
        });
        results.enrollments.transitions++;
      } catch (err) {
        results.enrollments.transitionErrors++;
        console.error(`[Sync] enrollmentStatusChange.create failed for enrollment ${existing.id}:`, err);
      }
    }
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

// ==================== STATUS FROM ENROLLMENTS ====================

/**
 * Derive student ACTIVE/INACTIVE status from enrollment data.
 * A student is ACTIVE only if they have at least one enrollment "em andamento"
 * (situation = "ACTIVE", i.e. situationId = 1 from Curseduca).
 * Students with no ACTIVE enrollments are marked INACTIVE.
 */
async function updateStudentStatusFromEnrollments(): Promise<{ activated: number; deactivated: number }> {
  // Get IDs of students that have at least one ACTIVE enrollment
  const activeEnrollmentRows = await prisma.enrollment.findMany({
    where: { situation: "ACTIVE" },
    select: { studentId: true },
    distinct: ["studentId"],
  });

  const studentIdsWithActiveEnrollment = activeEnrollmentRows.map((r) => r.studentId);

  let activated = 0;
  let deactivated = 0;

  if (studentIdsWithActiveEnrollment.length > 0) {
    // Activate students who have an active enrollment (but aren't already ACTIVE or CHURNED)
    const activateResult = await prisma.student.updateMany({
      where: {
        id: { in: studentIdsWithActiveEnrollment },
        status: { notIn: ["ACTIVE", "CHURNED"] },
      },
      data: { status: "ACTIVE" },
    });
    activated = activateResult.count;

    // Deactivate students who have NO active enrollment (exclude CHURNED, GRADUATED)
    const deactivateResult = await prisma.student.updateMany({
      where: {
        id: { notIn: studentIdsWithActiveEnrollment },
        status: { notIn: ["INACTIVE", "CHURNED", "GRADUATED"] },
      },
      data: { status: "INACTIVE" },
    });
    deactivated = deactivateResult.count;
  } else {
    // No active enrollments found at all — mark everyone not CHURNED/GRADUATED as INACTIVE
    const deactivateResult = await prisma.student.updateMany({
      where: { status: { notIn: ["INACTIVE", "CHURNED", "GRADUATED"] } },
      data: { status: "INACTIVE" },
    });
    deactivated = deactivateResult.count;
  }

  console.log(`[StatusSync] ${studentIdsWithActiveEnrollment.length} students have active enrollments`);
  return { activated, deactivated };
}

// ==================== FIRST PURCHASE (1ª compra) ====================

/**
 * Consolida a 1ª compra por aluno = min(enrollment.enrolledAt) (o enrolledAt já é o boughtAt).
 */
async function updateFirstPurchase(): Promise<number> {
  const groups = await prisma.enrollment.groupBy({
    by: ["studentId"],
    _min: { enrolledAt: true },
  });
  let updated = 0;
  for (const g of groups) {
    if (!g._min.enrolledAt) continue;
    await prisma.student.update({
      where: { id: g.studentId },
      data: { firstPurchaseAt: g._min.enrolledAt },
    });
    updated++;
  }
  return updated;
}

/**
 * Garante 1 linha de ficha (aluno, Supabase) por aluno sincronizado do Curseduca.
 * Faz upsert por curseduca_id gravando identidade (nome/whatsapp/email) + data_compra.
 *
 * NÃO-DESTRUTIVO: todos os campos usam coalesce(aluno.X, excluded.X), preservando o que
 * a Evê/n8n ou a edição da ficha no front já definiram — o sync só preenche o que está vazio.
 * Processa TODOS os alunos com curseduca_id (data_compra fica null pra quem não tem 1ª compra).
 * Upsert em lotes.
 */
async function upsertAlunoFichas(): Promise<number> {
  const rows = await prisma.student.findMany({
    where: { cursEducaId: { not: null } },
    select: { cursEducaId: true, name: true, phone: true, email: true, firstPurchaseAt: true },
  });
  if (rows.length === 0) return 0;

  const BATCH = 500;
  let written = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await withRankingClient(async (client) => {
      const values: string[] = [];
      const params: (string | Date | null)[] = [];
      chunk.forEach((r, idx) => {
        const base = idx * 5;
        // whatsapp: só dígitos (convenção da coluna aluno.whatsapp)
        const whatsapp = r.phone ? r.phone.replace(/\D/g, "") : null;
        params.push(
          r.cursEducaId as string,
          r.name ?? null,
          whatsapp,
          r.email ?? null,
          r.firstPurchaseAt ?? null
        );
        values.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}::timestamptz)`
        );
      });
      await client.query(
        `insert into aluno (curseduca_id, nome, whatsapp, email, data_compra)
         values ${values.join(", ")}
         on conflict (curseduca_id) do update
           set nome        = coalesce(aluno.nome, excluded.nome),
               whatsapp    = coalesce(aluno.whatsapp, excluded.whatsapp),
               email       = coalesce(aluno.email, excluded.email),
               data_compra = coalesce(aluno.data_compra, excluded.data_compra),
               updated_at  = now()`,
        params
      );
    });
    written += chunk.length;
  }
  return written;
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
