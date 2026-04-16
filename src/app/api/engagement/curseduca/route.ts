import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    // Parallel queries
    const [
      totalStudents,
      activeLastWeek,
      activeLastMonth,
      progressStats,
      enrollmentsByGroup,
      recentActivity,
      atRisk,
    ] = await Promise.all([
      // Total students
      prisma.student.count(),

      // Active last 7 days
      prisma.student.count({
        where: { lastAccessAt: { gte: sevenDaysAgo } },
      }),

      // Active last 30 days
      prisma.student.count({
        where: { lastAccessAt: { gte: thirtyDaysAgo } },
      }),

      // Progress distribution
      prisma.student.aggregate({
        _avg: { progressPercent: true },
        _count: { id: true },
      }),

      // Enrollments grouped by member_group with active count
      prisma.enrollment.groupBy({
        by: ["memberGroup", "contentName"],
        where: { memberGroup: { not: null } },
        _count: { id: true },
        _avg: { progress: true },
        orderBy: { _count: { id: "desc" } },
        take: 20,
      }),

      // Recent activity - students with lastAccessAt
      prisma.student.findMany({
        where: { lastAccessAt: { not: null } },
        select: {
          id: true,
          name: true,
          email: true,
          lastAccessAt: true,
          progressPercent: true,
          status: true,
          enrollments: {
            select: { contentName: true, memberGroup: true },
            orderBy: { enrolledAt: "desc" },
            take: 1,
          },
        },
        orderBy: { lastAccessAt: "desc" },
        take: 20,
      }),

      // At risk - inactive > 14 days with ACTIVE status
      prisma.student.findMany({
        where: {
          status: "ACTIVE",
          OR: [
            { lastAccessAt: { lt: fourteenDaysAgo } },
            { lastAccessAt: null },
          ],
        },
        select: {
          id: true,
          name: true,
          email: true,
          lastAccessAt: true,
          healthScore: true,
        },
        orderBy: { healthScore: "asc" },
        take: 20,
      }),
    ]);

    // Completion rate (progress >= 80%)
    const completedStudents = await prisma.student.count({
      where: { progressPercent: { gte: 80 } },
    });

    // Progress distribution buckets
    const [p0, p25, p50, p75, p100] = await Promise.all([
      prisma.student.count({ where: { progressPercent: { lt: 25 } } }),
      prisma.student.count({ where: { progressPercent: { gte: 25, lt: 50 } } }),
      prisma.student.count({ where: { progressPercent: { gte: 50, lt: 75 } } }),
      prisma.student.count({ where: { progressPercent: { gte: 75, lt: 100 } } }),
      prisma.student.count({ where: { progressPercent: { gte: 100 } } }),
    ]);

    // Build top courses from enrollment groups
    const courseMap: Record<string, { enrollments: number; progressSum: number; activeStudents: number }> = {};
    for (const row of enrollmentsByGroup) {
      const key = (row.memberGroup || row.contentName || "").trim();
      if (!key) continue;
      if (!courseMap[key]) {
        courseMap[key] = { enrollments: 0, progressSum: 0, activeStudents: 0 };
      }
      courseMap[key].enrollments += row._count.id;
      courseMap[key].progressSum += (row._avg.progress || 0) * row._count.id;
    }

    // Count active students per memberGroup
    const activeByGroup = await prisma.enrollment.groupBy({
      by: ["memberGroup"],
      where: {
        memberGroup: { not: null },
        situation: "ACTIVE",
      },
      _count: { id: true },
    });

    for (const row of activeByGroup) {
      const key = (row.memberGroup || "").trim();
      if (courseMap[key]) {
        courseMap[key].activeStudents = row._count.id;
      }
    }

    const topCourses = Object.entries(courseMap)
      .map(([name, data]) => ({
        name,
        enrollments: data.enrollments,
        avgProgress: data.enrollments > 0 ? data.progressSum / data.enrollments : 0,
        activeStudents: data.activeStudents,
      }))
      .sort((a, b) => b.activeStudents - a.activeStudents)
      .slice(0, 10);

    // Format recent activity
    const formattedRecent = recentActivity.map((s) => ({
      studentId: s.id,
      name: s.name,
      email: s.email,
      lastAccessAt: s.lastAccessAt?.toISOString() || null,
      progress: s.progressPercent,
      status: s.status,
      courseName: s.enrollments[0]?.memberGroup || s.enrollments[0]?.contentName || "—",
    }));

    // Format at risk
    const formattedAtRisk = atRisk.map((s) => {
      const daysInactive = s.lastAccessAt
        ? Math.floor((now.getTime() - new Date(s.lastAccessAt).getTime()) / (1000 * 60 * 60 * 24))
        : 999;
      return {
        id: s.id,
        name: s.name,
        email: s.email,
        lastAccessAt: s.lastAccessAt?.toISOString() || null,
        healthScore: s.healthScore,
        daysInactive,
      };
    });

    return NextResponse.json({
      summary: {
        totalStudents,
        activeLastWeek,
        activeLastMonth,
        avgProgress: progressStats._avg.progressPercent || 0,
        completionRate: totalStudents > 0 ? (completedStudents / totalStudents) * 100 : 0,
        totalEnrollments: enrollmentsByGroup.reduce((a, b) => a + b._count.id, 0),
      },
      progressDistribution: [
        { label: "0–24%", count: p0, color: "danger" },
        { label: "25–49%", count: p25, color: "warning" },
        { label: "50–74%", count: p50, color: "primary" },
        { label: "75–99%", count: p75, color: "success" },
        { label: "100% (concluído)", count: p100, color: "success" },
      ],
      topCourses,
      recentActivity: formattedRecent,
      atRisk: formattedAtRisk,
    });
  } catch (error) {
    console.error("Curseduca engagement error:", error);
    return NextResponse.json({ error: "Failed to load engagement data" }, { status: 500 });
  }
}
