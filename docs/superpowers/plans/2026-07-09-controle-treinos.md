# Controle de Treinos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova página `/controle-treinos` que consulta a avaliação de treinos dos alunos ativos na API do RegLifeSim, salva snapshots datados no banco de Ranking e mostra uma tabela com resumo, spots OK/total e detalhe expansível.

**Architecture:** Espelha o padrão do `/gestao-profit`: server component lê alunos ativos (Prisma) + última snapshot (Ranking DB) e passa pro client; um botão "Atualizar" chama uma API route que busca ao vivo na API externa em lotes e faz upsert numa tabela nova `training_stats`. Histórico via chave `(student_email, snapshot_date)`.

**Tech Stack:** Next.js App Router (server + client components), `pg` (Ranking DB via `withRankingClient`), Prisma (`Student`), Tailwind v4, lucide-react. Sem test runner no repo — verificação por scripts `scripts/verify-*.ts` (rodados com `npx tsx`), `npx tsc --noEmit`, `npm run lint`, `npm run build` e preview.

**Convenções do repo confirmadas:**
- Ranking DB: `import { withRankingClient } from "@/lib/ranking-db"` (pool `pg`).
- Prisma: `import { prisma } from "@/lib/prisma"`.
- Services leem env com getter lazy (`process.env.X`), nunca hardcoded.
- Scripts standalone começam com `import { config } from "dotenv"; config();` e rodam via `npx tsx scripts/<x>.ts`.
- DDL idempotente em `scripts/ddl-*.ts`.
- Página em `src/app/(dashboard)/<rota>/page.tsx` com `export const dynamic = "force-dynamic"; export const runtime = "nodejs";`.

---

## File Structure

**Novos:**
- `scripts/ddl-training-stats.ts` — cria a tabela `training_stats` (idempotente).
- `src/services/reglifesim.ts` — client HTTP da API externa `student-evaluation`.
- `src/lib/training-eval.ts` — função pura que deriva agregados de uma avaliação.
- `src/app/api/training-stats/refresh/route.ts` — POST que busca ao vivo + upsert.
- `src/app/(dashboard)/controle-treinos/page.tsx` — server component.
- `src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx` — client component.
- `scripts/verify-reglifesim.ts` — probe do service (chamada real).
- `scripts/verify-training-eval.ts` — probe da função pura (asserts).
- `scripts/verify-training-stats-db.ts` — probe das funções de DB.

**Modificados:**
- `.env` — `REGLIFESIM_API_TOKEN` (+ opcional `REGLIFESIM_API_URL`).
- `src/lib/ranking-db.ts` — tipos + `getLatestTrainingStats` + `upsertTrainingStat`.
- `src/components/layout/sidebar.tsx` — item "Controle de Treinos".

---

## Task 1: Env + tabela `training_stats`

**Files:**
- Modify: `.env`
- Create: `scripts/ddl-training-stats.ts`

- [ ] **Step 1: Adicionar o token no `.env`**

Adicione ao final de `.env` (o repo já versiona credenciais neste arquivo):

```env
# RegLifeSim (avaliação de treinos)
REGLIFESIM_API_URL="https://api.reglifesim.com"
REGLIFESIM_API_TOKEN="1e213b2e0c802a394c71e1c71b2921edf0447a3c3ffbdd7af98ca88f2ae044c0656886e9ced869c56b16ff6be07417f38c1f5180dc53607046f41c84ea43f37d"
```

- [ ] **Step 2: Escrever o DDL script**

Create `scripts/ddl-training-stats.ts`:

```ts
/**
 * DDL idempotente da tabela training_stats (banco Supabase do Ranking).
 * Guarda snapshots datados da avaliação de treinos (RegLifeSim), 1 linha por
 * (student_email, snapshot_date) para permitir histórico/evolução. Rode uma vez:
 *   npx tsx scripts/ddl-training-stats.ts
 */
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

const DDL = `
CREATE TABLE IF NOT EXISTS training_stats (
  student_email             text        NOT NULL,
  snapshot_date             date        NOT NULL,
  goal_repetitions          integer,
  min_accuracy_percent      integer,
  period_start              date,
  period_end                date,
  total_repetitions         bigint,
  avg_accuracy              numeric,
  spots_total               integer,
  spots_ok                  integer,
  tournament_volume_target  integer,
  tournaments_played        integer,
  spot_results              jsonb,
  raw                       jsonb,
  fetched_at                timestamptz,
  fetch_status              text,
  fetch_error               text,
  PRIMARY KEY (student_email, snapshot_date)
);
CREATE INDEX IF NOT EXISTS ix_training_stats_fetched_at ON training_stats(fetched_at);
CREATE INDEX IF NOT EXISTS ix_training_stats_email ON training_stats(student_email);
`;

withRankingClient(async (c) => {
  await c.query(DDL);
  const r = await c.query<{ n: string }>(
    "SELECT COUNT(*)::text AS n FROM training_stats"
  );
  console.log("training_stats OK. linhas atuais:", r.rows[0].n);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERRO DDL:", e?.message ?? e);
    process.exit(1);
  });
```

