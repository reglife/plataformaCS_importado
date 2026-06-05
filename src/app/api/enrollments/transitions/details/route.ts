import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValid, parseISO } from "date-fns";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateStr   = searchParams.get("date");
    const fromStatus = searchParams.get("fromStatus");
    const toStatus   = searchParams.get("toStatus");
    const memberGroup = searchParams.get("memberGroup");

    if (!dateStr || !toStatus) {
      return NextResponse.json(
        { error: "Parametros obrigatorios: date, toStatus" },
        { status: 400 }
      );
    }

    // date eh YYYY-MM-DD no fuso local (Sao Paulo). Convertemos para intervalo UTC.
    // SP=-03, entao 2026-06-02 00:00 SP = 2026-06-02 03:00 UTC.
    // Usamos parseISO com offset explicito (-03:00) em vez de startOfDay/endOfDay,
    // que dependem do TZ do servidor e dao resultado errado em UTC.
    const gte = parseISO(`${dateStr}T00:00:00.000-03:00`);
    const lte = parseISO(`${dateStr}T23:59:59.999-03:00`);
    if (!isValid(gte) || !isValid(lte)) {
      return NextResponse.json(
        { error: `Data invalida: ${dateStr} (esperado YYYY-MM-DD)` },
        { status: 400 }
      );
    }

    // Para ACTIVE -> EXPIRED filtramos por expiresAtBefore (data real da
    // expiracao); para demais transicoes, por changedAt. Mantem consistencia
    // com o bucketing usado em /summary (lib/transitions.ts).
    const isExpirationTransition = fromStatus === "ACTIVE" && toStatus === "EXPIRED";
    const dateField = isExpirationTransition ? "expiresAtBefore" : "changedAt";

    const events = await prisma.enrollmentStatusChange.findMany({
      where: {
        [dateField]: { gte, lte },
        toStatus,
        ...(fromStatus ? { fromStatus } : {}),
        ...(memberGroup ? { memberGroup } : {}),
      },
      orderBy: { changedAt: "desc" },
      include: {
        enrollment: { select: { id: true, contentName: true, memberGroup: true } },
      },
    });

    // Buscar dados dos alunos em uma query (evita N+1)
    const studentIds = Array.from(new Set(events.map((e) => e.studentId)));
    const studentRows = await prisma.student.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, name: true, email: true, phone: true },
    });
    const studentMap = new Map(studentRows.map((s) => [s.id, s]));

    // Agrupa por aluno. Cada aluno vira uma entrada com as N matriculas
    // que tiveram a transicao no dia. Garante contagem unica de pessoas.
    type EnrollmentDetail = {
      enrollmentId: string;
      contentName: string;
      memberGroup: string | null;
      changedAt: string;
      expiresAtBefore: string | null;
      expiresAtAfter: string | null;
      daysExpiredBefore: number | null;
    };
    type StudentGroup = {
      student: { id: string; name: string; email: string; phone: string | null };
      enrollments: EnrollmentDetail[];
    };

    const grouped = new Map<string, StudentGroup>();

    for (const ev of events) {
      const daysExpiredBefore =
        ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE" && ev.expiresAtBefore
          ? Math.max(0, Math.floor((ev.changedAt.getTime() - ev.expiresAtBefore.getTime()) / ONE_DAY_MS))
          : null;

      const detail: EnrollmentDetail = {
        enrollmentId: ev.enrollment?.id ?? "",
        contentName: ev.enrollment?.contentName ?? "(matricula removida)",
        memberGroup: ev.enrollment?.memberGroup ?? null,
        changedAt: ev.changedAt.toISOString(),
        expiresAtBefore: ev.expiresAtBefore?.toISOString() ?? null,
        expiresAtAfter:  ev.expiresAtAfter?.toISOString() ?? null,
        daysExpiredBefore,
      };

      const existing = grouped.get(ev.studentId);
      if (existing) {
        existing.enrollments.push(detail);
      } else {
        const s = studentMap.get(ev.studentId);
        grouped.set(ev.studentId, {
          student: s
            ? { id: s.id, name: s.name, email: s.email, phone: s.phone }
            : { id: ev.studentId, name: "(aluno removido)", email: "", phone: null },
          enrollments: [detail],
        });
      }
    }

    // Ordena alunos por nome (pt-BR) para listagem estavel no UI.
    const students = Array.from(grouped.values()).sort((a, b) =>
      a.student.name.localeCompare(b.student.name, "pt-BR")
    );

    return NextResponse.json({
      students,
      counts: {
        students: students.length,
        enrollments: events.length,
      },
    });
  } catch (err) {
    console.error("[transitions/details] error:", err);
    return NextResponse.json({ error: "Falha ao buscar detalhes", details: String(err) }, { status: 500 });
  }
}
