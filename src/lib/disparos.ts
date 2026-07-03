// Agregação pura da semana. Não faz I/O — recebe os check-ins do EV (já ordenados por
// nome, created_at asc) e agrupa por aluno. `import type` é apagado em runtime.
import type { EvCheckinComAluno, EvStatus } from "@/lib/ev-checkins";

export interface LinhaSemana {
  ev_aluno_id: string;
  nome: string | null;
  telefone: string | null;
  statusResumo: EvStatus; // rollup: respondido > enviado > pendente
  totalCheckins: number;
  intencoes: string[]; // distintas, na ordem de aparição
  pctJogos: string | null; // último não-nulo da semana
  pctTreinos: string | null; // último não-nulo da semana
  checkins: EvCheckinComAluno[];
}

export interface TotaisSemana {
  alunos: number;
  enviados: number; // status enviado OU respondido (foi disparado)
  respondidos: number; // status respondido
  pendentes: number; // status pendente
}

const SEVERIDADE_STATUS: Record<EvStatus, number> = {
  pendente: 0,
  enviado: 1,
  respondido: 2,
};

/**
 * Agrupa os check-ins por aluno. Preserva a ordem de entrada (as linhas já chegam
 * ordenadas por nome, created_at asc), então `checkins` fica em ordem cronológica.
 */
export function agregarSemana(rows: EvCheckinComAluno[]): LinhaSemana[] {
  const porAluno = new Map<string, LinhaSemana>();
  for (const r of rows) {
    let linha = porAluno.get(r.ev_aluno_id);
    if (!linha) {
      linha = {
        ev_aluno_id: r.ev_aluno_id,
        nome: r.nome,
        telefone: r.telefone,
        statusResumo: "pendente",
        totalCheckins: 0,
        intencoes: [],
        pctJogos: null,
        pctTreinos: null,
        checkins: [],
      };
      porAluno.set(r.ev_aluno_id, linha);
    }
    linha.checkins.push(r);
    linha.totalCheckins += 1;
    if (SEVERIDADE_STATUS[r.status] > SEVERIDADE_STATUS[linha.statusResumo]) {
      linha.statusResumo = r.status;
    }
    if (r.intencao && !linha.intencoes.includes(r.intencao)) {
      linha.intencoes.push(r.intencao);
    }
    // Último não-nulo da semana (linhas em ordem cronológica asc).
    if (r.pct_jogos != null) linha.pctJogos = r.pct_jogos;
    if (r.pct_treinos != null) linha.pctTreinos = r.pct_treinos;
  }
  return Array.from(porAluno.values());
}

/** Números-resumo do topo da página. */
export function totaisSemana(linhas: LinhaSemana[]): TotaisSemana {
  let enviados = 0;
  let respondidos = 0;
  let pendentes = 0;
  for (const l of linhas) {
    for (const c of l.checkins) {
      if (c.status === "respondido") {
        respondidos += 1;
        enviados += 1;
      } else if (c.status === "enviado") {
        enviados += 1;
      } else {
        pendentes += 1;
      }
    }
  }
  return { alunos: linhas.length, enviados, respondidos, pendentes };
}
