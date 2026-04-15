import { NextRequest, NextResponse } from "next/server";
import { sendText, validateEvolutionCredentials } from "@/services/evolution";

export async function POST(req: NextRequest) {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  try {
    const body = await req.json();
    const { number, text } = body;

    if (!number || !text) {
      return NextResponse.json({ error: "number and text required" }, { status: 400 });
    }

    const result = await sendText(number, text);

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error("WhatsApp send error:", error);
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
