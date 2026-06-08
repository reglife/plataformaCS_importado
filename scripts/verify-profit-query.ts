import { config } from "dotenv";
config();
import { getProfitMonitorData } from "../src/lib/ranking-db";

async function main() {
  const data = await getProfitMonitorData();
  console.log("last_sync_semestral:", data.last_sync_semestral);
  console.log("last_sync_mensal:", data.last_sync_mensal);
  console.log("total rows:", data.rows.length);

  const top = [...data.rows]
    .map((r) => ({
      pid: r.player_id,
      name: r.name,
      nick: r.nickname,
      sem_total: r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH,
      sem: r.semestral,
      men_total: r.mensal.LOW + r.mensal.MEDIUM + r.mensal.HIGH,
    }))
    .sort((a, b) => b.sem_total - a.sem_total)
    .slice(0, 5);

  console.log("\nTop 5 por profit semestral total:");
  for (const r of top) console.log("  ", r);

  const near1k = data.rows.filter((r) => {
    const t = r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH;
    return t >= 500 && t <= 1000;
  }).length;
  const near10k = data.rows.filter((r) => {
    const t = r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH;
    return t >= 7000 && t <= 10000;
  }).length;

  console.log("\nNear 1k (500-1000):", near1k);
  console.log("Near 10k (7000-10000):", near10k);

  if (data.rows.length === 0) {
    console.error("FAIL: no rows returned");
    process.exit(1);
  }
  console.log("\nPASS");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
