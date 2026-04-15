import { NextResponse } from "next/server";
import {
  findChats,
  findContacts,
  extractMessageText,
  validateEvolutionCredentials,
} from "@/services/evolution";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  try {
    // Fetch chats + contacts in parallel
    const [rawChats, contacts] = await Promise.all([
      findChats(),
      findContacts().catch(() => []),
    ]);

    // Build contact lookup: remoteJid → { pushName, profilePicUrl }
    const contactMap = new Map<string, { pushName: string; profilePicUrl: string | null }>();
    if (Array.isArray(contacts)) {
      for (const c of contacts) {
        if (c.remoteJid && c.pushName) {
          contactMap.set(c.remoteJid, {
            pushName: c.pushName,
            profilePicUrl: c.profilePicUrl || null,
          });
        }
      }
    }

    // Filter personal chats only
    const personalChats = rawChats.filter(
      (c: Record<string, unknown>) =>
        c.remoteJid &&
        !(c.remoteJid as string).endsWith("@g.us") &&
        !(c.remoteJid as string).endsWith("@broadcast") &&
        c.remoteJid !== "status@broadcast"
    );

    // Sort by last message timestamp (newest first)
    personalChats.sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
      const msgA = a.lastMessage as Record<string, unknown> | null;
      const msgB = b.lastMessage as Record<string, unknown> | null;
      const tA = (msgA?.messageTimestamp as number) || 0;
      const tB = (msgB?.messageTimestamp as number) || 0;
      return tB - tA;
    });

    // Resolve real phone numbers and names
    // Some chats use @lid (WhatsApp LID) instead of @s.whatsapp.net
    // We look at lastMessage.key.remoteJidAlt to find the real JID
    const resolvedChats = personalChats.slice(0, 150).map((chat: Record<string, unknown>) => {
      const remoteJid = chat.remoteJid as string;
      const isLid = remoteJid.endsWith("@lid");

      // Try to resolve real phone from remoteJidAlt in last message
      const lastMsg = chat.lastMessage as Record<string, unknown> | null;
      const lastMsgKey = lastMsg?.key as Record<string, unknown> | null;
      const remoteJidAlt = (lastMsgKey?.remoteJidAlt as string) || "";
      const realJid = isLid && remoteJidAlt.endsWith("@s.whatsapp.net")
        ? remoteJidAlt
        : remoteJid;

      const phone = realJid.replace(/@.*$/, "");
      const lidNumber = remoteJid.replace(/@.*$/, "");

      // Resolve name: pushName from chat → contact lookup → student name → phone
      let name = chat.pushName as string | null;
      if (!name) {
        // Try contact lookup by real JID
        const contactInfo = contactMap.get(realJid) || contactMap.get(remoteJid);
        if (contactInfo?.pushName) name = contactInfo.pushName;
      }
      if (!name) {
        // Try pushName from last message
        name = lastMsg?.pushName as string | null;
      }

      // Resolve profile pic: chat → contact
      let profilePicUrl = chat.profilePicUrl as string | null;
      if (!profilePicUrl) {
        const contactInfo = contactMap.get(realJid) || contactMap.get(remoteJid);
        if (contactInfo?.profilePicUrl) profilePicUrl = contactInfo.profilePicUrl;
      }

      // Extract last message text
      const lastMsgObj = lastMsg?.message as Record<string, unknown> | null;
      const lastMsgText = lastMsgObj ? extractMessageText(lastMsgObj) : "";

      return {
        id: chat.id as string,
        remoteJid,
        realJid,
        phone,
        lidNumber: isLid ? lidNumber : null,
        name: name || phone,
        profilePicUrl,
        lastMessage: lastMsgText,
        lastMessageFromMe: lastMsgKey?.fromMe || false,
        lastMessageAt: lastMsg?.messageTimestamp
          ? new Date((lastMsg.messageTimestamp as number) * 1000).toISOString()
          : (chat.updatedAt as string),
        unreadCount: (chat.unreadCount as number) || 0,
        student: null as Record<string, unknown> | null,
      };
    });

    // Match with students by phone
    const allPhones = resolvedChats.map((c) => c.phone).filter((p) => p.length >= 10);
    const students = await prisma.student
      .findMany({
        where: { phone: { in: allPhones } },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          healthScore: true,
          successCase: { select: { id: true, status: true } },
        },
      })
      .catch(() => []);

    const studentMap = new Map(students.map((s) => [s.phone, s]));

    // Enrich chats with student data + fallback name
    for (const chat of resolvedChats) {
      const student = studentMap.get(chat.phone);
      if (student) {
        chat.student = student;
        if (chat.name === chat.phone && student.name) {
          chat.name = student.name;
        }
      }
    }

    return NextResponse.json({ chats: resolvedChats });
  } catch (error) {
    console.error("WhatsApp chats error:", error);
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