- [ ] **Step 3: Rodar o DDL**

Run: `npx tsx scripts/ddl-training-stats.ts`
Expected: `training_stats OK. linhas atuais: 0`

- [ ] **Step 4: Commit**

```bash
git add .env scripts/ddl-training-stats.ts
git commit -m "feat(controle-treinos): tabela training_stats + token RegLifeSim no env"
```

---

## Task 2: Service da API externa (`reglifesim.ts`)

**Files:**
- Create: `src/services/reglifesim.ts`
- Create: `scripts/verify-reglifesim.ts`

- [ ] **Step 1: Escrever o service**

Create `src/services/reglifesim.ts`:

```ts
const REQUEST_TIMEOUT_MS = 30_000;

export interface SpotTrainingResult {
  spotName: string;
  repetitions: number;
  accuracyPercent: number;
}

export interface StudentEvaluation {
  studentEmail: string;
  trainingGoalRepetitions: number;
  trainingMinimumAccuracyPercent: number;
  trainingEvaluationPeriod: { startDate: string; endDate: string };
  spotTrainingResults: SpotTrainingResult[];
  tournamentVolumeTarget: number;
  sharkscope: {
    evaluationPeriod: { startDate: string; endDate: string };
    tournamentsPlayed: number;
  };
}

function getConfig() {
  const baseUrl = process.env.REGLIFESIM_API_URL || "https://api.reglifesim.com";
  const token = process.env.REGLIFESIM_API_TOKEN || "";
  if (!token) {
    throw new Error("REGLIFESIM_API_TOKEN nao configurada. Defina no .env");
  }
  return { baseUrl, token };
}

/**
 * Consulta a avaliação de treinos de um lote de emails.
 * Lança em timeout, erro de rede ou status HTTP != 2xx.
 * A API responde 200 com um array (um objeto por email enviado).
 */
export async function fetchStudentEvaluations(
  emails: string[]
): Promise<StudentEvaluation[]> {
  const { baseUrl, token } = getConfig();
  if (emails.length === 0) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/report/student-evaluation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": token,
      },
      body: JSON.stringify({ emails }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`RegLifeSim HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json)) {
      throw new Error("Resposta inesperada (esperava array)");
    }
    return json as StudentEvaluation[];
  } finally {
    clearTimeout(timer);
  }
}
```

- [ ] **Step 2: Escrever o probe**

Create `scripts/verify-reglifesim.ts`:

```ts
/**
 * Probe do service RegLifeSim. Chama a API real com um email de teste.
 *   npx tsx scripts/verify-reglifesim.ts
 */
import { config } from "dotenv";
config();
import { fetchStudentEvaluations } from "../src/services/reglifesim";

(async () => {
  const rows = await fetchStudentEvaluations(["deivid1504@unochapeco.edu.br"]);
  const r = rows[0];
  if (!r) throw new Error("Sem retorno");
  console.log("email:", r.studentEmail);
  console.log("goalReps:", r.trainingGoalRepetitions, "minAcc:", r.trainingMinimumAccuracyPercent);
  console.log("spots:", r.spotTrainingResults.length);
  console.log("primeiro spot:", JSON.stringify(r.spotTrainingResults[0]));
  console.log("tournamentsPlayed:", r.sharkscope.tournamentsPlayed);
  if (typeof r.studentEmail !== "string") throw new Error("shape invalido");
  console.log("OK");
})().then(() => process.exit(0)).catch((e) => {
  console.error("FALHOU:", e?.message ?? e);
  process.exit(1);
});
```

- [ ] **Step 3: Rodar o probe**

Run: `npx tsx scripts/verify-reglifesim.ts`
Expected: imprime `spots: 10` (ou >0), `primeiro spot: {"spotName":...}` e termina com `OK`.

- [ ] **Step 4: Commit**

```bash
git add src/services/reglifesim.ts scripts/verify-reglifesim.ts
git commit -m "feat(controle-treinos): service reglifesim (student-evaluation) + probe"
```

---

## Task 3: Função pura de agregados (`training-eval.ts`)

**Files:**
- Create: `src/lib/training-eval.ts`
- Create: `scripts/verify-training-eval.ts`

- [ ] **Step 1: Escrever a função**

Create `src/lib/training-eval.ts`:

```ts
import type { StudentEvaluation, SpotTrainingResult } from "@/services/reglifesim";

export interface TrainingAggregates {
  total_repetitions: number;
  avg_accuracy: number; // média ponderada por repetições, 0 se sem reps
  spots_total: number;
  spots_ok: number; // reps >= goal E accuracy >= min
}

