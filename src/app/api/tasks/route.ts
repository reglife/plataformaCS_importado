import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const csMemberId = searchParams.get("csMemberId");

    const where = {
      ...(status && status !== "ALL" && { status: status as never }),
      ...(csMemberId && { csMemberId }),
    };

    const tasks = await prisma.task.findMany({
      where,
      include: {
        csMember: { select: { name: true } },
        student: { select: { name: true } },
      },
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }],
    });

    return NextResponse.json({ tasks });
  } catch (error) {
    console.error("Tasks error:", error);
    return NextResponse.json({ error: "Failed to load tasks" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const task = await prisma.task.create({
      data: {
        title: body.title,
        description: body.description,
        type: body.type || "GENERAL",
        priority: body.priority || "MEDIUM",
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        csMemberId: body.csMemberId,
        studentId: body.studentId,
      },
      include: {
        csMember: { select: { name: true } },
        student: { select: { name: true } },
      },
    });
    return NextResponse.json(task, { status: 201 });
  } catch (error) {
    console.error("Create task error:", error);
    return NextResponse.json({ error: "Failed to create task" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...data } = body;

    if (data.status === "COMPLETED") {
      data.completedAt = new Date();
    }

    const task = await prisma.task.update({
      where: { id },
      data,
      include: {
        csMember: { select: { name: true } },
        student: { select: { name: true } },
      },
    });
    return NextResponse.json(task);
  } catch (error) {
    console.error("Update task error:", error);
    return NextResponse.json({ error: "Failed to update task" }, { status: 500 });
  }
}
