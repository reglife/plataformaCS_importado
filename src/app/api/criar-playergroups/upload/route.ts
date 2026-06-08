import { NextRequest, NextResponse } from "next/server";
import {
  processBatchPlayergroups,
  generateCsv,
  type BatchErrorRow,
  type BatchSuccessRow,
} from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";
import { hasCredentials } from "@/services/sharkscope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!hasCredentials()) {
    return NextResponse.json(
      { success: false, error: "Credenciais do SharkScope nao configuradas no .env" },
      { status: 500 }
    );
  }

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
    result = await processBatchPlayergroups(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar CSV";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }

  const successCsv = generateCsv<BatchSuccessRow>(result.sucessos, [
    "playergroup",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<BatchErrorRow>(result.erros, [
    "playergroup",
    "site",
    "nick",
    "erro",
  ]);

  const token = await saveTokenFiles(successCsv, errorCsv, null);

  return NextResponse.json({
    success: true,
    total_playergroups: result.total_playergroups,
    total_nicks_unicos: result.total_nicks_unicos,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    truncated: result.truncated,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
