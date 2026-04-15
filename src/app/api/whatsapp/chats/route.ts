import { NextResponse } from "next/server";
import { findChats, extractMessageText, validateEvolutionCredentials } from "@/services/evolution";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  try {
    const rawChats = await findChats();

    // Filter only personal chats (not groups, not status)
    const personalChats = rawChats.filter(
      (c) =>
        c.remoteJid &&
        !c.remoteJid.endsWith("@g.us") &&
        !c.remoteJid.endsWith("@broadcast") &&
        c.remoteJid !== "status@broadcast"
    );

    // Sort by last message timestamp (newest first)
    personalChats.sort((a, b) => {
      const tA = a.lastMessage?.messageTimestamp || 0;
      const tB = b.lastMessage?.messageTimestamp || 0;
      return tB - tA;
    });

    // Try to match with students by phone
    const phoneNumbers = personalChats.map((c) =>
      c.remoteJid.replace(/@.*$/, "")
    );

    const students = await prisma.student
      .findMany({
        where: {
          phone: { in: phoneNumbers },
        },
        select: { id: true, name: true, email: true, phone: true, status: true, healthScore: true },
      })
      .catch(() => []);

    const studentMap = new Map(students.map((s) => [s.phone, s]));

    const chats = personalChats.slice(0, 100).map((chat) => {
      const phone = chat.remoteJid.replace(/@.*$/, "");
      const student = studentMap.get(phone) || null;
      const lastMsgText = chat.lastMessage?.message
        ? extractMessageText(chat.lastMessage.message)
        : "";

      return {
        id: chat.id,
        remoteJid: chat.remoteJid,
        phone,
        name: chat.pushName || student?.name || phone,
        profilePicUrl: chat.profilePicUrl,
        lastMessage: lastMsgText,
        lastMessageFromMe: chat.lastMessage?.key?.fromMe || false,
        lastMessageAt: chat.lastMessage?.messageTimestamp
          ? new Date(chat.lastMessage.messageTimestamp * 1000).toISOString()
          : chat.updatedAt,
        unreadCount: chat.unreadCount || 0,
        student,
      };
    });

    return NextResponse.json({ chats });
  } catch (error) {
    console.error("WhatsApp chats error:", error);
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
