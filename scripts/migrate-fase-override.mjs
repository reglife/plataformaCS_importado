import fs from "node:fs";
import pg from "pg";

const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });

const VIEW_SQL = `
create view vw_aluno_estado as
with ultimo_snap as (
  select distinct on (aluno_id)
         aluno_id, volume, volume_treinos, spots_concluidos, profit, referencia
  from aluno_snapshot_quinzenal
  order by aluno_id, referencia desc
),
calc as (
  select
    a.id, a.nome, a.whatsapp, a.email,
    a.curseduca_id, a.sharkscope_nick, a.reglifesim_id,
    a.data_compra, a.data_ingresso,
    a.forms_status, a.forms_respondido_em, a.plano_gerado,
    a.volume_recente, a.volume_treinos, a.spots_total, a.spots_concluidos,
    a.profit_recente, a.sinais_atualizado_em,
    a.status_atendimento, a.responsavel_humano, a.resgate_forms_toques,
    a.ultimo_resgate_em, a.ultimo_checkin_em, a.proximo_checkin_em,
    a.created_at, a.updated_at,
    a.fase_override,
    (now()::date - a.data_compra::date) as dias_desde_compra,
    case
      when a.data_compra is null then 'sem_data'
      when (now()::date - a.data_compra::date) between 0  and 7  then 'ativacao'
      when (now()::date - a.data_compra::date) between 8  and 30 then 'rotina'
      when (now()::date - a.data_compra::date) between 31 and 60 then 'acompanhamento'
      when (now()::date - a.data_compra::date) between 61 and 90 then 'consolidacao'
      else 'pos_onboarding'
    end as fase_auto,
    case when coalesce(a.spots_total,0) > 0
         then round(100.0 * a.spots_concluidos / a.spots_total, 1)
         else null end as pct_plano,
    (a.forms_status = 'pendente'
       and (now()::date - coalesce(a.data_compra::date, now()::date)) >= 4) as flag_forms_pendente,
    (coalesce(a.volume_recente,0) < 5
       or coalesce(a.profit_recente,0) < 0
       or coalesce(a.volume_treinos,0) < 2) as flag_risco,
    (coalesce(a.spots_concluidos,0) >= coalesce(a.spots_total,1) * 0.70
       and s.profit is not null
       and coalesce(a.profit_recente,0) > s.profit
       and coalesce(a.volume_recente,0) >= coalesce(s.volume,0)) as flag_alto_potencial
  from aluno a
  left join ultimo_snap s on s.aluno_id = a.id
)
select
  calc.*,
  coalesce(calc.fase_override, calc.fase_auto) as fase
from calc;
`;

async function main() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`
      alter table aluno
        add column if not exists fase_override text
        check (fase_override in ('ativacao','rotina','acompanhamento','consolidacao','pos_onboarding'))
    `);
    await client.query(`create unique index if not exists uq_aluno_curseduca on aluno (curseduca_id)`);
    await client.query(`drop view if exists vw_aluno_estado`);
    await client.query(VIEW_SQL);
    await client.query("commit");
    console.log("Migração OK: fase_override + uq_aluno_curseduca + view recriada.");
  } catch (e) {
    await client.query("rollback");
    console.error("Migração FALHOU:", e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