/** Um spot é "OK" se bate volume E acurácia mínima. */
export function isSpotOk(
  spot: SpotTrainingResult,
  goalRepetitions: number,
  minAccuracyPercent: number
): boolean {
  return (
    spot.repetitions >= goalRepetitions &&
    spot.accuracyPercent >= minAccuracyPercent
  );
}

export function computeTrainingAggregates(
  ev: StudentEvaluation
): TrainingAggregates {
  const spots = ev.spotTrainingResults ?? [];
  const goal = ev.trainingGoalRepetitions ?? 0;
  const minAcc = ev.trainingMinimumAccuracyPercent ?? 0;

  let totalReps = 0;
  let accWeighted = 0;
  let spotsOk = 0;
  for (const s of spots) {
    totalReps += s.repetitions;
    accWeighted += s.accuracyPercent * s.repetitions;
    if (isSpotOk(s, goal, minAcc)) spotsOk += 1;
  }
  const avgAccuracy = totalReps > 0 ? accWeighted / totalReps : 0;

  return {
    total_repetitions: totalReps,
    avg_accuracy: Math.round(avgAccuracy * 100) / 100,
    spots_total: spots.length,
    spots_ok: spotsOk,
  };
}
```

- [ ] **Step 2: Escrever o probe com asserts**

Create `scripts/verify-training-eval.ts`:

```ts
/**
 * Probe da função pura de agregados. npx tsx scripts/verify-training-eval.ts
 */
import { computeTrainingAggregates } from "../src/lib/training-eval";
import type { StudentEvaluation } from "../src/services/reglifesim";

const ev: StudentEvaluation = {
  studentEmail: "x@y.com",
  trainingGoalRepetitions: 500,
  trainingMinimumAccuracyPercent: 80,
  trainingEvaluationPeriod: { startDate: "2026-05-01", endDate: "2026-07-09" },
  spotTrainingResults: [
    { spotName: "vs RFI", repetitions: 23010, accuracyPercent: 91 }, // OK
    { spotName: "RFI", repetitions: 9242, accuracyPercent: 94 }, // OK
    { spotName: "Squeeze", repetitions: 274, accuracyPercent: 88 }, // reps < 500 -> não OK
    { spotName: "Flop Cbet", repetitions: 364, accuracyPercent: 79 }, // reps < 500 e acc < 80 -> não OK
  ],
  tournamentVolumeTarget: 0,
  sharkscope: { evaluationPeriod: { startDate: "a", endDate: "b" }, tournamentsPlayed: 0 },
};

const agg = computeTrainingAggregates(ev);
console.log(agg);

function assert(cond: boolean, msg: string) {
  if (!cond) { console.error("ASSERT FALHOU:", msg); process.exit(1); }
}
assert(agg.total_repetitions === 23010 + 9242 + 274 + 364, "total_repetitions");
assert(agg.spots_total === 4, "spots_total");
assert(agg.spots_ok === 2, "spots_ok (só os 2 primeiros batem 500 reps e 80% acc)");
assert(agg.avg_accuracy > 0 && agg.avg_accuracy <= 100, "avg_accuracy no range");

// caso vazio
const empty = computeTrainingAggregates({ ...ev, spotTrainingResults: [] });
assert(empty.total_repetitions === 0 && empty.avg_accuracy === 0 && empty.spots_total === 0, "caso vazio");

console.log("OK");
process.exit(0);
```

- [ ] **Step 3: Rodar o probe**

Run: `npx tsx scripts/verify-training-eval.ts`
Expected: imprime o objeto de agregados e termina com `OK` (nenhum ASSERT FALHOU).

- [ ] **Step 4: Commit**

```bash
git add src/lib/training-eval.ts scripts/verify-training-eval.ts
git commit -m "feat(controle-treinos): agregados de treino (total reps, avg acc, spots ok) + probe"
```

---

## Task 4: Funções de DB em `ranking-db.ts`

**Files:**
- Modify: `src/lib/ranking-db.ts` (adicionar ao final, junto de `upsertCareerStat`)
- Create: `scripts/verify-training-stats-db.ts`

- [ ] **Step 1: Adicionar tipos + `getLatestTrainingStats` + `upsertTrainingStat`**

Adicione ao final de `src/lib/ranking-db.ts` (importe o tipo do service no topo do arquivo, junto dos outros imports):

No topo, adicione o import:

```ts
import type { SpotTrainingResult } from "@/services/reglifesim";
```

No final do arquivo:

```ts
export interface TrainingStatRow {
  student_email: string;
  snapshot_date: string; // ISO date
  goal_repetitions: number | null;
  min_accuracy_percent: number | null;
  total_repetitions: number | null;
  avg_accuracy: number | null;
  spots_total: number | null;
  spots_ok: number | null;
  tournament_volume_target: number | null;
  tournaments_played: number | null;
  spot_results: SpotTrainingResult[] | null;
  fetched_at: string | null;
  fetch_status: "ok" | "error" | null;
  fetch_error: string | null;
}

