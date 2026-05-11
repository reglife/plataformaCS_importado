import { NextRequest, NextResponse } from "next/server";
import {
  processPlayergroups,
  generateCsv,
  type ErrorRow,
  type SuccessRow,
} from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: "Falha ao ler o formulario" },
      { status: 400 }
    );
  }

  const file = form.get("file");
  const suffixRaw = form.get("suffix");
  const suffix =
    typeof suffixRaw === "string" && suffixRaw.trim() ? suffixRaw.trim() : "-COM";

  if (!file || typeof file === "string") {
    return NextResponse.json(
      { success: false, error: "Nenhum arquivo enviado" },
      { status: 400 }
    );
  }

  const filename = (file as File).name || "";
  if (!filename.toLowerCase().endsWith(".csv")) {
    return NextResponse.json(
      { success: false, error: "Tipo de arquivo invalido. Use apenas .csv" },
      { status: 400 }
    );
  }

  const text = await (file as File).text();

  let result;
  try {
    result = await processPlayergroups(text, suffix);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar CSV";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }

  const successCsv = generateCsv<SuccessRow>(result.sucessos, [
    "grupo",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<ErrorRow>(result.erros, [
    "grupo",
    "site",
    "nick",
    "nome_jogador",
    "erro",
  ]);

  const token = await saveTokenFiles(successCsv, errorCsv, result.playergroups);

  return NextResponse.json({
    success: true,
    token,
    playergroups: result.playergroups,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    truncated: result.truncated,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
