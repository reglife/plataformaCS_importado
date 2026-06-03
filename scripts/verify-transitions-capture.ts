// Smoke test para confirmar que mudancas de situation geram registros em enrollment_status_changes.
// Cria um aluno + matricula descartaveis, simula transicoes e checa os eventos. Limpa tudo no final.
import { prisma } from "@/lib/prisma";

async function main() {
  const sentinelEmail = `transitions-test-${Date.now()}@example.com`;
  const student = await prisma.student.create({
    data: { name: "Transitions Test", email: sentinelEmail, status: "ACTIVE", segment: "ONBOARDING" },
  });
  const enrollment = await prisma.enrollment.create({
    data: {
      studentId: student.id,
      contentName: "Curso Teste",
      situation: "ACTIVE",
      memberGroup: "Turma X",
      expiresAt: new Date("2026-05-01"),
    },
  });

  try {
    // Simula um sync que detecta ACTIVE -> EXPIRED
    const before = enrollment;
    const updated = await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { situation: "EXPIRED" },
    });
    if (before.situation !== updated.situation) {
      await prisma.enrollmentStatusChange.create({
        data: {
          enrollmentId: enrollment.id,
          studentId: student.id,
          memberGroup: enrollment.memberGroup,
          fromStatus: before.situation,
          toStatus: updated.situation!,
          expiresAtBefore: before.expiresAt,
          expiresAtAfter: updated.expiresAt,
        },
      });
    }

    // Simula renovacao EXPIRED -> ACTIVE
    const before2 = updated;
    const renewed = await prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { situation: "ACTIVE", expiresAt: new Date("2026-12-01") },
    });
    if (before2.situation !== renewed.situation) {
      await prisma.enrollmentStatusChange.create({
        data: {
          enrollmentId: enrollment.id,
          studentId: student.id,
          memberGroup: renewed.memberGroup,
          fromStatus: before2.situation,
          toStatus: renewed.situation!,
          expiresAtBefore: before2.expiresAt,
          expiresAtAfter: renewed.expiresAt,
        },
      });
    }

    const events = await prisma.enrollmentStatusChange.findMany({
      where: { enrollmentId: enrollment.id },
      orderBy: { changedAt: "asc" },
    });

    console.log(`Eventos registrados: ${events.length}`);
    for (const ev of events) {
      console.log(`  ${ev.fromStatus} -> ${ev.toStatus} em ${ev.changedAt.toISOString()}`);
    }

    if (events.length !== 2) {
      console.error("FALHOU: esperava 2 eventos");
      process.exit(1);
    }
    if (events[0].fromStatus !== "ACTIVE" || events[0].toStatus !== "EXPIRED") {
      console.error("FALHOU: primeiro evento incorreto");
      process.exit(1);
    }
    if (events[1].fromStatus !== "EXPIRED" || events[1].toStatus !== "ACTIVE") {
      console.error("FALHOU: segundo evento incorreto");
      process.exit(1);
    }
    console.log("OK");
  } finally {
    await prisma.enrollmentStatusChange.deleteMany({ where: { enrollmentId: enrollment.id } });
    await prisma.enrollment.delete({ where: { id: enrollment.id } });
    await prisma.student.delete({ where: { id: student.id } });
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
