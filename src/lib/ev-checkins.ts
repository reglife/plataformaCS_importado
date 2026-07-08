import { withRankingClient } from "@/lib/ranking-db";

export type EvStatus = "pendente" | "enviado" | "respondido";

/** Só os dígitos de um telefone (mesma regra do waLink). "" se vazio/nulo. */
export function soDigitos(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

export interface EvCheckin {
  id: string; // bigint -> ::text
  semana: string; // "2026-W27"
  status: EvStatus;
  mensagem: string | null;
  relato: string | null;
  intencao: string | null;
  pct_jogos: string | null;
  pct_treinos: string | null;
  created_at: string; // ::text
  responded_at: string | null;
}

export interface EvCheckinComAluno extends EvCheckin {
  ev_aluno_id: string; // EV_registro_alunos.id (bigint -> ::text)
  nome: string | null;
  telefone: string | null;
}

// bigint/timestamptz vêm como ::text (string). `EV_registro_alunos` tem aspas por causa
// do maiúsculo. relato/mensagem/pct_* já são text nullable.
const CHECKIN_COLS = `
  r.id::text            as id,
  r.semana              as semana,
  r.status              as status,
  r.mensagem            as mensagem,
  r.relato              as relato,
  r.intencao            as intencao,
  r.pct_jogos           as pct_jogos,
  r.pct_treinos         as pct_treinos,
  r.created_at::text    as created_at,
  r.responded_at::text  as responded_at
`;

/**
 * Todos os check-ins do EV numa semana ISO (ex.: "2026-W27"), com nome/telefone do
 * aluno. Achatados e ordenados por nome e created_at asc; a agregação por aluno é feita
 * em src/lib/disparos.ts.
 */
export async function getEvCheckinsDaSemana(
  semanaKey: string
): Promise<EvCheckinComAluno[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<EvCheckinComAluno>(
      `select
         ${CHECKIN_COLS},
         r.aluno_id::text as ev_aluno_id,
         e.nome           as nome,
         e.telefone       as telefone
       from ev_checkins r
       join "EV_registro_alunos" e on e.id = r.aluno_id
       where r.semana = $1
       order by e.nome asc nulls last, r.created_at asc`,
      [semanaKey]
    );
    return res.rows;
  });
}

/**
 * Todos os check-ins do EV num mês calendário, filtrados pela data do check-in
 * (`created_at` no fuso America/São_Paulo) entre `inicio` e `fim` ("YYYY-MM-DD",
 * inclusivos). Mesmo shape e ordenação de `getEvCheckinsDaSemana`; a agregação por
 * aluno é feita em src/lib/disparos.ts.
 */
export async function getEvCheckinsDoMes(
  inicio: string,
  fim: string
): Promise<EvCheckinComAluno[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<EvCheckinComAluno>(
      `select
         ${CHECKIN_COLS},
         r.aluno_id::text as ev_aluno_id,
         e.nome           as nome,
         e.telefone       as telefone
       from ev_checkins r
       join "EV_registro_alunos" e on e.id = r.aluno_id
       where (r.created_at at time zone 'America/Sao_Paulo')::date
             between $1::date and $2::date
       order by e.nome asc nulls last, r.created_at asc`,
      [inicio, fim]
    );
    return res.rows;
  });
}

/**
 * Check-ins do EV de um aluno, resolvido pelo telefone (dígitos ↔ dígitos).
 * Mais recentes primeiro. Retorna [] se o telefone for vazio.
 */
export async function getEvCheckinsPorTelefone(
  phone: string | null
): Promise<EvCheckin[]> {
  const digitos = soDigitos(phone);
  if (!digitos) return [];
  return withRankingClient(async (client) => {
    const res = await client.query<EvCheckin>(
      `select ${CHECKIN_COLS}
       from ev_checkins r
       join "EV_registro_alunos" e on e.id = r.aluno_id
       where regexp_replace(coalesce(e.telefone, ''), '\\D', '', 'g') = $1
       order by r.semana desc, r.created_at desc`,
      [digitos]
    );
    return res.rows;
  });
}
