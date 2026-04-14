import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // Get students who have messages, grouped by student
    const students = await prisma.student.findMany({
      where: {
        messages: { some: {} },
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        messages: {
          orderBy: { sentAt: "desc" },
          take: 1,
          select: {
            content: true,
            sentAt: true,
          },
        },
      },
      orderBy: {
        messages: { _count: "desc" },
      },
    });

    const chats = students.map((s) => ({
      id: s.id,
      studentName: s.name,
      studentEmail: s.email,
      phone: s.phone || "",
      lastMessage: s.messages[0]?.content || "",
      lastMessageAt: s.messages[0]?.sentAt || "",
      unreadCount: 0,
    }));

    return NextResponse.json({ chats });
  } catch (error) {
    console.error("Chats error:", error);
    return NextResponse.json({ error: "Failed to load chats" }, { status: 500 });
  }
}
