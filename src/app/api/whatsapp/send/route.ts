import { NextRequest, NextResponse } from "next/server";
import { sendText, validateEvolutionCredentials } from "@/services/evolution";

export async function POST(req: NextRequest) {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  try {
    const body = await req.json();
    const { number, text, remoteJid } = body;

    if (!text) {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }

    if (!number && !remoteJid) {
      return NextResponse.json({ error: "number or remoteJid required" }, { status: 400 });
    }

    // For @lid contacts, use the real phone number resolved by the chats endpoint
    // The frontend sends both `number` (real phone) and `remoteJid` (original JID)
    // We prefer `number` as it's the resolved real phone
    const destination = number || remoteJid.replace(/@.*$/, "");

    const result = await sendText(destination, text);

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error("WhatsApp send error:", error);
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
