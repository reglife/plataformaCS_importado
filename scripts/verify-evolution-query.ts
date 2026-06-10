import { config } from "dotenv";
config();
import { getPlayergroupEvolutionData } from "../src/lib/ranking-db";

async function main() {
  const data = await getPlayergroupEvolutionData();
  console.log("last_sync_mensal:", data.last_sync_mensal);
  console.log("total rows:", data.rows.length);

  if (data.rows.length === 0) {
    console.error("FAIL: 0 rows — rodou setup + import?");
    process.exit(1);
  }

  const top = [...data.rows]
    .map((r) => ({
      nick: r.nickname,
      name: r.name,
      inscrito: r.inscription_at.slice(0, 10),
      profit_total:
        r.profit_since.LOW + r.profit_since.MEDIUM + r.profit_since.HIGH,
      entries_total:
        r.entries_since.LOW + r.entries_since.MEDIUM + r.entries_since.HIGH,
      cobertura: `${r.months_covered}/${r.months_expected}`,
      first_snap: r.first_snapshot_after_inscription?.slice(0, 10) ?? null,
    }))
    .sort((a, b) => b.profit_total - a.profit_total)
    .slice(0, 5);

  console.log("\nTop 5 por profit acumulado desde inscricao:");
  for (const r of top) console.log("  ", r);

  const withGap = data.rows.filter(
    (r) => r.months_covered < r.months_expected
  ).length;
  const noSnapshot = data.rows.filter((r) => r.months_covered === 0).length;
  console.log("\nCom gap (covered<expected):", withGap);
  console.log("Sem snapshot algum (covered=0):", noSnapshot);

  const sample = data.rows.find((r) => r.monthly_series.length >= 2);
  if (sample) {
    console.log("\nSerie mensal do exemplo", sample.nickname, ":");
    for (const m of sample.monthly_series.slice(0, 6)) {
      console.log(
        "  ",
        m.date,
        "profit:",
        m.profit.LOW + m.profit.MEDIUM + m.profit.HIGH,
        "entries:",
        m.entries.LOW + m.entries.MEDIUM + m.entries.HIGH
      );
    }
  }

  console.log("\nPASS");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
