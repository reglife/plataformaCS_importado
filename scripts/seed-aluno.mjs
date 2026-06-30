import fs from "node:fs";
import pg from "pg";

const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });

async function main() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // limpa seeds anteriores (snapshots caem via on delete cascade)
    await client.query("delete from aluno where email like '%@teste.reglife'");

    // 1) Ana — Ativação, forms pendente (flag_forms_pendente)
    const ana = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, resgate_forms_toques, proximo_checkin_em)
       values
         ('Ana Souza (teste)', '5551990000001', 'ana@teste.reglife', 'CURS-1001',
          'ana_ss', 'SIM-1001',
          now() - interval '5 days', now() - interval '5 days', 'pendente',
          3, 1, 8, 1, 40.50, now() - interval '1 day',
          'eve', 1, (now() + interval '2 days')::date)
       returning id`
    );

    // 2) Bruno — Acompanhamento, em risco (flag_risco: volume baixo + profit negativo)
    const bruno = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status, forms_respondido_em, plano_gerado,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, responsavel_humano, ultimo_checkin_em, proximo_checkin_em)
       values
         ('Bruno Lima (teste)', '5551990000002', 'bruno@teste.reglife', 'CURS-1002',
          'bruno_ss', 'SIM-1002',
          now() - interval '40 days', now() - interval '39 days', 'respondido',
          now() - interval '38 days', true,
          2, 1, 10, 3, -150.00, now() - interval '2 days',
          'humano', 'Carla', now() - interval '6 days', (now() + interval '1 day')::date)
       returning id`
    );

    // 3) Carla — Consolidação, alto potencial (plano em dia + profit subindo vs snapshot)
    const carla = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status, forms_respondido_em, plano_gerado,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, ultimo_checkin_em, proximo_checkin_em)
       values
         ('Carla Dias (teste)', '5551990000003', 'carla@teste.reglife', 'CURS-1003',
          'carla_ss', 'SIM-1003',
          now() - interval '70 days', now() - interval '69 days', 'respondido',
          now() - interval '68 days', true,
          32, 6, 10, 8, 540.00, now() - interval '1 day',
          'ok', now() - interval '3 days', (now() + interval '7 days')::date)
       returning id`
    );

    const anaId = ana.rows[0].id;
    const brunoId = bruno.rows[0].id;
    const carlaId = carla.rows[0].id;

    // snapshots quinzenais (referencia = segundas) p/ alimentar o gráfico de evolução
    const snaps = [
      // Bruno: profit caindo
      [brunoId, "42 days", 8, 3, 1, 120.0],
      [brunoId, "28 days", 6, 2, 2, 40.0],
      [brunoId, "14 days", 4, 1, 3, -150.0],
      // Carla: evolução positiva (último snapshot < profit_recente atual => flag_alto_potencial)
      [carlaId, "56 days", 20, 3, 3, 150.0],
      [carlaId, "42 days", 24, 4, 5, 280.0],
      [carlaId, "28 days", 28, 5, 6, 380.0],
      [carlaId, "14 days", 30, 6, 7, 420.0],
      // Ana: 1 snapshot recente
      [anaId, "14 days", 2, 1, 0, 10.0],
    ];
    for (const [id, ago, volume, treinos, spots, profit] of snaps) {
      await client.query(
        `insert into aluno_snapshot_quinzenal
           (aluno_id, referencia, volume, volume_treinos, spots_concluidos, profit)
         values ($1, (date_trunc('week', now() - ($2)::interval))::date, $3, $4, $5, $6)
         on conflict (aluno_id, referencia) do nothing`,
        [id, ago, volume, treinos, spots, profit]
      );
    }

    await client.query("commit");
    console.log("Seed OK: 3 alunos de teste + snapshots inseridos.");
  } catch (e) {
    await client.query("rollback");
    console.error("Seed FALHOU:", e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
