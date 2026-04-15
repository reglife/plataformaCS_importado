import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // Turmas principais: COM, BF, blackfriday (case-insensitive partial match)
    const activeTurmasFilter = {
      enrollments: {
        some: {
          situation: "ACTIVE",
          OR: [
            { memberGroup: { contains: "COM", mode: "insensitive" as const } },
            { memberGroup: { contains: "BF", mode: "insensitive" as const } },
            { memberGroup: { contains: "blackfriday", mode: "insensitive" as const } },
          ],
        },
      },
    };

    const [
      totalStudents,
      activeStudents,
      atRiskStudents,
      churnedStudents,
      successCases,
      pendingTasks,
      avgHealth,
      messagesToday,
      teamMembers,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.student.count({ where: activeTurmasFilter }),
      prisma.student.count({ where: { status: "AT_RISK" } }),
      prisma.student.count({ where: { status: "CHURNED" } }),
      prisma.successCase.count({ where: { status: "PUBLISHED" } }),
      prisma.task.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] } } }),
      prisma.student.aggregate({ _avg: { healthScore: true } }),
      prisma.message.count({
        where: {
          sentAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
      prisma.csMember.findMany({
        where: { isActive: true },
        include: {
          _count: { select: { students: true, tasks: true } },
        },
      }),
    ]);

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

    // Recent alerts: students with low health or no recent access
    const recentAlerts = await prisma.student.findMany({
      where: {
        OR: [
          { healthScore: { lt: 40 } },
          { status: "AT_RISK" },
          {
            lastAccessAt: {
              lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        healthScore: true,
        status: true,
        lastAccessAt: true,
      },
      orderBy: { healthScore: "asc" },
      take: 10,
    });

    return NextResponse.json({
      totalStudents,
      activeStudents,
      atRiskStudents,
      churnedStudents,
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
