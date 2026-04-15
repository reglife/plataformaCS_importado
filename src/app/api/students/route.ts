import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { comunidadeEnrollmentFilter, TURMAS_COMUNIDADE } from "@/lib/turmas";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status");
    const csMemberId = searchParams.get("csMemberId");
    const turma = searchParams.get("turma");

    // Build turma sub-filter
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

    const [students, total] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      prisma.student.findMany({
        where: where as any,
        include: {
          csMember: { select: { name: true } },
          tags: { include: { tag: true } },
        },
        orderBy: { healthScore: "asc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      prisma.student.count({ where: where as any }),
    ]);

    return NextResponse.json({ students, total, page, limit });
  } catch (error) {
    console.error("Students error:", error);
    return NextResponse.json({ error: "Failed to load students" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const student = await prisma.student.create({
      data: {
        name: body.name,
        email: body.email,
        phone: body.phone,
        cursEducaId: body.cursEducaId,
        clintContactId: body.clintContactId,
        csMemberId: body.csMemberId,
        status: body.status || "ACTIVE",
        segment: body.segment || "ONBOARDING",
      },
    });
    return NextResponse.json(student, { status: 201 });
  } catch (error) {
    console.error("Create student error:", error);
    return NextResponse.json({ error: "Failed to create student" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...data } = body;
    const student = await prisma.student.update({
      where: { id },
      data,
    });
    return NextResponse.json(student);
  } catch (error) {
    console.error("Update student error:", error);
    return NextResponse.json({ error: "Failed to update student" }, { status: 500 });
  }
}
