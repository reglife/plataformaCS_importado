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

    const events = await prisma.enrollmentStatusChange.findMany({
      where: {
        changedAt: { gte, lte },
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
    const students = await prisma.student.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, name: true, email: true, phone: true },
    });
    const studentMap = new Map(students.map((s) => [s.id, s]));

    const out = events.map((ev) => {
      const daysExpiredBefore =
        ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE" && ev.expiresAtBefore
          ? Math.max(0, Math.floor((ev.changedAt.getTime() - ev.expiresAtBefore.getTime()) / ONE_DAY_MS))
          : null;

      const student = studentMap.get(ev.studentId);

      return {
        changedAt: ev.changedAt.toISOString(),
        student: student
          ? { id: student.id, name: student.name, email: student.email, phone: student.phone }
          : { id: ev.studentId, name: "(aluno removido)", email: "", phone: null },
        enrollment: ev.enrollment
          ? {
              id: ev.enrollment.id,
              contentName: ev.enrollment.contentName,
              memberGroup: ev.enrollment.memberGroup,
            }
          : { id: "", contentName: "(matricula removida)", memberGroup: null },
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        expiresAtBefore: ev.expiresAtBefore?.toISOString() ?? null,
        expiresAtAfter:  ev.expiresAtAfter?.toISOString() ?? null,
        daysExpiredBefore,
      };
    });

    return NextResponse.json({ events: out });
  } catch (err) {
    console.error("[transitions/details] error:", err);
    return NextResponse.json({ error: "Falha ao buscar detalhes", details: String(err) }, { status: 500 });
  }
}
