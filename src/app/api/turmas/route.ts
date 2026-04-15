import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/turmas
 * Returns all distinct memberGroup values from enrollments, with student counts.
 */
export async function GET() {
  try {
    // Raw query to get distinct groups with counts
    const rows: { member_group: string; total: bigint; active: bigint }[] =
      await prisma.$queryRaw`
        SELECT
          e."member_group",
          COUNT(DISTINCT e."student_id") as total,
          COUNT(DISTINCT CASE WHEN e."situation" = 'ACTIVE' THEN e."student_id" END) as active
        FROM enrollments e
        WHERE e."member_group" IS NOT NULL AND e."member_group" != ''
        GROUP BY e."member_group"
        ORDER BY active DESC, e."member_group" ASC
      `;

    const turmas = rows.map((r) => ({
      name: r.member_group,
      totalStudents: Number(r.total),
      activeStudents: Number(r.active),
    }));

    return NextResponse.json({ turmas });
  } catch (error) {
    console.error("Turmas error:", error);
    return NextResponse.json({ turmas: [] });
  }
}
