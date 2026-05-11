import { NextRequest, NextResponse } from "next/server";
import { readCsv } from "@/lib/temp-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  const { type } = await params;
  const token = req.nextUrl.searchParams.get("token");

  if (!token) {
    return new NextResponse("Token nao informado", { status: 400 });
  }
  if (type !== "success" && type !== "error") {
    return new NextResponse("Tipo invalido", { status: 400 });
  }

  const csv = await readCsv(token, type);
  if (csv === null) {
    return new NextResponse("Arquivo nao encontrado", { status: 404 });
  }

  const downloadName = type === "success" ? "sucessos.csv" : "erros.csv";

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${downloadName}"`,
      "Cache-Control": "no-store",
    },
  });
}
