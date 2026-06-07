import { NextRequest, NextResponse } from "next/server";
import { consolidatePlayergroups } from "@/services/consolidate-playergroups";
import { generateCsv } from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";
import { hasCredentials } from "@/services/sharkscope";
import type {
  ConsolidateSuccessRow,
  ConsolidateErrorRow,
} from "@/services/consolidate-playergroups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TARGET = "RegLife-COM";
const MAX_SOURCES = 1000;

interface Body {
  playergroups?: unknown;
}

export async function POST(req: NextRequest) {
  if (!hasCredentials()) {
    return NextResponse.json(
      { success: false, error: "Credenciais do SharkScope nao configuradas no .env" },
      { status: 500 }
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json(
      { success: false, error: "Body invalido (JSON esperado)" },
      { status: 400 }
    );
  }

  const list = body.playergroups;
  if (!Array.isArray(list) || list.length === 0) {
    return NextResponse.json(
      { success: false, error: "Envie um array nao vazio em playergroups" },
      { status: 400 }
    );
  }
  if (list.length > MAX_SOURCES) {
    return NextResponse.json(
      {
        success: false,
        error: `Limite de ${MAX_SOURCES} playergroups por execucao. Recebi ${list.length}.`,
      },
      { status: 400 }
    );
  }
  const sourceNames = list
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter((s) => s.length > 0);
  if (sourceNames.length === 0) {
    return NextResponse.json(
      { success: false, error: "Nenhum playergroup valido na lista" },
      { status: 400 }
    );
  }

  const result = await consolidatePlayergroups(sourceNames, TARGET);

  const successCsv = generateCsv<ConsolidateSuccessRow>(result.sucessos, [
    "playergroup_origem",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<ConsolidateErrorRow>(result.erros, [
    "playergroup_origem",
    "site",
    "nick",
    "erro",
  ]);

  const token = await saveTokenFiles(successCsv, errorCsv, null);

  return NextResponse.json({
    success: true,
    target: TARGET,
    total_playergroups: result.total_playergroups,
    total_playergroups_ok: result.total_playergroups_ok,
    total_nicks_unicos: result.total_nicks_unicos,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    total_source_errors: result.source_errors.length,
    source_errors: result.source_errors,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
