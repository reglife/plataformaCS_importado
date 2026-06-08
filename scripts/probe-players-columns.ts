import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const r = await c.query<{ column_name: string; data_type: string }>(
    `SELECT column_name, data_type FROM information_schema.columns
     WHERE table_schema='public' AND table_name='players'
     ORDER BY ordinal_position`
  );
  console.log("Colunas atuais de players:");
  for (const row of r.rows) console.log(" -", row.column_name, "::", row.data_type);
})
  .then(() => process.exit(0))
  .catch((e) => { console.error(e.message); process.exit(1); });
