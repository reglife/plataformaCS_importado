import assert from "node:assert/strict";
import { agregarSemana, totaisSemana } from "../src/lib/disparos";
import type { ResumoDiarioComAluno } from "../src/lib/aluno-db";

const rows: ResumoDiarioComAluno[] = [
  { id: "1", aluno_id: "a1", nome: "Ana", curseduca_id: "c1", dia: "2026-06-29", resumo: "oi", sentimento: "ok", assunto: "spots", qtd_mensagens: 3 },
  { id: "2", aluno_id: "a1", nome: "Ana", curseduca_id: "c1", dia: "2026-06-30", resumo: "acesso", sentimento: "risco", assunto: "acesso", qtd_mensagens: 2 },
  { id: "3", aluno_id: "a2", nome: "Bruno", curseduca_id: null, dia: "2026-06-29", resumo: "duvida", sentimento: "atencao", assunto: "spots", qtd_mensagens: 1 },
];

const linhas = agregarSemana(rows);
assert.equal(linhas.length, 2);

const ana = linhas.find((l) => l.aluno_id === "a1");
assert.ok(ana);
assert.equal(ana.sentimentoPior, "risco");
assert.equal(ana.diasAtivos, 2);
assert.equal(ana.totalMensagens, 5);
assert.deepEqual(ana.assuntos, ["spots", "acesso"]);
assert.equal(ana.dias.length, 2);

assert.deepEqual(totaisSemana(linhas), {
  alunos: 2,
  mensagens: 6,
  risco: 1,
  atencao: 1,
});

console.log("verify-disparos OK");
