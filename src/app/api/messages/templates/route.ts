import { NextResponse } from "next/server";
import { getMessageTemplates } from "@/services/whatsapp";

export async function GET() {
  try {
    const data = await getMessageTemplates({ limit: 50 });
    return NextResponse.json({
      templates: (data.data || []).map((t: { id: string; name: string; body?: string }) => ({
        id: t.id,
        name: t.name,
        content: t.body || "",
      })),
    });
  } catch (error) {
    console.error("Templates error:", error);
    // Return empty if API not configured
    return NextResponse.json({ templates: [] });
  }
}
