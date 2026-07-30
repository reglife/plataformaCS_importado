import { NextRequest, NextResponse } from "next/server";
import { fetchCareerStats } from "@/services/sharkscope-career";
import { getInscriptionDates, upsertCareerStat } from "@/lib/ranking-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_BATCH = 25;
const DELAY_MS = 150; // gentil com o rate-limit do SharkScope
const WINDOW_DAYS = 30;

type WindowMode = "since_inscription" | "last_30d";

interface Body {
  nicknames?: unknown;
  window?: unknown; // "since_inscription" (default) | "last_30d"
}

export interface RefreshResult {
  nickname: string;
  status: "ok" | "error";
  profit?: number;
  tournaments?: number;
  error?: string;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Data de hoje (UTC) como YYYY-MM-DD. */
function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json(
      { error: "Body invalido (JSON esperado)" },
      { status: 400 }
    );
  }

  const list = body.nicknames;
  if (!Array.isArray(list) || list.length === 0) {
    return NextResponse.json(
      { error: "Envie um array nao vazio em nicknames" },
      { status: 400 }
    );
  }
  const nicknames = Array.from(
    new Set(
      list
        .map((x) => (typeof x === "string" ? x.trim() : ""))
        .filter((s) => s.length > 0)
    )
  );
  if (nicknames.length === 0) {
    return NextResponse.json(
      { error: "Nenhum nickname valido na lista" },
      { status: 400 }
    );
  }
  if (nicknames.length > MAX_BATCH) {
    return NextResponse.json(
      {
        error: `Limite de ${MAX_BATCH} nicknames por request. Recebi ${nicknames.length}.`,
      },
      { status: 400 }
    );
  }

  const windowMode: WindowMode =
    body.window === "last_30d" ? "last_30d" : "since_inscription";
  const last30 = windowMode === "last_30d";

  const to = todayISO();
  const toDate = new Date(`${to}T00:00:00Z`);
  // Janela "últimos 30 dias": range fixo (hoje - 30d) para todos, sem persistir.
  const from30Iso = last30
    ? new Date(toDate.getTime() - WINDOW_DAYS * 86400 * 1000)
        .toISOString()
        .slice(0, 10)
    : null;
  // Janela "desde inscrição": range por jogador vindo de playergroup_inscriptions.
  const inscriptions = last30
    ? null
    : await getInscriptionDates(nicknames);
  const results: RefreshResult[] = [];

  for (let i = 0; i < nicknames.length; i++) {
    const nick = nicknames[i];

    // Resolve o range desta linha conforme a janela escolhida.
    let fromIso: string;
    if (last30) {
      fromIso = from30Iso as string;
    } else {
      const inscIso = inscriptions!.get(nick);
      if (!inscIso) {
        // sem inscricao cadastrada -> nao da pra montar o range
        await upsertCareerStat({
          nickname: nick,
          profit: null,
          tournaments: null,
          range_from: to,
          range_to: to,
          raw_stats: null,
          status: "error",
          error: "Sem data de inscricao em playergroup_inscriptions",
        });
        results.push({
          nickname: nick,
          status: "error",
          error: "Sem data de inscricao",
        });
        if (i < nicknames.length - 1) await sleep(DELAY_MS);
        continue;
      }
      fromIso = inscIso.slice(0, 10);
    }

    const fromDate = new Date(`${fromIso}T00:00:00Z`);
    const res = await fetchCareerStats(nick, fromDate, toDate);

    if (res.ok) {
      // Modo 30 dias é só ao vivo: não grava em career_stats para não
      // sobrescrever os dados "desde inscrição".
      if (!last30) {
        await upsertCareerStat({
          nickname: nick,
          profit: res.profit,
          tournaments: res.tournaments,
          range_from: fromIso,
          range_to: to,
          raw_stats: res.raw,
          status: "ok",
          error: null,
        });
      }
      results.push({
        nickname: nick,
        status: "ok",
        profit: res.profit,
        tournaments: res.tournaments,
      });
    } else {
      if (!last30) {
        await upsertCareerStat({
          nickname: nick,
          profit: null,
          tournaments: null,
          range_from: fromIso,
          range_to: to,
          raw_stats: null,
          status: "error",
          error: res.error,
        });
      }
      results.push({ nickname: nick, status: "error", error: res.error });
    }

    if (i < nicknames.length - 1) await sleep(DELAY_MS);
  }

  const ok = results.filter((r) => r.status === "ok").length;
  return NextResponse.json({
    total: results.length,
    ok,
    errors: results.length - ok,
    window: windowMode,
    range_from: last30 ? from30Iso : null,
    range_to: to,
    results,
  });
}
