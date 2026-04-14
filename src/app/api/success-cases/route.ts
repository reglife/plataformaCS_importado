import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");

    const where = {
      ...(status && status !== "ALL" && { status: status as never }),
    };

    const cases = await prisma.successCase.findMany({
      where,
      include: {
        student: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ cases });
  } catch (error) {
    console.error("Success cases error:", error);
    return NextResponse.json({ error: "Failed to load success cases" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Find student by email
    const student = await prisma.student.findUnique({
      where: { email: body.studentEmail },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const successCase = await prisma.successCase.create({
      data: {
        studentId: student.id,
        title: body.title,
        description: body.description,
        category: body.category || "OTHER",
        resultValue: body.resultValue,
        evidenceUrl: body.evidenceUrl,
        status: "DRAFT",
      },
      include: {
        student: { select: { name: true, email: true } },
      },
    });

    return NextResponse.json(successCase, { status: 201 });
  } catch (error) {
    console.error("Create success case error:", error);
    return NextResponse.json({ error: "Failed to create success case" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...data } = body;

    if (data.status === "APPROVED") {
      data.approvedAt = new Date();
    }

    const successCase = await prisma.successCase.update({
      where: { id },
      data,
      include: {
        student: { select: { name: true, email: true } },
      },
    });

    return NextResponse.json(successCase);
  } catch (error) {
    console.error("Update success case error:", error);
    return NextResponse.json({ error: "Failed to update success case" }, { status: 500 });
  }
}
