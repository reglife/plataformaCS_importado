import assert from "node:assert/strict";
import { agregarSemana, totaisSemana } from "../src/lib/disparos";
import type { EvCheckinComAluno } from "../src/lib/ev-checkins";

function mk(p: Partial<EvCheckinComAluno>): EvCheckinComAluno {
  return {
    id: "x",
    semana: "2026-W27",
    status: "enviado",
    mensagem: null,
    relato: null,
    intencao: null,
    pct_jogos: null,
    pct_treinos: null,
    created_at: "2026-07-03T13:00:00Z",
    responded_at: null,
    ev_aluno_id: "1",
    nome: "Fernando",
    telefone: "555499456069@s.whatsapp.net",
    ...p,
  };
}

const rows: EvCheckinComAluno[] = [
  mk({ id: "1", ev_aluno_id: "1", status: "enviado", intencao: "INCENTIVO", pct_jogos: "60", pct_treinos: "40" }),
  mk({ id: "2", ev_aluno_id: "1", status: "respondido", intencao: "RETOMADA", relato: "ok" }),
  mk({ id: "3", ev_aluno_id: "1", status: "enviado", intencao: "INCENTIVO" }),
  mk({ id: "4", ev_aluno_id: "2", nome: "Ana", status: "pendente", intencao: "RETOMADA" }),
];

const linhas = agregarSemana(rows);
assert.equal(linhas.length, 2);

const fernando = linhas.find((l) => l.ev_aluno_id === "1");
assert.ok(fernando);
assert.equal(fernando.statusResumo, "respondido"); // rollup: respondido > enviado > pendente
assert.equal(fernando.totalCheckins, 3);
assert.deepEqual(fernando.intencoes, ["INCENTIVO", "RETOMADA"]); // distintas, ordem de aparição
assert.equal(fernando.pctJogos, "60"); // último não-nulo
assert.equal(fernando.pctTreinos, "40");
assert.equal(fernando.checkins.length, 3);

const ana = linhas.find((l) => l.ev_aluno_id === "2");
assert.ok(ana);
assert.equal(ana.statusResumo, "pendente");
assert.equal(ana.totalCheckins, 1);

assert.deepEqual(totaisSemana(linhas), {
  alunos: 2,
  enviados: 3, // 2 enviados + 1 respondido (respondido conta como enviado)
  respondidos: 1,
  pendentes: 1,
});

console.log("verify-disparos OK");
