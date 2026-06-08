import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const cnt = await c.query<{ total: string }>(
    "SELECT COUNT(*) AS total FROM sharkscope_monthly_stats"
  );
  console.log("Total rows:", cnt.rows[0].total);

  const dist = await c.query<{ subjects: string; networks: string }>(
    "SELECT COUNT(DISTINCT subject_value) AS subjects, COUNT(DISTINCT network) AS networks FROM sharkscope_monthly_stats"
  );
  console.log("Distinct subjects:", dist.rows[0].subjects);
  console.log("Distinct networks:", dist.rows[0].networks);

  const sample = await c.query(
    `SELECT subject_value, network, year, month, profit, entries, avg_roi, source
     FROM sharkscope_monthly_stats
     ORDER BY year DESC, month DESC
     LIMIT 8`
  );
  console.log("\nSample (most recent):");
  for (const r of sample.rows) console.log("  ", r);

  const sums = await c.query<{
    subject_value: string;
    network: string;
    lifetime_profit: string;
    months: string;
    last_year: number;
    last_month: number;
  }>(
    `SELECT subject_value, network,
            SUM(profit)::text AS lifetime_profit,
            COUNT(*)::text AS months,
            MAX(year * 100 + month) AS last_yyyymm
     FROM sharkscope_monthly_stats
     GROUP BY subject_value, network
     ORDER BY SUM(profit) DESC
     LIMIT 15`
  );
  console.log("\nTop 15 lifetime profit:");
  for (const r of sums.rows) console.log("  ", r);

  const ranges = await c.query<{
    near_1k: string;
    near_10k: string;
  }>(
    `WITH lifetime AS (
       SELECT subject_value, network, SUM(profit) AS p
       FROM sharkscope_monthly_stats
       GROUP BY subject_value, network
     )
     SELECT
       (SELECT COUNT(*) FROM lifetime WHERE p BETWEEN 500 AND 1000)::text AS near_1k,
       (SELECT COUNT(*) FROM lifetime WHERE p BETWEEN 7000 AND 10000)::text AS near_10k`
  );
  console.log("\nHeuristic counts (lifetime sum):");
  console.log("  500-1000:", ranges.rows[0].near_1k);
  console.log("  7000-10000:", ranges.rows[0].near_10k);

  // Check if subject_value maps to player nickname/playergroup or to actual nicks
  const sampleSubjects = await c.query<{ subject_value: string }>(
    "SELECT DISTINCT subject_value FROM sharkscope_monthly_stats LIMIT 10"
  );
  console.log("\nSample subject_values:");
  for (const r of sampleSubjects.rows) console.log("  ", r.subject_value);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