/** Última snapshot de cada aluno (DISTINCT ON email, mais recente). */
export async function getLatestTrainingStats(): Promise<{
  rows: TrainingStatRow[];
}> {
  return withRankingClient(async (client) => {
    const res = await client.query<{
      student_email: string;
      snapshot_date: string;
      goal_repetitions: number | null;
      min_accuracy_percent: number | null;
      total_repetitions: string | null;
      avg_accuracy: string | null;
      spots_total: number | null;
      spots_ok: number | null;
      tournament_volume_target: number | null;
      tournaments_played: number | null;
      spot_results: SpotTrainingResult[] | null;
      fetched_at: string | null;
      fetch_status: string | null;
      fetch_error: string | null;
    }>(
      `SELECT DISTINCT ON (student_email)
         student_email,
         snapshot_date::text            AS snapshot_date,
         goal_repetitions,
         min_accuracy_percent,
         total_repetitions::text        AS total_repetitions,
         avg_accuracy::text             AS avg_accuracy,
         spots_total,
         spots_ok,
         tournament_volume_target,
         tournaments_played,
         spot_results,
         fetched_at::text               AS fetched_at,
         fetch_status,
         fetch_error
       FROM training_stats
       ORDER BY student_email, snapshot_date DESC`
    );

    const rows: TrainingStatRow[] = res.rows.map((r) => ({
      student_email: r.student_email,
      snapshot_date: r.snapshot_date,
      goal_repetitions: r.goal_repetitions,
      min_accuracy_percent: r.min_accuracy_percent,
      total_repetitions: r.total_repetitions == null ? null : Number(r.total_repetitions),
      avg_accuracy: r.avg_accuracy == null ? null : Number(r.avg_accuracy),
      spots_total: r.spots_total,
      spots_ok: r.spots_ok,
      tournament_volume_target: r.tournament_volume_target,
      tournaments_played: r.tournaments_played,
      spot_results: r.spot_results,
      fetched_at: r.fetched_at,
      fetch_status:
        r.fetch_status === "ok" || r.fetch_status === "error"
          ? r.fetch_status
          : null,
      fetch_error: r.fetch_error,
    }));

    return { rows };
  });
}

/** Upsert de uma snapshot de treino. Chave (student_email, snapshot_date). */
export async function upsertTrainingStat(params: {
  student_email: string;
  snapshot_date: string; // ISO date
  goal_repetitions: number | null;
  min_accuracy_percent: number | null;
  period_start: string | null;
  period_end: string | null;
  total_repetitions: number | null;
  avg_accuracy: number | null;
  spots_total: number | null;
  spots_ok: number | null;
  tournament_volume_target: number | null;
  tournaments_played: number | null;
  spot_results: unknown | null;
  raw: unknown | null;
  status: "ok" | "error";
  error: string | null;
}): Promise<void> {
  await withRankingClient(async (client) => {
    await client.query(
      `INSERT INTO training_stats
         (student_email, snapshot_date, goal_repetitions, min_accuracy_percent,
          period_start, period_end, total_repetitions, avg_accuracy, spots_total,
          spots_ok, tournament_volume_target, tournaments_played, spot_results, raw,
          fetched_at, fetch_status, fetch_error)
       VALUES ($1, $2::date, $3, $4, $5::date, $6::date, $7, $8, $9, $10, $11, $12,
               $13::jsonb, $14::jsonb, now(), $15, $16)
       ON CONFLICT (student_email, snapshot_date) DO UPDATE SET
         goal_repetitions         = EXCLUDED.goal_repetitions,
         min_accuracy_percent     = EXCLUDED.min_accuracy_percent,
         period_start             = EXCLUDED.period_start,
         period_end               = EXCLUDED.period_end,
         total_repetitions        = EXCLUDED.total_repetitions,
         avg_accuracy             = EXCLUDED.avg_accuracy,
         spots_total              = EXCLUDED.spots_total,
         spots_ok                 = EXCLUDED.spots_ok,
         tournament_volume_target = EXCLUDED.tournament_volume_target,
         tournaments_played       = EXCLUDED.tournaments_played,
         spot_results             = EXCLUDED.spot_results,
         raw                      = EXCLUDED.raw,
         fetched_at               = EXCLUDED.fetched_at,
         fetch_status             = EXCLUDED.fetch_status,
         fetch_error              = EXCLUDED.fetch_error`,
      [
        params.student_email,
        params.snapshot_date,
        params.goal_repetitions,
        params.min_accuracy_percent,
        params.period_start,
        params.period_end,
        params.total_repetitions,
        params.avg_accuracy,
        params.spots_total,
        params.spots_ok,
        params.tournament_volume_target,
        params.tournaments_played,
        params.spot_results == null ? null : JSON.stringify(params.spot_results),
        params.raw == null ? null : JSON.stringify(params.raw),
        params.status,
        params.error,
      ]
    );
  });
}
```

- [ ] **Step 2: Escrever o probe (upsert + read round-trip)**

Create `scripts/verify-training-stats-db.ts`:

```ts
/**
 * Probe: upsert de uma snapshot de teste + leitura via getLatestTrainingStats.
 *   npx tsx scripts/verify-training-stats-db.ts
 */
