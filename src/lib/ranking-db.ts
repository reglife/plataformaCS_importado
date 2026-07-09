import { Pool, PoolClient } from "pg";
import type { SpotTrainingResult } from "@/services/reglifesim";

let pool: Pool | null = null;

function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.SUPABASE_RANKING_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "SUPABASE_RANKING_DATABASE_URL nao configurada. Defina no .env"
    );
  }

  pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  pool.on("error", (err) => {
    console.error("[ranking-db] pool error:", err);
  });

  return pool;
}

export async function withRankingClient<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function getExistingPlayerNames(
  client: PoolClient
): Promise<string[]> {
  const res = await client.query<{ name: string }>("SELECT name FROM players");
  return res.rows.map((r) => r.name);
}

/**
 * Retorna o subconjunto de nicknames que ja existem na tabela players,
 * filtrando pela lista de candidatos. Usa pool implicito (nao precisa de cliente).
 *
 * Retorna `null` se o DB estiver inacessivel (caller decide se aborta ou segue sem dedup).
 */
export async function findExistingPlayergroupNicknames(
  candidates: string[]
): Promise<Set<string> | null> {
  if (candidates.length === 0) return new Set();
  try {
    return await withRankingClient(async (client) => {
      const res = await client.query<{ nickname: string }>(
        "SELECT nickname FROM players WHERE nickname = ANY($1::text[])",
        [candidates]
      );
      return new Set(res.rows.map((r) => r.nickname));
    });
  } catch (err) {
    console.error("[ranking-db] findExistingPlayergroupNicknames failed:", err);
    return null;
  }
}

export function formatPlayerName(
  fullName: string | null | undefined,
  existingNames: string[]
): string {
  if (!fullName || fullName === "nan") return "Unknown Player";

  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Unknown Player";

  let baseName: string;
  let firstName: string;
  let lastName = "";

  if (parts.length === 1) {
    firstName = parts[0];
    baseName = firstName;
  } else {
    firstName = parts[0];
    lastName = parts[parts.length - 1];
    baseName = `${firstName} ${lastName}`;
  }

  if (!existingNames.includes(baseName)) return baseName;

  if (parts.length > 2) {
    const middleInitial = parts[1][0].toUpperCase();
    const withMiddle = `${firstName} ${middleInitial}. ${lastName}`;
    if (!existingNames.includes(withMiddle)) return withMiddle;
  }

  let counter = 2;
  while (existingNames.includes(`${baseName} ${counter}`)) {
    counter += 1;
  }
  return `${baseName} ${counter}`;
}

export type PlayergroupValidationCategory =
  | "OK"
  | "OPT_OUT"
  | "NOT_FOUND"
  | "EMPTY"
  | "OTHER";

export interface PlayergroupListItem {
  nickname: string;
  name: string;
  category: PlayergroupValidationCategory | null;
  checked_at: string | null;
}

/**
 * Lista playergroups disponiveis pra consolidacao (network='PlayerGroup'),
 * ordenados pelo nome do jogador. Retorna tambem a categoria de validacao
 * gravada por `scripts/validate-all-playergroups.ts`.
 */
export async function listPlayergroupsForConsolidation(): Promise<
  PlayergroupListItem[]
> {
  return withRankingClient(async (client) => {
    const res = await client.query<{
      nickname: string;
      name: string;
      validation_category: string | null;
      validation_checked_at: string | null;
    }>(
      `SELECT nickname, name, validation_category, validation_checked_at
       FROM players
       WHERE network = 'PlayerGroup'
       ORDER BY name`
    );
    return res.rows.map((r) => ({
      nickname: r.nickname,
      name: r.name,
      category: (r.validation_category as PlayergroupValidationCategory | null) ?? null,
      checked_at: r.validation_checked_at,
    }));
  });
}

export type BuyinClass = "LOW" | "MEDIUM" | "HIGH";

