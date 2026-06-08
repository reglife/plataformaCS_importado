import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const tables = await c.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name"
  );
  console.log("Tabelas:");
  for (const t of tables.rows) console.log(" -", t.table_name);

  console.log("\nColunas de cada tabela:");
  for (const t of tables.rows) {
    const cols = await c.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema='public' AND table_name=$1
       ORDER BY ordinal_position`,
      [t.table_name]
    );
    console.log(`\n[${t.table_name}]`);
    for (const col of cols.rows) console.log(`   ${col.column_name} :: ${col.data_type}`);
  }
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
