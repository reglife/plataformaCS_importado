import { NextRequest, NextResponse } from "next/server";
import { findMessages, extractMessageText, validateEvolutionCredentials } from "@/services/evolution";

export async function GET(req: NextRequest) {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  const { searchParams } = new URL(req.url);
  const remoteJid = searchParams.get("remoteJid");
  const page = parseInt(searchParams.get("page") || "1");

  if (!remoteJid) {
    return NextResponse.json({ error: "remoteJid required" }, { status: 400 });
  }

  try {
    const data = await findMessages(remoteJid, page, 50);
    const records = data.messages?.records || [];

    const messages = records.map((m) => ({
      id: m.id,
      keyId: m.key.id,
      fromMe: m.key.fromMe,
      remoteJid: m.key.remoteJid,
      pushName: m.pushName,
      type: m.messageType,
      text: extractMessageText(m.message),
      timestamp: m.messageTimestamp,
      date: new Date(m.messageTimestamp * 1000).toISOString(),
      source: m.source,
      status: m.MessageUpdate?.[0]?.status || null,
    }));

    // Reverse so oldest is first (chat order)
    messages.reverse();

    return NextResponse.json({
      messages,
      total: data.messages?.total || 0,
      pages: data.messages?.pages || 1,
      currentPage: page,
    });
  } catch (error) {
    console.error("WhatsApp messages error:", error);
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
