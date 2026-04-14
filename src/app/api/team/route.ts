import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const members = await prisma.csMember.findMany({
      include: {
        _count: {
          select: { students: true, tasks: true },
        },
      },
      orderBy: { name: "asc" },
    });

    // Calculate avg health per member
    const enriched = await Promise.all(
      members.map(async (m) => {
        const avg = await prisma.student.aggregate({
          where: { csMemberId: m.id },
          _avg: { healthScore: true },
        });
        const completedThisMonth = await prisma.task.count({
          where: {
            csMemberId: m.id,
            status: "COMPLETED",
            completedAt: {
              gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            },
          },
        });
        return {
          ...m,
          avgHealthScore: Math.round(avg._avg.healthScore || 0),
          completedTasksThisMonth: completedThisMonth,
        };
      })
    );

    return NextResponse.json({ members: enriched });
  } catch (error) {
    console.error("Team error:", error);
    return NextResponse.json({ error: "Failed to load team" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const member = await prisma.csMember.create({
      data: {
        name: body.name,
        email: body.email,
        role: body.role || "CS",
        maxStudents: body.maxStudents || 1000,
      },
      include: {
        _count: { select: { students: true, tasks: true } },
      },
    });
    return NextResponse.json(member, { status: 201 });
  } catch (error) {
    console.error("Create member error:", error);
    return NextResponse.json({ error: "Failed to create member" }, { status: 500 });
  }
}
