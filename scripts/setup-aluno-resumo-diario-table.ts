import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

async function main() {
  await withRankingClient(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS aluno_resumo_diario (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        aluno_id       uuid NOT NULL REFERENCES aluno(id) ON DELETE CASCADE,
        dia            date NOT NULL,
        resumo         text NOT NULL,
        sentimento     text NOT NULL DEFAULT 'ok'
                         CHECK (sentimento IN ('ok','atencao','risco')),
        assunto        text,
        qtd_mensagens  int DEFAULT 0,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now(),
        UNIQUE (aluno_id, dia)
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_aluno_resumo_diario_aluno
        ON aluno_resumo_diario (aluno_id, dia DESC);
    `);
    const res = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM aluno_resumo_diario"
    );
    console.log("aluno_resumo_diario OK — linhas atuais:", res.rows[0].count);
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