export interface ProfitBreakdown {
  LOW: number;
  MEDIUM: number;
  HIGH: number;
}

export interface ProfitRow {
  player_id: number;
  name: string;
  nickname: string;
  semestral: ProfitBreakdown;
  mensal: ProfitBreakdown;
}

export interface ProfitMonitorData {
  rows: ProfitRow[];
  last_sync_semestral: string | null;
  last_sync_mensal: string | null;
}

interface ProfitDbRow {
  player_id: number;
  name: string | null;
  nickname: string | null;
  ranking_type: "semestral" | "mensal";
  buyin_class: BuyinClass;
  profit: string | null;
}

/**
 * Carrega o profit por jogador, separado em (semestral|mensal) x (LOW|MEDIUM|HIGH).
 * Extrai do JSON em `rankings.raw_stats.Response.PlayerResponse.PlayerView.PlayerGroup.Statistics.Statistic`,
 * elemento com @id='Profit'. Usa MAX(date) por ranking_type.
 *
 * Retorna todos os jogadores que tem pelo menos uma entrada de profit.
 */
export async function getProfitMonitorData(): Promise<ProfitMonitorData> {
  return withRankingClient(async (client) => {
    const datesRes = await client.query<{
      ranking_type: "semestral" | "mensal";
      last_date: string | null;
    }>(
      `SELECT ranking_type, MAX(date)::text AS last_date
       FROM rankings
       WHERE ranking_type IN ('semestral', 'mensal')
       GROUP BY ranking_type`
    );

    const dateBy: Record<string, string | null> = {
      semestral: null,
      mensal: null,
    };
    for (const r of datesRes.rows) dateBy[r.ranking_type] = r.last_date;

    if (!dateBy.semestral && !dateBy.mensal) {
      return { rows: [], last_sync_semestral: null, last_sync_mensal: null };
    }

    const dataRes = await client.query<ProfitDbRow>(
      `WITH latest AS (
         SELECT 'semestral'::text AS rt, $1::date AS d
         WHERE $1::date IS NOT NULL
         UNION ALL
         SELECT 'mensal'::text AS rt, $2::date AS d
         WHERE $2::date IS NOT NULL
       )
       SELECT
         r.player_id,
         p.name,
         p.nickname,
         r.ranking_type::text AS ranking_type,
         r.buyin_class::text AS buyin_class,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Profit'
           LIMIT 1
         ) AS profit
       FROM rankings r
       INNER JOIN latest l
         ON l.rt = r.ranking_type::text AND l.d = r.date
       LEFT JOIN players p ON p.id = r.player_id
       WHERE r.buyin_class IN ('LOW', 'MEDIUM', 'HIGH')`,
      [dateBy.semestral, dateBy.mensal]
    );

    const byPlayer = new Map<number, ProfitRow>();
    const ensure = (pid: number, name: string | null, nick: string | null) => {
      let row = byPlayer.get(pid);
      if (!row) {
        row = {
          player_id: pid,
          name: name ?? "Sem nome",
          nickname: nick ?? "",
          semestral: { LOW: 0, MEDIUM: 0, HIGH: 0 },
          mensal: { LOW: 0, MEDIUM: 0, HIGH: 0 },
        };
        byPlayer.set(pid, row);
      }
      return row;
    };

    for (const r of dataRes.rows) {
      if (!r.player_id) continue;
      const row = ensure(r.player_id, r.name, r.nickname);
      const value = r.profit ? Number(r.profit) : 0;
      if (!Number.isFinite(value)) continue;
      const bucket = r.ranking_type === "semestral" ? row.semestral : row.mensal;
      bucket[r.buyin_class] = value;
    }

    return {
      rows: Array.from(byPlayer.values()),
      last_sync_semestral: dateBy.semestral,
      last_sync_mensal: dateBy.mensal,
    };
  });
}

