import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { comunidadeEnrollmentFilter, TURMAS_COMUNIDADE } from "@/lib/turmas";

const statusLabels: Record<string, string> = {
  ACTIVE: "Ativo",
  AT_RISK: "Em Risco",
  INACTIVE: "Inativo",
  CHURNED: "Churned",
  GRADUATED: "Graduado",
};

const segmentLabels: Record<string, string> = {
  ONBOARDING: "Onboarding",
  ADOPTING: "Adocao",
  ENGAGED: "Engajado",
  POWER_USER: "Power User",
  AT_RISK: "Em Risco",
};

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  // Wrap in quotes if contains comma, quote, or newline
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(date: Date | string | null): string {
  if (!date) return "";
  return new Date(date).toLocaleDateString("pt-BR");
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status");
    const csMemberId = searchParams.get("csMemberId");
    const turma = searchParams.get("turma");

    let turmaWhere = {};
    if (turma === "COMUNIDADE") {
      turmaWhere = comunidadeEnrollmentFilter(false);
    } else if (turma) {
      const matches = TURMAS_COMUNIDADE.filter((t) =>
        t.toLowerCase().includes(turma.toLowerCase())
      );
      if (matches.length > 0) {
        turmaWhere = { enrollments: { some: { memberGroup: { in: matches } } } };
      }
    }

    const where = {
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search } },
        ],
      }),
      ...(status && { status }),
      ...(csMemberId && { csMemberId }),
      ...turmaWhere,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const students = await prisma.student.findMany({
      where: where as any,
      include: {
        csMember: { select: { name: true } },
        tags: { include: { tag: { select: { name: true } } } },
        enrollments: {
          where: { situation: "ACTIVE" },
          select: { contentName: true, progress: true },
          orderBy: { enrolledAt: "desc" },
        },
      },
      orderBy: { name: "asc" },
    });

    const headers = [
      "Nome",
      "Email",
      "Telefone",
      "CPF",
      "Status",
      "Segmento",
      "Health Score",
      "Progresso (%)",
      "CSM",
      "Tags",
      "Ultimo Acesso",
      "Data de Matricula",
      "Matriculas Ativas",
    ];

    const rows = students.map((s) => [
      escapeCell(s.name),
      escapeCell(s.email),
      escapeCell(s.phone),
      escapeCell(s.document),
      escapeCell(statusLabels[s.status] ?? s.status),
      escapeCell(segmentLabels[s.segment] ?? s.segment),
      escapeCell(s.healthScore),
      escapeCell(Math.round(s.progressPercent)),
      escapeCell(s.csMember?.name),
      escapeCell(s.tags.map((t) => t.tag.name).join("; ")),
      escapeCell(formatDate(s.lastAccessAt)),
      escapeCell(formatDate(s.enrollmentDate)),
      escapeCell(s.enrollments.map((e) => `${e.contentName} (${Math.round(e.progress)}%)`).join("; ")),
    ]);

    const csvLines = [
      headers.join(","),
      ...rows.map((r) => r.join(",")),
    ];

    // BOM for Excel UTF-8 recognition
    const bom = "\uFEFF";
    const csv = bom + csvLines.join("\r\n");

    const date = new Date().toISOString().slice(0, 10);
    const filename = `alunos_reglife_${date}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json({ error: "Falha ao exportar" }, { status: 500 });
  }
}