import { config } from "dotenv";
config();
import {
  upsertTrainingStat,
  getLatestTrainingStats,
  withRankingClient,
} from "../src/lib/ranking-db";

const EMAIL = "__probe__@reglife.test";

(async () => {
  await upsertTrainingStat({
    student_email: EMAIL,
    snapshot_date: "2026-07-09",
    goal_repetitions: 500,
    min_accuracy_percent: 80,
    period_start: "2026-05-01",
    period_end: "2026-07-09",
    total_repetitions: 32890,
    avg_accuracy: 92.5,
    spots_total: 4,
    spots_ok: 2,
    tournament_volume_target: 0,
    tournaments_played: 0,
    spot_results: [{ spotName: "vs RFI", repetitions: 23010, accuracyPercent: 91 }],
    raw: { probe: true },
    status: "ok",
    error: null,
  });

  const { rows } = await getLatestTrainingStats();
  const found = rows.find((r) => r.student_email === EMAIL);
  console.log("linha lida:", JSON.stringify(found));
  if (!found) throw new Error("upsert não apareceu na leitura");
  if (found.spots_ok !== 2) throw new Error("spots_ok errado");
  if (found.total_repetitions !== 32890) throw new Error("total_repetitions errado");

  // limpeza
  await withRankingClient((c) =>
    c.query("DELETE FROM training_stats WHERE student_email = $1", [EMAIL])
  );
  console.log("OK (linha de teste removida)");
})().then(() => process.exit(0)).catch((e) => {
  console.error("FALHOU:", e?.message ?? e);
  process.exit(1);
});
```

- [ ] **Step 3: Rodar o probe**

Run: `npx tsx scripts/verify-training-stats-db.ts`
Expected: imprime `linha lida: {...spots_ok":2...}` e termina com `OK (linha de teste removida)`.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ranking-db.ts scripts/verify-training-stats-db.ts
git commit -m "feat(controle-treinos): getLatestTrainingStats + upsertTrainingStat + probe"
```

---

## Task 5: API route de refresh

**Files:**
- Create: `src/app/api/training-stats/refresh/route.ts`

- [ ] **Step 1: Escrever a route**

Create `src/app/api/training-stats/refresh/route.ts`:

```ts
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

/** Data de hoje (UTC) como YYYY-MM-DD. */
function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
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
```

- [ ] **Step 2: Verificar via curl (com o dev server rodando)**

Suba o dev server (Task 8 usa preview; aqui pode usar `npm run dev` num terminal separado se preferir), depois:

Run:
```bash
curl -s -X POST http://localhost:3000/api/training-stats/refresh \
  -H "Content-Type: application/json" \
  -d '{"emails":["deivid1504@unochapeco.edu.br"]}'
```
Expected: `{"total":1,"ok":1,"errors":0}`

- [ ] **Step 3: Confirmar a snapshot no banco**

Run: `npx tsx scripts/verify-training-stats-db.ts` não serve aqui (usa email de probe). Em vez disso confirme via um one-liner:
```bash
npx tsx -e "import('dotenv').then(d=>d.config()); import('./src/lib/ranking-db').then(async m=>{const {rows}=await m.getLatestTrainingStats(); const r=rows.find(x=>x.student_email==='deivid1504@unochapeco.edu.br'); console.log(JSON.stringify(r)); process.exit(0);})"
```
Expected: imprime a linha do deivid com `spots_ok` e `total_repetitions` preenchidos e `fetch_status":"ok"`.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/training-stats/refresh/route.ts
git commit -m "feat(controle-treinos): API route de refresh (busca ao vivo + upsert em lotes)"
```

---

## Task 6: Server component (`page.tsx`)

**Files:**
- Create: `src/app/(dashboard)/controle-treinos/page.tsx`

Contexto: precisamos passar pro client a lista de alunos ativos (com email) + a última snapshot por email + as opções de filtro (turmas e CSs disponíveis). Filtros vêm por `searchParams` (`turma`, `cs`, `segment`).

- [ ] **Step 1: Escrever a page**

Create `src/app/(dashboard)/controle-treinos/page.tsx`:

```tsx
import { prisma } from "@/lib/prisma";
import { getLatestTrainingStats, type TrainingStatRow } from "@/lib/ranking-db";
import { TrainingMonitor, type TrainingStudent } from "./TrainingMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface SearchParams {
  turma?: string;
  cs?: string;
  segment?: string;
}

