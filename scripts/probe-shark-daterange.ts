/**
 * SPIKE: descobrir se o SharkScope aceita filtro de range de data arbitrario
 * no endpoint de estatistica de playergroup, e o que retorna (Profit/Count).
 *
 * NAO grava nada. Faz no maximo 3 GETs. Uso:
 *   npx tsx scripts/probe-shark-daterange.ts <playergroup> [YYYY-MM-DD_from]
 * Se nenhum playergroup for passado, pega um de players (network=PlayerGroup).
 */
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

const username = process.env.SHARKSCOPE_USERNAME || "";
const password = process.env.SHARKSCOPE_PASSWORD || "";
if (!username || !password) {
  console.error("Defina SHARKSCOPE_USERNAME e SHARKSCOPE_PASSWORD no .env");
  process.exit(1);
}
const auth = `Username=${encodeURIComponent(username)}&Password=${encodeURIComponent(password)}`;

function dToU(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, day, 0, 0, 0) / 1000);
}

function extractStats(json: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    // navega ate PlayerGroup.Statistics.Statistic
    const anyJson = json as any;
    const stat =
      anyJson?.Response?.PlayerResponse?.PlayerView?.PlayerGroup?.Statistics
        ?.Statistic;
    const arr = Array.isArray(stat) ? stat : stat ? [stat] : [];
    for (const s of arr) {
      if (s && s["@id"] != null) out[String(s["@id"])] = String(s["$"] ?? "");
    }
  } catch {
    /* ignore */
  }
  return out;
}

async function hit(label: string, url: string) {
  console.log(`\n=== ${label} ===`);
  console.log("GET", url.replace(/Password=[^&]+/, "Password=***"));
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  const ct = res.headers.get("content-type") || "";
  const remaining = res.headers.get("x-sharkscope-search-quota-remaining");
  console.log("  status:", res.status, res.statusText, "| ct:", ct);
  if (remaining) console.log("  quota-remaining header:", remaining);
  const text = await res.text();
  if (!res.ok) {
    console.log("  body:", text.slice(0, 400));
    return;
  }
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    console.log("  (nao-JSON) body:", text.slice(0, 400));
    return;
  }
  const stats = extractStats(json);
  console.log("  Profit:", stats.Profit, "| Count:", stats.Count);
  console.log(
    "  todas as stats:",
    Object.keys(stats).length ? Object.keys(stats).join(", ") : "(nenhuma)"
  );
  // procura por qualquer erro/aviso no envelope
  const env = (json as any)?.Response?.["@Error"] || (json as any)?.Response?.Error;
  if (env) console.log("  Response error:", JSON.stringify(env).slice(0, 300));
}

async function main() {
  let pg = process.argv[2];
  const fromArg = process.argv[3];
  if (!pg) {
    pg = await withRankingClient(async (c) => {
      const r = await c.query<{ nickname: string }>(
        `SELECT nickname FROM players WHERE network = 'PlayerGroup' AND nickname LIKE '%-COM' ORDER BY player_id LIMIT 1`
      );
      return r.rows[0]?.nickname ?? "";
    });
  }
  if (!pg) {
    console.error("Nenhum playergroup encontrado/passado.");
    process.exit(1);
  }
  const base = `https://www.sharkscope.com/api/iduy/networks/Player%20Group/players/${encodeURIComponent(
    pg
  )}`;
  const from = fromArg || "2025-09-24";
  const today = new Date().toISOString().slice(0, 10);
  const uFrom = dToU(from);
  const uTo = dToU(today);

  console.log("Playergroup:", pg);
  console.log(`Range: ${from} (${uFrom}) -> ${today} (${uTo})`);

  // 1) baseline sem filtro
  await hit("SEM FILTRO (lifetime)", `${base}?${auth}`);
  // 2) com range de data
  await hit(
    "COM FILTRO Date:from~to",
    `${base}?filter=${encodeURIComponent(`Date:${uFrom}~${uTo}`)}&${auth}`
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERRO:", e?.message ?? e);
    process.exit(1);
  });
