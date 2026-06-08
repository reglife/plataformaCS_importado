import { Pool, PoolClient } from "pg";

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
