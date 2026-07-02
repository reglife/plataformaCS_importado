import { withRankingClient } from "@/lib/ranking-db";

export interface AlunoEstado {
  id: string;
  nome: string | null;
  whatsapp: string | null;
  email: string | null;
  curseduca_id: string | null;
  sharkscope_nick: string | null;
  reglifesim_id: string | null;
  data_compra: string | null;
  data_ingresso: string | null;
  forms_status: string;
  forms_respondido_em: string | null;
  plano_gerado: boolean;
  volume_recente: number | null;
  volume_treinos: number | null;
  spots_total: number | null;
  spots_concluidos: number | null;
  profit_recente: number | null;
  sinais_atualizado_em: string | null;
  status_atendimento: string;
  responsavel_humano: string | null;
  resgate_forms_toques: number;
  ultimo_resgate_em: string | null;
  ultimo_checkin_em: string | null;
  proximo_checkin_em: string | null;
  created_at: string;
  updated_at: string;
  dias_desde_compra: number | null;
  fase: string;
  fase_auto: string;
  fase_override: string | null;
  pct_plano: number | null;
  flag_forms_pendente: boolean;
  flag_risco: boolean;
  flag_alto_potencial: boolean;
}

export interface AlunoSnapshot {
  id: string;
  aluno_id: string;
  referencia: string;
  volume: number | null;
  volume_treinos: number | null;
  spots_concluidos: number | null;
  profit: number | null;
  created_at: string;
}

// numeric -> ::float8 (chega como number); date/timestamptz -> ::text (chega como string)
const ALUNO_ESTADO_SELECT = `
  select
    id, nome, whatsapp, email,
    curseduca_id, sharkscope_nick, reglifesim_id,
    data_compra::text          as data_compra,
    data_ingresso::text        as data_ingresso,
    forms_status,
    forms_respondido_em::text  as forms_respondido_em,
    plano_gerado,
    volume_recente, volume_treinos, spots_total, spots_concluidos,
    profit_recente::float8     as profit_recente,
    sinais_atualizado_em::text as sinais_atualizado_em,
    status_atendimento, responsavel_humano,
    resgate_forms_toques,
    ultimo_resgate_em::text    as ultimo_resgate_em,
    ultimo_checkin_em::text    as ultimo_checkin_em,
    proximo_checkin_em::text   as proximo_checkin_em,
    created_at::text           as created_at,
    updated_at::text           as updated_at,
    dias_desde_compra,
    fase,
    fase_auto,
    fase_override,
    pct_plano::float8          as pct_plano,
    flag_forms_pendente, flag_risco, flag_alto_potencial
  from vw_aluno_estado
`;

export async function listAlunoEstado(): Promise<AlunoEstado[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} order by nome nulls last`
    );
    return res.rows;
  });
}

export async function getAlunoEstado(id: string): Promise<AlunoEstado | null> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} where id = $1`,
      [id]
    );
    return res.rows[0] ?? null;
  });
}

export async function getAlunoByCurseduca(
  cursEducaId: string | null
): Promise<AlunoEstado | null> {
  if (!cursEducaId) return null;
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} where curseduca_id = $1 limit 1`,
      [cursEducaId]
    );
    return res.rows[0] ?? null;
  });
}

export async function getAlunoSnapshots(id: string): Promise<AlunoSnapshot[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoSnapshot>(
      `select
         id, aluno_id,
         referencia::text as referencia,
         volume, volume_treinos, spots_concluidos,
         profit::float8   as profit,
         created_at::text as created_at
       from aluno_snapshot_quinzenal
       where aluno_id = $1
       order by referencia asc`,
      [id]
    );
    return res.rows;
  });
}

// Colunas que o front pode escrever na ficha (Supabase). Tudo fora disso é ignorado.
const ALUNO_EDITABLE = new Set([
  "nome", "whatsapp", "email",
  "data_compra", "data_ingresso",
  "sharkscope_nick", "reglifesim_id",
  "status_atendimento", "responsavel_humano",
  "forms_status", "fase_override",
]);

export async function upsertAluno(
  cursEducaId: string,
  patch: Record<string, string | null>
): Promise<{ id: string }> {
  const cols: string[] = [];
  const vals: (string | null)[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (ALUNO_EDITABLE.has(k)) {
      cols.push(k);
      vals.push(v === "" ? null : v);
    }
  }
  return withRankingClient(async (client) => {
    if (cols.length === 0) {
      const r = await client.query<{ id: string }>(
        `insert into aluno (curseduca_id) values ($1)
         on conflict (curseduca_id) do update set updated_at = now()
         returning id`,
        [cursEducaId]
      );
      return r.rows[0];
    }
    const insertCols = ["curseduca_id", ...cols];
    const insertParams = insertCols.map((_, i) => `$${i + 1}`);
    const updateSet = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
    const r = await client.query<{ id: string }>(
      `insert into aluno (${insertCols.join(", ")})
       values (${insertParams.join(", ")})
       on conflict (curseduca_id) do update set ${updateSet}, updated_at = now()
       returning id`,
      [cursEducaId, ...vals]
    );
    return r.rows[0];
  });
}

export interface AlunoResumoDiario {
  id: string;
  dia: string;            // date -> ::text (ex.: "2026-07-01")
  resumo: string;
  sentimento: "ok" | "atencao" | "risco";
  assunto: string | null;
  qtd_mensagens: number | null;
  created_at: string;
  updated_at: string;
}

/**
 * Lista os resumos diários do EV pra um aluno (mais recentes primeiro, até 30 dias).
 * date/timestamptz vêm como ::text (string).
 */
export async function getAlunoResumosDiarios(
  alunoId: string
): Promise<AlunoResumoDiario[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoResumoDiario>(
      `select
         id,
         dia::text          as dia,
         resumo,
         sentimento,
         assunto,
         qtd_mensagens,
         created_at::text   as created_at,
         updated_at::text   as updated_at
       from aluno_resumo_diario
       where aluno_id = $1
       order by dia desc
       limit 30`,
      [alunoId]
    );
    return res.rows;
  });
}

export interface ResumoDiarioComAluno {
  id: string;
  aluno_id: string;
  nome: string | null;
  curseduca_id: string | null;
  dia: string; // date -> ::text
  resumo: string;
  sentimento: "ok" | "atencao" | "risco";
  assunto: string | null;
  qtd_mensagens: number | null;
}

/**
 * Todas as linhas de aluno_resumo_diario no intervalo [inicio, fim] (inclusive),
 * com nome/curseduca_id do aluno, achatadas e ordenadas por nome e dia asc.
 * inicio/fim = "YYYY-MM-DD". A agregação por aluno é feita fora (src/lib/disparos.ts).
 */
export async function getResumosDaSemana(
  inicio: string,
  fim: string
): Promise<ResumoDiarioComAluno[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<ResumoDiarioComAluno>(
      `select
         r.id,
         r.aluno_id,
         a.nome,
         a.curseduca_id,
         r.dia::text          as dia,
         r.resumo,
         r.sentimento,
         r.assunto,
         r.qtd_mensagens
       from aluno_resumo_diario r
       join aluno a on a.id = r.aluno_id
       where r.dia >= $1 and r.dia <= $2
       order by a.nome nulls last, r.dia asc`,
      [inicio, fim]
    );
    return res.rows;
  });
}
