import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { studentId, title, description, category, resultValue } = body;

    if (!studentId || !title) {
      return NextResponse.json(
        { error: "studentId and title are required" },
        { status: 400 }
      );
    }

    // Check if student already has a success case
    const existing = await prisma.successCase.findUnique({
      where: { studentId },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Este aluno ja possui um case de sucesso", existing },
        { status: 409 }
      );
    }

    const successCase = await prisma.successCase.create({
      data: {
        studentId,
        title,
        description: description || "Case registrado via WhatsApp",
        category: category || "OTHER",
        resultValue: resultValue || null,
        status: "DRAFT",
      } as any,
      include: {
        student: { select: { name: true, email: true } },
      },
    });

    return NextResponse.json(successCase, { status: 201 });
  } catch (error) {
    console.error("Create success case from WhatsApp error:", error);
    return NextResponse.json(
      { error: "Failed to create success case" },
      { status: 500 }
    );
  }
}
