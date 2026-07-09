import { NextRequest, NextResponse } from "next/server";
import { fetchStudentEvaluations } from "@/services/reglifesim";
import { computeTrainingAggregates } from "@/lib/training-eval";
import { upsertTrainingStat } from "@/lib/ranking-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_EMAILS_PER_REQUEST = 500; // limite por chamada do client
const EXTERNAL_BATCH = 100; // tamanho do lote enviado à API externa
const DELAY_MS = 150; // gentil com a API externa

interface Body {
  emails?: unknown;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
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

  for (let i = 0; i < emails.length; i += EXTERNAL_BATCH) {
    const batch = emails.slice(i, i + EXTERNAL_BATCH);
    try {
      const evaluations = await fetchStudentEvaluations(batch);
      const byEmail = new Map(
        evaluations.map((e) => [e.studentEmail.trim().toLowerCase(), e])
      );

      for (const email of batch) {
        const ev = byEmail.get(email);
        if (!ev) {
          // email não voltou na resposta -> registra erro pra não sumir da tela
          await upsertTrainingStat({
            student_email: email,
            snapshot_date,
            goal_repetitions: null,
            min_accuracy_percent: null,
            period_start: null,
            period_end: null,
            total_repetitions: null,
            avg_accuracy: null,
            spots_total: null,
            spots_ok: null,
            tournament_volume_target: null,
            tournaments_played: null,
            spot_results: null,
            raw: null,
            status: "error",
            error: "Sem retorno da API para este email",
          });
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
      // batch inteiro falhou (rede/HTTP) -> marca todos como erro
      const msg = e instanceof Error ? e.message : String(e);
      for (const email of batch) {
        await upsertTrainingStat({
          student_email: email,
          snapshot_date,
          goal_repetitions: null,
          min_accuracy_percent: null,
          period_start: null,
          period_end: null,
          total_repetitions: null,
          avg_accuracy: null,
          spots_total: null,
          spots_ok: null,
          tournament_volume_target: null,
          tournaments_played: null,
          spot_results: null,
          raw: null,
          status: "error",
          error: msg.slice(0, 300),
        });
        errors += 1;
      }
    }

    if (i + EXTERNAL_BATCH < emails.length) await sleep(DELAY_MS);
  }

  return NextResponse.json({ total: emails.length, ok, errors });
}
