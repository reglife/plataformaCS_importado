import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

async function main() {
  await withRankingClient(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS playergroup_inscriptions (
        nickname        text PRIMARY KEY,
        name            text,
        inscription_at  timestamptz NOT NULL,
        email           text,
        commitment      smallint,
        raw_row         jsonb,
        updated_at      timestamptz NOT NULL DEFAULT now()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS ix_pg_insc_inscription_at
        ON playergroup_inscriptions(inscription_at);
    `);
    const res = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM playergroup_inscriptions"
    );
    console.log("playergroup_inscriptions OK — linhas atuais:", res.rows[0].count);
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