export default async function ControleTreinosPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;

  // Filtros -> where Prisma
  const where: Record<string, unknown> = {
    status: "ACTIVE",
    email: { not: "" },
  };
  if (sp.cs) where.csMemberId = sp.cs;
  if (sp.segment) where.segment = sp.segment;
  if (sp.turma) {
    where.enrollments = { some: { memberGroup: sp.turma } };
  }

  let statsError: string | null = null;
  let statsByEmail = new Map<string, TrainingStatRow>();

  const [students, csMembers, turmasRaw, statsRes] = await Promise.all([
    prisma.student.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        segment: true,
        csMember: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.csMember.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.enrollment.findMany({
      select: { memberGroup: true },
      distinct: ["memberGroup"],
      where: { memberGroup: { not: null } },
      orderBy: { memberGroup: "asc" },
    }),
    getLatestTrainingStats().catch((e: unknown) => {
      statsError = e instanceof Error ? e.message : String(e);
      return { rows: [] as TrainingStatRow[] };
    }),
  ]);

  statsByEmail = new Map(
    statsRes.rows.map((r) => [r.student_email.trim().toLowerCase(), r])
  );

  const rows: TrainingStudent[] = students.map((s) => {
    const stat = statsByEmail.get(s.email.trim().toLowerCase()) ?? null;
    return {
      id: s.id,
      name: s.name,
      email: s.email,
      segment: s.segment,
      csName: s.csMember?.name ?? null,
      stat,
    };
  });

  const turmas = turmasRaw
    .map((t) => t.memberGroup)
    .filter((v): v is string => !!v);

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Controle de Treinos</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Volume de repetições e acurácia dos alunos ativos (RegLifeSim).
        </p>
      </div>
      <TrainingMonitor
        rows={rows}
        turmas={turmas}
        csMembers={csMembers}
        filters={{ turma: sp.turma ?? "", cs: sp.cs ?? "", segment: sp.segment ?? "" }}
        statsError={statsError}
      />
    </div>
  );
}
```

> **Nota de implementação:** nomes já verificados no `prisma/schema.prisma`: `Student.status` (enum `StudentStatus`, default `ACTIVE`), `Student.segment` (enum `StudentSegment`), `Student.email` (`String @unique`, não-nulo → `email: { not: "" }` é válido), `Student.csMemberId`/`csMember` (relação com model `CsMember`), model `Enrollment` com `memberGroup String?`. As queries deste task usam só esses campos.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sem erros novos referentes a `controle-treinos/page.tsx`. (Erros só aparecem depois que `TrainingMonitor` existir — se acusar "Cannot find module './TrainingMonitor'", siga pro Task 7 e volte a rodar o typecheck no fim.)

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/controle-treinos/page.tsx"
git commit -m "feat(controle-treinos): server component (alunos ativos + snapshot + filtros)"
```

---

## Task 7: Client component (`TrainingMonitor.tsx`)

**Files:**
- Create: `src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx`

- [ ] **Step 1: Escrever o client component**

