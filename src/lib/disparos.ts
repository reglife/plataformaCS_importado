// Agregação pura da semana. Não faz I/O — recebe as linhas diárias (já ordenadas
// por nome, dia asc) e agrupa por aluno. `import type` é apagado em runtime.
import type { ResumoDiarioComAluno } from "@/lib/aluno-db";

export type Sentimento = "ok" | "atencao" | "risco";

export interface LinhaSemana {
  aluno_id: string;
  nome: string | null;
  curseduca_id: string | null;
  sentimentoPior: Sentimento;
  diasAtivos: number;
  totalMensagens: number;
  assuntos: string[];
  dias: ResumoDiarioComAluno[];
}

export interface TotaisSemana {
  alunos: number;
  mensagens: number;
  risco: number;
  atencao: number;
}

const SEVERIDADE: Record<Sentimento, number> = { ok: 0, atencao: 1, risco: 2 };

/**
 * Agrupa as linhas diárias por aluno. Preserva a ordem de entrada (as linhas já
 * chegam ordenadas por nome, dia asc), então `dias` fica em ordem cronológica.
 */
export function agregarSemana(rows: ResumoDiarioComAluno[]): LinhaSemana[] {
  const porAluno = new Map<string, LinhaSemana>();
  for (const r of rows) {
    let linha = porAluno.get(r.aluno_id);
    if (!linha) {
      linha = {
        aluno_id: r.aluno_id,
        nome: r.nome,
        curseduca_id: r.curseduca_id,
        sentimentoPior: "ok",
        diasAtivos: 0,
        totalMensagens: 0,
        assuntos: [],
        dias: [],
      };
      porAluno.set(r.aluno_id, linha);
    }
    linha.dias.push(r);
    linha.diasAtivos += 1;
    linha.totalMensagens += r.qtd_mensagens ?? 0;
    if (SEVERIDADE[r.sentimento] > SEVERIDADE[linha.sentimentoPior]) {
      linha.sentimentoPior = r.sentimento;
    }
    if (r.assunto && !linha.assuntos.includes(r.assunto)) {
      linha.assuntos.push(r.assunto);
    }
  }
  return Array.from(porAluno.values());
}

/** Números-resumo do topo da página. */
export function totaisSemana(linhas: LinhaSemana[]): TotaisSemana {
  return {
    alunos: linhas.length,
    mensagens: linhas.reduce((s, l) => s + l.totalMensagens, 0),
    risco: linhas.filter((l) => l.sentimentoPior === "risco").length,
    atencao: linhas.filter((l) => l.sentimentoPior === "atencao").length,
  };
}
