import { NextRequest, NextResponse } from "next/server";
import {
  fetchStudentEvaluations,
  type StudentEvaluation,
} from "@/services/reglifesim";
import { computeTrainingAggregates } from "@/lib/training-eval";
import { upsertTrainingStat } from "@/lib/ranking-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// A API do RegLifeSim tem throughput baixo (DynamoDB provisionado): lotes
// grandes ou rajadas rápidas retornam HTTP 500. Por isso lotes pequenos,
// pacing lento e retry com backoff (a falha é transitória).
// Ver docs/superpowers/specs/2026-07-09-controle-treinos-design.md.
const MAX_EMAILS_PER_REQUEST = 200; // limite por chamada do client
const EXTERNAL_BATCH = 20; // tamanho do lote enviado à API externa
const DELAY_MS = 2000; // pausa entre lotes, gentil com o throughput deles
const RETRY_TRIES = 4; // tentativas por lote antes de desistir
const RETRY_BASE_MS = 1500; // espera inicial do backoff (dobra a cada tentativa)
const RETRY_MAX_MS = 8000; // teto da espera do backoff

interface Body {
  emails?: unknown;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Busca um lote com retry + backoff exponencial. O 500 de throughput da API é
 * transitório (o balde do DynamoDB reabastece), então esperar e repetir resolve
 * a maioria das falhas de lote pequeno / aluno único. Relança se esgotar as tentativas.
 */
async function fetchBatchWithRetry(
  batch: string[]
): Promise<StudentEvaluation[]> {
  let wait = RETRY_BASE_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchStudentEvaluations(batch);
    } catch (e) {
      if (attempt >= RETRY_TRIES) throw e;
      await sleep(wait);
      wait = Math.min(wait * 2, RETRY_MAX_MS);
    }
  }
}

/**
 * Data "de hoje" no fuso do Brasil (America/Sao_Paulo), como YYYY-MM-DD.
 * snapshot_date é a chave do histórico, então usamos o dia local do CSM
 * (não UTC), pra um refresh à noite não gravar como "amanhã".
 */
function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Body invalido (JSON esperado)" }, { status: 400 });
  }

  const list = body.emails;
  if (!Array.isArray(list) || list.length === 0) {
    return NextResponse.json({ error: "Envie um array nao vazio em emails" }, { status: 400 });
  }
  const emails = Array.from(
    new Set(
      list
        .map((x) => (typeof x === "string" ? x.trim().toLowerCase() : ""))
        .filter((s) => s.length > 0)
    )
  );
  if (emails.length === 0) {
    return NextResponse.json({ error: "Nenhum email valido na lista" }, { status: 400 });
  }
  if (emails.length > MAX_EMAILS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Limite de ${MAX_EMAILS_PER_REQUEST} emails por request. Recebi ${emails.length}.` },
      { status: 400 }
    );
  }

  const snapshot_date = todayISO();
  let ok = 0;
  let errors = 0;
  let lastError: string | null = null;

  for (let i = 0; i < emails.length; i += EXTERNAL_BATCH) {
    const batch = emails.slice(i, i + EXTERNAL_BATCH);
    try {
      const evaluations = await fetchBatchWithRetry(batch);
      const byEmail = new Map(
        evaluations.map((e) => [e.studentEmail.trim().toLowerCase(), e])
      );

      for (const email of batch) {
        const ev = byEmail.get(email);
        if (!ev) {
          // Email não voltou na resposta: NÃO gravamos nada — o snapshot
          // anterior (se houver) fica intacto e a linha não vira "erro".
          errors += 1;
          continue;
        }
        const agg = computeTrainingAggregates(ev);
        await upsertTrainingStat({
          student_email: email,
          snapshot_date,
          goal_repetitions: ev.trainingGoalRepetitions ?? null,
          min_accuracy_percent: ev.trainingMinimumAccuracyPercent ?? null,
          period_start: ev.trainingEvaluationPeriod?.startDate ?? null,
          period_end: ev.trainingEvaluationPeriod?.endDate ?? null,
          total_repetitions: agg.total_repetitions,
          avg_accuracy: agg.avg_accuracy,
          spots_total: agg.spots_total,
          spots_ok: agg.spots_ok,
          tournament_volume_target: ev.tournamentVolumeTarget ?? null,
          tournaments_played: ev.sharkscope?.tournamentsPlayed ?? null,
          spot_results: ev.spotTrainingResults ?? [],
          raw: ev,
          status: "ok",
          error: null,
        });
        ok += 1;
      }
    } catch (e) {
      // Lote inteiro falhou (tipicamente HTTP 500 de throughput da API).
      // NÃO sobrescrevemos com "erro": deixamos o dado anterior intacto e só
      // contamos a falha. O CSM roda "Atualizar" de novo pra pegar o que faltou.
      errors += batch.length;
      lastError = e instanceof Error ? e.message : String(e);
    }

    if (i + EXTERNAL_BATCH < emails.length) await sleep(DELAY_MS);
  }

  return NextResponse.json({ total: emails.length, ok, errors, lastError });
}
