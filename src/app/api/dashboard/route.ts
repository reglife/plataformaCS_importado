import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TURMAS_COMUNIDADE } from "@/lib/turmas";

/**
 * GET /api/dashboard
 * Supports query params:
 *   ?turmas=COM - Anual,COM 3.0 - Anual  (comma-separated turma names)
 *   ?turmas=COMUNIDADE                     (shortcut for all community turmas)
 *   ?situation=ACTIVE                       (enrollment situation filter)
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const turmasParam = searchParams.get("turmas") || "";
    const situationParam = searchParams.get("situation") || "";

    // Resolve turma list
    let selectedTurmas: string[] = [];
    if (turmasParam === "COMUNIDADE") {
      selectedTurmas = [...TURMAS_COMUNIDADE];
    } else if (turmasParam) {
      selectedTurmas = turmasParam.split(",").map((t) => t.trim()).filter(Boolean);
    }

    // Build enrollment sub-filter for student queries
    const hasTurmaFilter = selectedTurmas.length > 0;
    const hasSituationFilter = !!situationParam;
    const hasEnrollmentFilter = hasTurmaFilter || hasSituationFilter;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let enrollmentFilter: any = {};
    if (hasEnrollmentFilter) {
      const enrollmentSome: Record<string, unknown> = {};
      if (hasTurmaFilter) enrollmentSome.memberGroup = { in: selectedTurmas };
      if (hasSituationFilter) enrollmentSome.situation = situationParam;
      enrollmentFilter = { enrollments: { some: enrollmentSome } };
    }

    // Filtered student count (students matching the enrollment filter)
    const filteredCount = hasEnrollmentFilter
      ? await prisma.student.count({ where: enrollmentFilter })
      : null;

    const [
      totalStudents,
      activeStudents,
      inactiveStudents,
      atRiskStudents,
      churnedStudents,
      successCases,
      pendingTasks,
      avgHealth,
      messagesToday,
      teamMembers,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.student.count({ where: { status: "ACTIVE" } }),
      prisma.student.count({ where: { status: "INACTIVE" } }),
      prisma.student.count({ where: { status: "AT_RISK" } }),
      prisma.student.count({ where: { status: "CHURNED" } }),
      prisma.successCase.count({ where: { status: "PUBLISHED" } }).catch(() => 0),
      prisma.task.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] } } }).catch(() => 0),
      prisma.student.aggregate({ _avg: { healthScore: true } }),
      prisma.message.count({
        where: {
          sentAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }).catch(() => 0),
      prisma.csMember.findMany({
        where: { isActive: true },
        include: {
          _count: { select: { students: true, tasks: true } },
        },
      }),
    ]);

    // Team performance
    const teamPerformance = await Promise.all(
      teamMembers.map(async (member) => {
        const studentAvg = await prisma.student.aggregate({
          where: { csMemberId: member.id },
          _avg: { healthScore: true },
        });
        const completedThisMonth = await prisma.task.count({
          where: {
            csMemberId: member.id,
            status: "COMPLETED",
            completedAt: {
              gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            },
          },
        });
        return {
          name: member.name,
          students: member._count.students,
          tasksCompleted: completedThisMonth,
          avgHealth: Math.round(studentAvg._avg.healthScore || 0),
        };
      })
    );

    // Recent alerts
    const recentAlerts = await prisma.student.findMany({
      where: {
        OR: [
          { healthScore: { lt: 40 } },
          { status: "AT_RISK" },
          { lastAccessAt: { lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) } },
        ],
      },
      select: { id: true, name: true, healthScore: true, status: true, lastAccessAt: true },
      orderBy: { healthScore: "asc" },
      take: 10,
    });

    return NextResponse.json({
      totalStudents,
      activeStudents,
      inactiveStudents,
      atRiskStudents,
      churnedStudents,
      filteredStudents: filteredCount,
      filterActive: hasEnrollmentFilter,
      successCases,
      pendingTasks,
      avgHealthScore: Math.round(avgHealth._avg.healthScore || 0),
      messagesToday,
      teamPerformance,
      recentAlerts: recentAlerts.map((s) => ({
        id: s.id,
        studentName: s.name,
        type: s.healthScore < 40 ? "AT_RISK" : s.status === "AT_RISK" ? "AT_RISK" : "LOW_PROGRESS",
        message:
          s.healthScore < 40
            ? `Health score critico: ${s.healthScore}`
            : s.lastAccessAt
            ? `Sem acesso desde ${new Date(s.lastAccessAt).toLocaleDateString("pt-BR")}`
            : "Sem acesso registrado",
        createdAt: new Date().toISOString(),
      })),
    });
  } catch (error) {
    console.error("Dashboard error:", error);
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 });
  }
}
