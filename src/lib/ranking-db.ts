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
