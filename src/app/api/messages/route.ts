import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendTextMessage } from "@/services/whatsapp";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get("chatId");
    const studentId = searchParams.get("studentId");

    const where = {
      ...(chatId && { clintChatId: chatId }),
      ...(studentId && { studentId }),
    };

    const messages = await prisma.message.findMany({
      where,
      include: {
        csMember: { select: { name: true } },
      },
      orderBy: { sentAt: "asc" },
    });

    return NextResponse.json({
      messages: messages.map((m) => ({
        id: m.id,
        content: m.content,
        type: m.type,
        direction: m.direction,
        sentAt: m.sentAt,
        csMemberName: m.csMember?.name,
      })),
    });
  } catch (error) {
    console.error("Messages error:", error);
    return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Get student's Clint contact ID
    const student = await prisma.student.findUnique({
      where: { id: body.studentId },
      select: { clintContactId: true, name: true },
    });

    if (!student?.clintContactId) {
      return NextResponse.json(
        { error: "Student has no Clint contact linked" },
        { status: 400 }
      );
    }

    // Send via Clint WhatsApp API
    const clintResponse = await sendTextMessage({
      contactId: student.clintContactId,
      message: body.message,
      chatId: body.chatId,
    });

    // Save to local DB
    const message = await prisma.message.create({
      data: {
        studentId: body.studentId,
        csMemberId: body.csMemberId,
        content: body.message,
        type: body.type || "TEXT",
        direction: "OUTBOUND",
        clintChatId: clintResponse.chat_id,
        clintMessageId: clintResponse.id,
      },
    });

    // Record touchpoint
    await prisma.touchpoint.create({
      data: {
        studentId: body.studentId,
        channel: "WHATSAPP",
        direction: "OUTBOUND",
        summary: body.message.substring(0, 200),
      },
    });

    return NextResponse.json({
      id: message.id,
      content: message.content,
      type: message.type,
      direction: message.direction,
      sentAt: message.sentAt,
    });
  } catch (error) {
    console.error("Send message error:", error);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}
