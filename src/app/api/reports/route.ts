import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "overview";
    const format = searchParams.get("format") || "json";

    if (type === "overview") {
      const [
        totalStudents,
        statusDistribution,
        segmentDistribution,
        healthDistribution,
        monthlySuccessCases,
        teamStats,
      ] = await Promise.all([
        prisma.student.count(),
        prisma.student.groupBy({
          by: ["status"],
          _count: true,
        }),
        prisma.student.groupBy({
          by: ["segment"],
          _count: true,
        }),
        getHealthDistribution(),
        prisma.successCase.groupBy({
          by: ["status"],
          _count: true,
        }),
        getTeamStats(),
      ]);

      const data = {
        totalStudents,
        statusDistribution: statusDistribution.map((s) => ({
          name: s.status,
          value: s._count,
        })),
        segmentDistribution: segmentDistribution.map((s) => ({
          name: s.segment,
          value: s._count,
        })),
        healthDistribution,
        monthlySuccessCases: monthlySuccessCases.map((s) => ({
          name: s.status,
          value: s._count,
        })),
        teamStats,
      };

      if (format === "csv") {
        return generateCSV(data);
      }

      return NextResponse.json(data);
    }

    if (type === "students") {
      const students = await prisma.student.findMany({
        select: {
          name: true,
          email: true,
          phone: true,
          status: true,
          segment: true,
          healthScore: true,
          progressPercent: true,
          lastAccessAt: true,
          enrollmentDate: true,
          csMember: { select: { name: true } },
        },
        orderBy: { name: "asc" },
      });

      if (format === "csv") {
        const headers = ["Nome", "Email", "Telefone", "Status", "Segmento", "Health Score", "Progresso %", "Ultimo Acesso", "Data Matricula", "CSM"];
        const rows = students.map((s) => [
          s.name,
          s.email,
          s.phone || "",
          s.status,
          s.segment,
          String(s.healthScore),
          String(Math.round(s.progressPercent)),
          s.lastAccessAt ? new Date(s.lastAccessAt).toLocaleDateString("pt-BR") : "",
          s.enrollmentDate ? new Date(s.enrollmentDate).toLocaleDateString("pt-BR") : "",
          s.csMember?.name || "",
        ]);

        const csv = [headers.join(","), ...rows.map((r) => r.map((c) => `"${c}"`).join(","))].join("\n");

        return new NextResponse(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="alunos_reglife_${new Date().toISOString().split("T")[0]}.csv"`,
          },
        });
      }

      return NextResponse.json({ students });
    }

    if (type === "tasks") {
      const tasks = await prisma.task.findMany({
        select: {
          title: true,
          type: true,
          priority: true,
          status: true,
          dueDate: true,
          completedAt: true,
          csMember: { select: { name: true } },
          student: { select: { name: true } },
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      });

      if (format === "csv") {
        const headers = ["Titulo", "Tipo", "Prioridade", "Status", "Data Limite", "Concluida em", "CSM", "Aluno", "Criada em"];
        const rows = tasks.map((t) => [
          t.title,
          t.type,
          t.priority,
          t.status,
          t.dueDate ? new Date(t.dueDate).toLocaleDateString("pt-BR") : "",
          t.completedAt ? new Date(t.completedAt).toLocaleDateString("pt-BR") : "",
          t.csMember.name,
          t.student?.name || "",
          new Date(t.createdAt).toLocaleDateString("pt-BR"),
        ]);

        const csv = [headers.join(","), ...rows.map((r) => r.map((c) => `"${c}"`).join(","))].join("\n");

        return new NextResponse(csv, {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="tarefas_reglife_${new Date().toISOString().split("T")[0]}.csv"`,
          },
        });
      }

      return NextResponse.json({ tasks });
    }

    return NextResponse.json({ error: "Invalid report type" }, { status: 400 });
  } catch (error) {
    console.error("Reports error:", error);
    return NextResponse.json({ error: "Failed to generate report" }, { status: 500 });
  }
}

async function getHealthDistribution() {
  const ranges = [
    { label: "Critico (0-29)", min: 0, max: 29 },
    { label: "Risco (30-49)", min: 30, max: 49 },
    { label: "Atencao (50-69)", min: 50, max: 69 },
    { label: "Bom (70-89)", min: 70, max: 89 },
    { label: "Excelente (90-100)", min: 90, max: 100 },
  ];

  const distribution = await Promise.all(
    ranges.map(async (range) => {
      const count = await prisma.student.count({
        where: {
          healthScore: { gte: range.min, lte: range.max },
        },
      });
      return { name: range.label, value: count };
    })
  );

  return distribution;
}

async function getTeamStats() {
  const members = await prisma.csMember.findMany({
    where: { isActive: true },
    include: {
      _count: { select: { students: true, tasks: true } },
    },
  });

  return Promise.all(
    members.map(async (m) => {
      const avg = await prisma.student.aggregate({
        where: { csMemberId: m.id },
        _avg: { healthScore: true },
      });
      const completed = await prisma.task.count({
        where: {
          csMemberId: m.id,
          status: "COMPLETED",
          completedAt: {
            gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          },
        },
      });
      return {
        name: m.name,
        students: m._count.students,
        tasks: m._count.tasks,
        completedThisMonth: completed,
        avgHealth: Math.round(avg._avg.healthScore || 0),
      };
    })
  );
}

function generateCSV(data: Record<string, unknown>) {
  const lines = [
    "Metrica,Valor",
    `Total de Alunos,${data.totalStudents}`,
    "",
    "Status,Quantidade",
    ...(data.statusDistribution as { name: string; value: number }[]).map(
      (s) => `${s.name},${s.value}`
    ),
    "",
    "Segmento,Quantidade",
    ...(data.segmentDistribution as { name: string; value: number }[]).map(
      (s) => `${s.name},${s.value}`
    ),
    "",
    "Health Score,Quantidade",
    ...(data.healthDistribution as { name: string; value: number }[]).map(
      (s) => `${s.name},${s.value}`
    ),
  ];

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio_reglife_${new Date().toISOString().split("T")[0]}.csv"`,
    },
  });
}
