import { NextRequest, NextResponse } from "next/server";
import { upsertAluno } from "@/lib/aluno-db";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const cursEducaId: string | undefined = body.cursEducaId;
    const patch: Record<string, string | null> = body.patch ?? {};
    if (!cursEducaId) {
      return NextResponse.json({ error: "cursEducaId obrigatório" }, { status: 400 });
    }
    const res = await upsertAluno(cursEducaId, patch);
    return NextResponse.json({ ok: true, id: res.id });
  } catch (error) {
    console.error("Upsert aluno error:", error);
    return NextResponse.json({ error: "Falha ao salvar ficha" }, { status: 500 });
  }
}