Create `src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ChevronRight, Search } from "lucide-react";
import type { TrainingStatRow } from "@/lib/ranking-db";
import type { SpotTrainingResult } from "@/services/reglifesim";

export interface TrainingStudent {
  id: string;
  name: string;
  email: string;
  segment: string | null;
  csName: string | null;
  stat: TrainingStatRow | null;
}

interface Props {
  rows: TrainingStudent[];
  turmas: string[];
  csMembers: { id: string; name: string }[];
  filters: { turma: string; cs: string; segment: string };
  statsError: string | null;
}

const CLIENT_CHUNK = 300; // emails por request ao /api/training-stats/refresh

function relativeTime(iso: string | null): string {
  if (!iso) return "nunca atualizado";
  const then = new Date(iso).getTime();
  const diffMin = Math.round((Date.now() - then) / 60000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const h = Math.round(diffMin / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} d`;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function TrainingMonitor({ rows, turmas, csMembers, filters, statsError }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const summary = useMemo(() => {
    let withData = 0;
    let totalReps = 0;
    let meetingVolume = 0; // >=1 spot ok
    let atRisk = 0; // sem dados ou 0 spots ok
    for (const r of filtered) {
      const s = r.stat;
      if (s && s.fetch_status === "ok") {
        withData += 1;
        totalReps += s.total_repetitions ?? 0;
        if ((s.spots_ok ?? 0) >= 1) meetingVolume += 1;
        else atRisk += 1;
      } else {
        atRisk += 1;
      }
    }
    return { withData, totalReps, meetingVolume, atRisk };
  }, [filtered]);

  function setFilter(key: "turma" | "cs" | "segment", value: string) {
    const params = new URLSearchParams();
    const next = { ...filters, [key]: value };
    if (next.turma) params.set("turma", next.turma);
    if (next.cs) params.set("cs", next.cs);
    if (next.segment) params.set("segment", next.segment);
    router.push(`/controle-treinos?${params.toString()}`);
  }

  async function runRefresh(emails: string[]) {
    if (emails.length === 0) return;
    if (
      !window.confirm(
        `Atualizar ${emails.length} aluno(s)? Isso dispara chamadas à API do RegLifeSim.`
      )
    )
      return;
    setRefreshing(true);
    setProgress({ done: 0, total: emails.length });
    try {
      let done = 0;
      for (const part of chunk(emails, CLIENT_CHUNK)) {
        const res = await fetch("/api/training-stats/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ emails: part }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${res.status}`);
        }
        done += part.length;
        setProgress({ done, total: emails.length });
      }
      router.refresh();
    } catch (e) {
      window.alert(`Falha no refresh: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRefreshing(false);
      setProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      {statsError && (
        <div className="rounded-lg border border-destructive-500/40 bg-destructive-500/10 px-4 py-3 text-sm text-destructive-500">
          Erro ao carregar treinos do Ranking: {statsError}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={filters.turma}
          onChange={(e) => setFilter("turma", e.target.value)}
          className="rounded-lg border border-neutral-800/60 bg-background-secondary px-3 py-2 text-sm text-neutral-200"
        >
          <option value="">Todas as turmas</option>
          {turmas.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={filters.cs}
          onChange={(e) => setFilter("cs", e.target.value)}
          className="rounded-lg border border-neutral-800/60 bg-background-secondary px-3 py-2 text-sm text-neutral-200"
        >
          <option value="">Todos os CS</option>
          {csMembers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome ou email"
            className="rounded-lg border border-neutral-800/60 bg-background-secondary py-2 pl-9 pr-3 text-sm text-neutral-200"
          />
        </div>
        <button
          onClick={() => runRefresh(filtered.map((r) => r.email))}
          disabled={refreshing}
          className="ml-auto inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-neutral-950 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing && progress
            ? `Atualizando ${progress.done}/${progress.total}`
            : "Atualizar grupo filtrado"}
        </button>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Alunos no filtro" value={filtered.length} />
        <SummaryCard label="Com dados" value={summary.withData} />
        <SummaryCard label="Total de repetições" value={summary.totalReps.toLocaleString("pt-BR")} />
        <SummaryCard label="Em risco (0 spots OK / sem dado)" value={summary.atRisk} />
      </div>

      {/* Tabela */}
      <div className="overflow-x-auto rounded-lg border border-neutral-800/60">
        <table className="w-full text-sm">
          <thead className="bg-neutral-900/60 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-3 py-2 w-8"></th>
              <th className="px-3 py-2">Aluno</th>
              <th className="px-3 py-2 text-right">Reps</th>
              <th className="px-3 py-2 text-right">Acurácia média</th>
              <th className="px-3 py-2 text-right">Spots OK</th>
              <th className="px-3 py-2 text-right">Torneios</th>
              <th className="px-3 py-2">Atualizado</th>
              <th className="px-3 py-2 w-8"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const s = r.stat;
              const isErr = s?.fetch_status === "error";
              const isOpen = expanded === r.id;
              return (
                <FragmentRow
                  key={r.id}
                  student={r}
                  isOpen={isOpen}
                  isErr={isErr}
                  onToggle={() => setExpanded(isOpen ? null : r.id)}
                  onRefreshOne={() => runRefresh([r.email])}
                  relativeTime={relativeTime}
                />
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-neutral-500">
                  Nenhum aluno no filtro atual.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-neutral-800/60 bg-background-secondary px-4 py-3">
      <p className="text-[11px] uppercase tracking-wider text-neutral-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-neutral-100">{value}</p>
    </div>
  );
}

function FragmentRow({
  student,
  isOpen,
  isErr,
  onToggle,
  onRefreshOne,
  relativeTime,
}: {
  student: TrainingStudent;
  isOpen: boolean;
  isErr: boolean;
  onToggle: () => void;
  onRefreshOne: () => void;
  relativeTime: (iso: string | null) => string;
}) {
  const s = student.stat;
  const spots: SpotTrainingResult[] = s?.spot_results ?? [];
  const goal = s?.goal_repetitions ?? 0;
  const minAcc = s?.min_accuracy_percent ?? 0;

  return (
    <>
      <tr className="border-t border-neutral-800/40 hover:bg-neutral-800/30">
        <td className="px-3 py-2">
          {spots.length > 0 && (
            <button onClick={onToggle} aria-label="expandir">
              <ChevronRight
                className={`h-4 w-4 text-neutral-500 transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
            </button>
          )}
        </td>
        <td className="px-3 py-2">
          <div className="font-medium text-neutral-200">{student.name}</div>
          <div className="text-xs text-neutral-500">{student.email}</div>
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.total_repetitions != null ? s.total_repetitions.toLocaleString("pt-BR") : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.avg_accuracy != null ? `${s.avg_accuracy}%` : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.spots_ok != null ? `${s.spots_ok}/${s.spots_total ?? 0}` : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.tournaments_played != null
            ? `${s.tournaments_played}/${s.tournament_volume_target ?? 0}`
            : "—"}
        </td>
        <td className="px-3 py-2 text-xs">
          {isErr ? (
            <span className="text-destructive-500" title={s?.fetch_error ?? ""}>erro</span>
          ) : (
            <span className="text-neutral-500">{relativeTime(s?.fetched_at ?? null)}</span>
          )}
        </td>
        <td className="px-3 py-2">
          <button onClick={onRefreshOne} aria-label="atualizar aluno">
            <RefreshCw className="h-3.5 w-3.5 text-neutral-500 hover:text-primary-500" />
          </button>
        </td>
      </tr>
      {isOpen && spots.length > 0 && (
        <tr className="bg-neutral-900/40">
          <td colSpan={8} className="px-3 py-2">
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {spots.map((sp) => {
                const okReps = sp.repetitions >= goal;
                const okAcc = sp.accuracyPercent >= minAcc;
                const bad = !okReps || !okAcc;
                return (
                  <div
                    key={sp.spotName}
                    className={`flex items-center justify-between rounded-md px-3 py-1.5 text-xs ${
                      bad ? "bg-destructive-500/10" : "bg-neutral-800/40"
                    }`}
                  >
                    <span className="text-neutral-300">{sp.spotName}</span>
                    <span className="tabular-nums">
                      <span className={okReps ? "text-neutral-400" : "text-destructive-500"}>
                        {sp.repetitions.toLocaleString("pt-BR")} reps
                      </span>
                      <span className="text-neutral-600"> · </span>
                      <span className={okAcc ? "text-neutral-400" : "text-destructive-500"}>
                        {sp.accuracyPercent}%
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
```

> **Nota:** classes de cor (`primary-500`, `destructive-500`, `neutral-*`, `background-secondary`) já existem no `globals.css` do projeto (confirmado no explore). Se `text-neutral-950` não existir, troque por `text-neutral-900`.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sem erros em `controle-treinos/*`.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx"
git commit -m "feat(controle-treinos): client component (tabela, resumo, refresh, detalhe de spots)"
```

---

## Task 8: Link na sidebar + verificação end-to-end

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Adicionar o import do ícone**

Em `src/components/layout/sidebar.tsx`, no bloco de imports do `lucide-react`, adicione `Dumbbell`:

```tsx
  Target,
  Bot,
  Dumbbell,
} from "lucide-react";
```

- [ ] **Step 2: Adicionar o item no `mainNav`**

Logo após a linha do `/gestao-profit`:

```tsx
  { href: "/gestao-profit", label: "Gestao de Profit", icon: Target },
  { href: "/controle-treinos", label: "Controle de Treinos", icon: Dumbbell },
];
```

- [ ] **Step 3: Typecheck + lint + build**

Run: `npx tsc --noEmit && npm run lint && npm run build`
Expected: typecheck sem erros; lint sem erros novos; build conclui com a rota `/controle-treinos` e `/api/training-stats/refresh` listadas.

- [ ] **Step 4: Verificação no preview**

Suba o dev server (via preview_start / `npm run dev`) e:
1. Navegue até `/controle-treinos`.
2. Confirme: a página lista alunos ativos, os selects de turma/CS aparecem, e a tabela mostra "—"/"nunca atualizado" pra quem não tem snapshot.
3. Clique "Atualizar grupo filtrado" com um filtro pequeno (ex.: uma turma) e confirme o `confirm()`, a barra de progresso e que, após `router.refresh()`, as colunas de reps/acurácia/spots preenchem.
4. Expanda uma linha com dados e confirme o detalhe dos spots com destaque em vermelho pros que estão abaixo da meta.
5. Verifique o console (preview_console_logs) sem erros.

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(controle-treinos): item na sidebar + verificacao e2e"
```

---

## Self-Review (feito na escrita do plano)

- **Cobertura do spec:** rota+sidebar (Task 6-8), service+token (Task 1-2), tabela datada (Task 1), get/upsert (Task 4), route de refresh em lotes com erro por email/batch (Task 5), regra de spot OK (Task 3), UI com cards/tabela/expansível/filtro (Task 6-7). Tratamento de erro (statsError na page, badge "erro", erro por batch) coberto.
- **Placeholders:** nenhum — todo passo tem código/comando reais e saída esperada.
- **Consistência de tipos:** `TrainingStatRow`, `SpotTrainingResult`, `StudentEvaluation`, `TrainingAggregates`, `TrainingStudent` definidos uma vez e reusados; `computeTrainingAggregates`/`upsertTrainingStat`/`getLatestTrainingStats`/`fetchStudentEvaluations` usados com as mesmas assinaturas onde aparecem.
- **Risco sinalizado:** os nomes exatos de models/campos do Prisma (`csMember`, `Enrollment.memberGroup`, `CsMember`) devem ser conferidos no schema antes de rodar (nota no Task 6). Tradeoff de "erro do dia ofusca dado bom" documentado no spec, aceito em V1.
```