export interface PlayergroupEvolutionMonth {
  /**
   * Inicio do mes calendario (YYYY-MM-01), NAO a data real do snapshot SharkScope.
   * Snapshots intra-mes sao deduplicados pegando o mais recente (vide
   * getPlayergroupEvolutionData).
   */
  date: string;
  profit: ProfitBreakdown;
  entries: ProfitBreakdown;
}

export interface PlayergroupEvolutionRow {
  player_id: number;
  name: string;
  nickname: string;
  inscription_at: string;
  profit_since: ProfitBreakdown;
  entries_since: ProfitBreakdown;
  last_month_profit: ProfitBreakdown;
  months_covered: number;
  months_expected: number;
  first_snapshot_after_inscription: string | null;
  monthly_series: PlayergroupEvolutionMonth[];
}

export interface PlayergroupEvolutionData {
  rows: PlayergroupEvolutionRow[];
  last_sync_mensal: string | null;
}

interface EvolutionDbRow {
  player_id: number;
  name: string | null;
  nickname: string;
  inscription_at: string;
  snapshot_date: string;
  buyin_class: BuyinClass;
  profit: string | null;
  count: string | null;
}

function emptyBreakdown(): ProfitBreakdown {
  return { LOW: 0, MEDIUM: 0, HIGH: 0 };
}

function monthsBetween(fromISO: string, toISO: string): number {
  const from = new Date(fromISO);
  const to = new Date(toISO);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  if (to.getTime() < from.getTime()) return 0;
  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  return months + 1; // inclusivo: jan→jan = 1 mês esperado
}

/**
 * Profit + entries (Count) acumulados desde a data de inscrição de cada playergroup,
 * a partir de snapshots mensais. Faz JOIN com playergroup_inscriptions pelo nickname
 * (com p.network='PlayerGroup' pra evitar cartesian em nicknames duplicados entre networks).
 *
 * IMPORTANTE: a tabela rankings(ranking_type='mensal') tem cadência semanal, não mensal
 * (cada snapshot cobre os ultimos ~30 dias rolando). Pra evitar overcount, deduplicamos
 * pegando o snapshot MAIS RECENTE de cada (player, buyin_class, mês calendário) via
 * ROW_NUMBER + PARTITION BY. O `snapshot_date` retornado é o INÍCIO do mês calendário
 * (YYYY-MM-01), não a data real do snapshot.
 *
 * Profit e Count são extraídos do JSON em raw_stats (mesma estrutura usada por
 * getProfitMonitorData). A comparação de inscrição também é alinhada por mês:
 * date_trunc('month', inscription_at::date), então uma inscrição no meio do mês ainda
 * pega o snapshot daquele mês mesmo que tenha sido capturado antes da inscrição
 * (comportamento aceitável dada a janela rolante de 30d).
 *
 * Quem não tem snapshot algum desde a inscrição ainda aparece (profit/entries zerados,
 * months_covered=0), pra o usuário enxergar cobertura ⚠⚠.
 */
