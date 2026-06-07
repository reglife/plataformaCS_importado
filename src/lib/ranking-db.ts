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

/**
 * Lista playergroups disponiveis pra consolidacao (network='PlayerGroup'),
 * ordenados pelo nome do jogador.
 */
export async function listPlayergroupsForConsolidation(): Promise<
  { nickname: string; name: string }[]
> {
  return withRankingClient(async (client) => {
    const res = await client.query<{ nickname: string; name: string }>(
      "SELECT nickname, name FROM players WHERE network = 'PlayerGroup' ORDER BY name"
    );
    return res.rows;
  });
}
