import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const r = await c.query<{ raw_stats: unknown; player_id: number; date: Date }>(
    `SELECT player_id, date, raw_stats
     FROM rankings
     WHERE raw_stats IS NOT NULL
     ORDER BY date DESC LIMIT 1`
  );
  if (r.rows.length === 0) {
    console.log("No raw_stats found");
    return;
  }
  const raw = r.rows[0].raw_stats as Record<string, unknown>;
  console.log("player_id:", r.rows[0].player_id, "date:", r.rows[0].date);
  console.log("raw_stats type:", typeof raw);
  console.log("top-level keys:", Object.keys(raw));
  const resp = JSON.stringify(raw).slice(0, 2500);
  console.log("\nFirst 2500 chars of raw_stats:\n", resp);

  // Look for "profit" or "won" or "TotalProfit" anywhere
  const full = JSON.stringify(raw);
  const profitMatches = full.match(/"[^"]*[Pp]rofit[^"]*":\s*"?[^",}]+/g);
  const wonMatches = full.match(/"[^"]*[Ww]on[^"]*":\s*"?[^",}]+/g);
  const amountMatches = full.match(/"[^"]*[Aa]mount[^"]*":\s*"?[^",}]+/g);
  console.log("\nProfit-like keys found:", profitMatches?.slice(0, 10));
  console.log("Won-like keys found:", wonMatches?.slice(0, 10));
  console.log("Amount-like keys found:", amountMatches?.slice(0, 10));
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