export async function getPlayergroupEvolutionData(): Promise<PlayergroupEvolutionData> {
  return withRankingClient(async (client) => {
    const lastSyncRes = await client.query<{ last_date: string | null }>(
      `SELECT MAX(date)::text AS last_date
       FROM rankings
       WHERE ranking_type = 'mensal'`
    );
    const lastSyncMensal = lastSyncRes.rows[0]?.last_date ?? null;

    const dataRes = await client.query<EvolutionDbRow>(
      // Dedup: rankings mensais sao semanais; pega o mais recente por (player, classe, mes).
      `WITH monthly_latest AS (
         SELECT
           r.player_id,
           r.buyin_class,
           r.date,
           r.raw_stats,
           date_trunc('month', r.date)::date AS month_date,
           ROW_NUMBER() OVER (
             PARTITION BY r.player_id, r.buyin_class, date_trunc('month', r.date)
             ORDER BY r.date DESC
           ) AS rn
         FROM rankings r
         WHERE r.ranking_type = 'mensal'
           AND r.buyin_class IN ('LOW', 'MEDIUM', 'HIGH')
       )
       SELECT
         p.id AS player_id,
         p.name,
         i.nickname,
         i.inscription_at::date::text AS inscription_at,
         ml.month_date::text AS snapshot_date,
         ml.buyin_class::text AS buyin_class,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (ml.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Profit'
           LIMIT 1
         ) AS profit,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (ml.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Count'
           LIMIT 1
         ) AS count
       FROM playergroup_inscriptions i
       INNER JOIN players p
         ON p.nickname = i.nickname
        AND p.network = 'PlayerGroup'
       LEFT JOIN monthly_latest ml
         ON ml.player_id = p.id
        AND ml.rn = 1
        AND ml.month_date >= date_trunc('month', i.inscription_at::date)`
    );

    interface Acc {
      player_id: number;
      name: string;
      nickname: string;
      inscription_at: string;
      profit_since: ProfitBreakdown;
      entries_since: ProfitBreakdown;
      // chave: snapshot_date -> { profit, entries }
      byDate: Map<string, { profit: ProfitBreakdown; entries: ProfitBreakdown }>;
    }
    const byPlayer = new Map<number, Acc>();

    for (const r of dataRes.rows) {
      let acc = byPlayer.get(r.player_id);
      if (!acc) {
        acc = {
          player_id: r.player_id,
          name: r.name ?? "Sem nome",
          nickname: r.nickname,
          inscription_at: r.inscription_at,
          profit_since: emptyBreakdown(),
          entries_since: emptyBreakdown(),
          byDate: new Map(),
        };
        byPlayer.set(r.player_id, acc);
      }
      // r.snapshot_date é null se o LEFT JOIN não bateu nenhum snapshot
      if (!r.snapshot_date) continue;
      const profit = r.profit ? Number(r.profit) : 0;
      const count = r.count ? Number(r.count) : 0;
      const safeProfit = Number.isFinite(profit) ? profit : 0;
      const safeCount = Number.isFinite(count) ? count : 0;

      acc.profit_since[r.buyin_class] += safeProfit;
      acc.entries_since[r.buyin_class] += safeCount;

      let month = acc.byDate.get(r.snapshot_date);
      if (!month) {
        month = { profit: emptyBreakdown(), entries: emptyBreakdown() };
        acc.byDate.set(r.snapshot_date, month);
      }
      month.profit[r.buyin_class] += safeProfit;
      month.entries[r.buyin_class] += safeCount;
    }

    const rows: PlayergroupEvolutionRow[] = [];
    for (const acc of byPlayer.values()) {
      const dates = Array.from(acc.byDate.keys()).sort();
      const monthly_series: PlayergroupEvolutionMonth[] = dates.map((d) => {
        const m = acc.byDate.get(d)!;
        return { date: d, profit: m.profit, entries: m.entries };
      });
      const lastDate = dates[dates.length - 1] ?? null;
      const last_month_profit = lastDate
        ? acc.byDate.get(lastDate)!.profit
        : emptyBreakdown();
      const months_expected = lastSyncMensal
        ? monthsBetween(acc.inscription_at, lastSyncMensal)
        : 0;
      rows.push({
        player_id: acc.player_id,
        name: acc.name,
        nickname: acc.nickname,
        inscription_at: acc.inscription_at,
        profit_since: acc.profit_since,
        entries_since: acc.entries_since,
        last_month_profit,
        months_covered: dates.length,
        months_expected,
        first_snapshot_after_inscription: dates[0] ?? null,
        monthly_series,
      });
    }

    return { rows, last_sync_mensal: lastSyncMensal };
  });
}

// ===========================================================================
// Acompanhamento Modo Carreira (profit/volume ao vivo do SharkScope)
// Le playergroup_inscriptions LEFT JOIN career_stats. Nao usa `rankings`.
// ===========================================================================

