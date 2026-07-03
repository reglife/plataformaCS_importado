/**
 * Verifica o caminho de dados do Modo Carreira ao vivo:
 * fetchCareerStats -> upsertCareerStat -> getCareerStats.
 * Uso: npx tsx scripts/probe-career-flow.ts [nick1] [nick2 ...]
 */
import { config } from "dotenv";
config();
import { fetchCareerStats } from "../src/services/sharkscope-career";
import {
  getInscriptionDates,
  upsertCareerStat,
  getCareerStats,
} from "../src/lib/ranking-db";

async function main() {
  const nicks =
    process.argv.slice(2).length > 0
      ? process.argv.slice(2)
      : ["nelson_ribeiro83-COM", "diogonlima-COM"];
  const insc = await getInscriptionDates(nicks);
  const today = new Date().toISOString().slice(0, 10);
  const toDate = new Date(`${today}T00:00:00Z`);

  for (const nick of nicks) {
    const from = insc.get(nick);
    if (!from) {
      console.log(`\n${nick}: sem inscription_at cadastrada`);
      continue;
    }
    const fromDate = new Date(`${from.slice(0, 10)}T00:00:00Z`);
    const res = await fetchCareerStats(nick, fromDate, toDate);
    console.log(`\n${nick}  (inscrito ${from.slice(0, 10)} -> ${today})`);
    if (res.ok) {
      console.log(`  OK  Profit=${res.profit}  Torneios=${res.tournaments}`);
      await upsertCareerStat({
        nickname: nick,
        profit: res.profit,
        tournaments: res.tournaments,
        range_from: from.slice(0, 10),
        range_to: today,
        raw_stats: res.raw,
        status: "ok",
        error: null,
      });
    } else {
      console.log(`  ERRO status=${res.status}: ${res.error}`);
      await upsertCareerStat({
        nickname: nick,
        profit: null,
        tournaments: null,
        range_from: from.slice(0, 10),
        range_to: today,
        raw_stats: null,
        status: "error",
        error: res.error,
      });
    }
  }

  const data = await getCareerStats();
  const shown = data.rows.filter((r) => nicks.includes(r.nickname));
  console.log("\n=== getCareerStats (linhas dos nicks testados) ===");
  for (const r of shown) {
    console.log(
      `  ${r.nickname}: status=${r.fetch_status} profit=${r.profit} torneios=${r.tournaments} range=${r.range_from}..${r.range_to} fetched=${r.fetched_at}`
    );
  }
  console.log(`\ntotal de linhas em getCareerStats: ${data.rows.length}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERRO:", e?.message ?? e);
    process.exit(1);
  });
