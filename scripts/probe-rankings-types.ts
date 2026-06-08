import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const types = await c.query(
    "SELECT DISTINCT ranking_type FROM rankings ORDER BY ranking_type"
  );
  console.log("ranking_types:", types.rows);

  const classes = await c.query(
    "SELECT DISTINCT buyin_class FROM rankings ORDER BY buyin_class"
  );
  console.log("buyin_classes:", classes.rows);

  const dates = await c.query<{ date: string; n: string }>(
    `SELECT TO_CHAR(date, 'YYYY-MM-DD') AS date, COUNT(*)::text AS n
     FROM rankings
     GROUP BY date
     ORDER BY date DESC
     LIMIT 5`
  );
  console.log("Latest dates:", dates.rows);

  // Aggregate profit per player at the latest date
  const agg = await c.query<{
    player_id: number;
    name: string | null;
    nickname: string | null;
    profit_sum: string;
    classes_present: string;
  }>(
    `WITH latest_date AS (
       SELECT MAX(date) AS d FROM rankings WHERE ranking_type = 'semestral'
     ),
     extracted AS (
       SELECT r.player_id,
              r.buyin_class,
              (
                SELECT COALESCE(NULLIF((s->>'$'), ''), '0')::numeric
                FROM jsonb_array_elements((r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic') AS s
                WHERE s->>'@id' = 'Profit'
                LIMIT 1
              ) AS profit
       FROM rankings r
       WHERE r.ranking_type = 'semestral'
         AND r.date = (SELECT d FROM latest_date)
     )
     SELECT e.player_id,
            p.name,
            p.nickname,
            SUM(e.profit)::text AS profit_sum,
            STRING_AGG(DISTINCT e.buyin_class::text, ',') AS classes_present
     FROM extracted e
     LEFT JOIN players p ON p.id = e.player_id
     GROUP BY e.player_id, p.name, p.nickname
     ORDER BY SUM(e.profit) DESC NULLS LAST
     LIMIT 15`
  );
  console.log("\nTop 15 jogadores por profit (semestral, latest date, SOMA de LOW+MID+HIGH):");
  for (const r of agg.rows) console.log("  ", r);

  // Range counts
  const ranges = await c.query<{ near_1k: string; near_10k: string; over_10k: string }>(
    `WITH latest_date AS (
       SELECT MAX(date) AS d FROM rankings WHERE ranking_type = 'semestral'
     ),
     extracted AS (
       SELECT r.player_id,
              (
                SELECT COALESCE(NULLIF((s->>'$'), ''), '0')::numeric
                FROM jsonb_array_elements((r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic') AS s
                WHERE s->>'@id' = 'Profit'
                LIMIT 1
              ) AS profit
       FROM rankings r
       WHERE r.ranking_type = 'semestral'
         AND r.date = (SELECT d FROM latest_date)
     ),
     sums AS (
       SELECT player_id, SUM(profit) AS p FROM extracted GROUP BY player_id
     )
     SELECT
       COUNT(*) FILTER (WHERE p BETWEEN 500 AND 1000)::text AS near_1k,
       COUNT(*) FILTER (WHERE p BETWEEN 7000 AND 10000)::text AS near_10k,
       COUNT(*) FILTER (WHERE p >= 10000)::text AS over_10k
     FROM sums`
  );
  console.log("\nProfit ranges (semestral, soma classes):");
  console.log("  500-1000:", ranges.rows[0].near_1k);
  console.log("  7000-10000:", ranges.rows[0].near_10k);
  console.log("  >=10000:", ranges.rows[0].over_10k);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
