import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  console.log("== sharkscope_snapshots ==");
  const snap = await c.query(
    `SELECT COUNT(*) AS total,
            COUNT(profit_total) AS with_profit,
            MIN(profit_total) AS min_p,
            MAX(profit_total) AS max_p,
            AVG(profit_total)::numeric(10,2) AS avg_p
     FROM sharkscope_snapshots`
  );
  console.log(snap.rows[0]);

  const recent = await c.query(
    `SELECT ss_username, ss_network, profit_total, entries_total, created_at
     FROM sharkscope_snapshots
     WHERE profit_total IS NOT NULL
     ORDER BY created_at DESC
     LIMIT 10`
  );
  console.log("Recent with profit:");
  for (const r of recent.rows) console.log("  ", r);

  console.log("\n== rankings ==");
  const rcnt = await c.query(
    "SELECT COUNT(*) AS total, COUNT(DISTINCT player_id) AS distinct_players FROM rankings"
  );
  console.log(rcnt.rows[0]);

  const rsample = await c.query(
    `SELECT player_id, ranking_type, buyin_class, date, score, raw_stats, calc_stats
     FROM rankings
     ORDER BY date DESC
     LIMIT 3`
  );
  console.log("Recent rankings:");
  for (const r of rsample.rows) {
    console.log({
      player_id: r.player_id,
      ranking_type: r.ranking_type,
      buyin_class: r.buyin_class,
      date: r.date,
      score: r.score,
      raw_stats_keys: r.raw_stats ? Object.keys(r.raw_stats) : null,
      calc_stats_keys: r.calc_stats ? Object.keys(r.calc_stats) : null,
      raw_profit_fields:
        r.raw_stats && typeof r.raw_stats === "object"
          ? Object.entries(r.raw_stats)
              .filter(([k]) => k.toLowerCase().includes("profit") || k.toLowerCase().includes("amount") || k.toLowerCase().includes("net"))
              .slice(0, 5)
          : null,
    });
  }

  // Lifetime by aggregating most recent snapshot per ss_username+ss_network
  const ltSnap = await c.query(
    `WITH latest AS (
       SELECT DISTINCT ON (ss_username, ss_network)
         ss_username, ss_network, profit_total
       FROM sharkscope_snapshots
       WHERE profit_total IS NOT NULL
       ORDER BY ss_username, ss_network, created_at DESC
     )
     SELECT COUNT(*) AS players,
            COUNT(*) FILTER (WHERE profit_total BETWEEN 500 AND 1000) AS near_1k,
            COUNT(*) FILTER (WHERE profit_total BETWEEN 7000 AND 10000) AS near_10k
     FROM latest`
  );
  console.log("\nLatest snapshot per (ss_username, ss_network):");
  console.log(ltSnap.rows[0]);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