export interface CareerStatsRow {
  nickname: string;
  name: string | null;
  inscription_at: string; // ISO
  profit: number | null; // null = nunca atualizado
  tournaments: number | null;
  range_from: string | null; // ISO date
  range_to: string | null; // ISO date
  fetched_at: string | null; // ISO
  fetch_status: "ok" | "error" | null;
  fetch_error: string | null;
}

export interface CareerStatsData {
  rows: CareerStatsRow[];
}

export async function getCareerStats(): Promise<CareerStatsData> {
  return withRankingClient(async (client) => {
    const res = await client.query<{
      nickname: string;
      name: string | null;
      inscription_at: string;
      profit: string | null;
      tournaments: number | null;
      range_from: string | null;
      range_to: string | null;
      fetched_at: string | null;
      fetch_status: string | null;
      fetch_error: string | null;
    }>(
      `SELECT
         i.nickname,
         i.name,
         i.inscription_at::text            AS inscription_at,
         c.profit::text                    AS profit,
         c.tournaments                     AS tournaments,
         c.range_from::text                AS range_from,
         c.range_to::text                  AS range_to,
         c.fetched_at::text                AS fetched_at,
         c.fetch_status                    AS fetch_status,
         c.fetch_error                     AS fetch_error
       FROM playergroup_inscriptions i
       LEFT JOIN career_stats c ON c.nickname = i.nickname
       ORDER BY i.name NULLS LAST, i.nickname`
    );

    const rows: CareerStatsRow[] = res.rows.map((r) => ({
      nickname: r.nickname,
      name: r.name,
      inscription_at: r.inscription_at,
      profit: r.profit == null ? null : Number(r.profit),
      tournaments: r.tournaments == null ? null : Number(r.tournaments),
      range_from: r.range_from,
      range_to: r.range_to,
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

/** Lê inscription_at (ISO date) para um conjunto de nicknames. */
export async function getInscriptionDates(
  nicknames: string[]
): Promise<Map<string, string>> {
  if (nicknames.length === 0) return new Map();
  return withRankingClient(async (client) => {
    const res = await client.query<{ nickname: string; inscription_at: string }>(
      `SELECT nickname, inscription_at::text AS inscription_at
       FROM playergroup_inscriptions
       WHERE nickname = ANY($1::text[])`,
      [nicknames]
    );
    return new Map(res.rows.map((r) => [r.nickname, r.inscription_at]));
  });
}

/** Upsert do resultado de um pull ao vivo em career_stats. */
export async function upsertCareerStat(params: {
  nickname: string;
  profit: number | null;
  tournaments: number | null;
  range_from: string; // ISO date
  range_to: string; // ISO date
  raw_stats: unknown | null;
  status: "ok" | "error";
  error: string | null;
}): Promise<void> {
  await withRankingClient(async (client) => {
    await client.query(
      `INSERT INTO career_stats
         (nickname, profit, tournaments, range_from, range_to, raw_stats,
          fetched_at, fetch_status, fetch_error)
       VALUES ($1, $2, $3, $4::date, $5::date, $6::jsonb, now(), $7, $8)
       ON CONFLICT (nickname) DO UPDATE SET
         profit       = EXCLUDED.profit,
         tournaments  = EXCLUDED.tournaments,
         range_from   = EXCLUDED.range_from,
         range_to     = EXCLUDED.range_to,
         raw_stats    = EXCLUDED.raw_stats,
         fetched_at   = EXCLUDED.fetched_at,
         fetch_status = EXCLUDED.fetch_status,
         fetch_error  = EXCLUDED.fetch_error`,
      [
        params.nickname,
        params.profit,
        params.tournaments,
        params.range_from,
        params.range_to,
        params.raw_stats == null ? null : JSON.stringify(params.raw_stats),
        params.status,
        params.error,
      ]
    );
  });
}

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
