import { aggregateDaily, kpiFromEvents, toLocalDateString } from "@/lib/transitions";

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`FALHOU: ${msg}`);
  }
}

const from = new Date("2026-05-30T03:00:00Z"); // 00:00 em Sao Paulo
const to   = new Date("2026-06-02T03:00:00Z");

// Cenarios:
// - Aluno A: 5 matriculas com expiresAt=30/05 (todas detectadas pelo sync em 02/06).
//   Devem aparecer em 30/05 (effectiveDate = expiresAtBefore), nao em 02/06.
// - Aluno B renova em 30/05 (changedAt=30/05). EXPIRED->ACTIVE usa changedAt.
// - Aluno A renova em 31/05.
// - Aluno C cancela em 01/06.
// - Aluno A reativa de cancelado em 01/06 (evento UTC=02:00Z 02/06 -> 23:00 SP 01/06).
// - Aluno B: matricula com expiresAt=02/06 (detectada em 02/06) E renova em 02/06.
const events = [
  // Aluno A: 5 matriculas expirando em 30/05 (expiresAtBefore), mas sync detectou em 02/06 (changedAt).
  // Devem ir pro bucket 30/05 via expiresAtBefore, nao 02/06.
  { changedAt: new Date("2026-06-02T15:00:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-06-02T15:01:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-06-02T15:02:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-06-02T15:03:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-06-02T15:04:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  // Aluno B renova em 30/05 (changedAt). EXPIRED->ACTIVE -> usa changedAt.
  { changedAt: new Date("2026-05-30T18:00:00Z"), expiresAtBefore: new Date("2025-05-30T03:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "B", studentId: "alunoB" },
  // Aluno A renova em 31/05
  { changedAt: new Date("2026-05-31T10:00:00Z"), expiresAtBefore: new Date("2026-05-30T03:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "A", studentId: "alunoA" },
  // Aluno C cancela em 01/06
  { changedAt: new Date("2026-06-01T12:00:00Z"), expiresAtBefore: null, fromStatus: "ACTIVE",  toStatus: "CANCELLED", memberGroup: "B", studentId: "alunoC" },
  // Aluno A reativa de cancelado: changedAt UTC 02:00Z 02/06 == 23:00 SP 01/06
  { changedAt: new Date("2026-06-02T01:00:00Z"), expiresAtBefore: null, fromStatus: "CANCELLED", toStatus: "ACTIVE",  memberGroup: "A", studentId: "alunoA" },
  // Aluno B: matricula com expiresAt=02/06, sync detectou em 02/06 (mesmo dia) E renova no mesmo dia
  { changedAt: new Date("2026-06-02T15:00:00Z"), expiresAtBefore: new Date("2026-06-02T03:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "B", studentId: "alunoB" },
  { changedAt: new Date("2026-06-02T16:00:00Z"), expiresAtBefore: new Date("2026-06-02T03:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "B", studentId: "alunoB" },
];

const daily = aggregateDaily(events, from, to);
console.log(JSON.stringify(daily, null, 2));

assert(daily.length === 4, `esperava 4 dias, veio ${daily.length}`);

// 30/05: aluno A expira (effectiveDate via expiresAtBefore, 5 matriculas -> 1 aluno), aluno B renova
const may30 = daily.find((d) => d.date === "2026-05-30")!;
assert(may30.expired === 1, `30/05 expired esperado 1 (aluno A via expiresAtBefore, 5 matriculas), veio ${may30.expired}`);
assert(may30.renewed === 1, `30/05 renewed esperado 1 (aluno B), veio ${may30.renewed}`);

// 31/05: aluno A renova
const may31 = daily.find((d) => d.date === "2026-05-31")!;
assert(may31.expired === 0 && may31.renewed === 1, "31/05 errado");

// 01/06: aluno C cancela; aluno A reativa de cancelado
const jun01 = daily.find((d) => d.date === "2026-06-01")!;
assert(jun01.cancelled === 1, `01/06 cancelled esperado 1, veio ${jun01.cancelled}`);
assert(jun01.reactivatedFromCancelled === 1, `01/06 reactivatedFromCancelled esperado 1, veio ${jun01.reactivatedFromCancelled}`);

// 02/06: aluno B expira E renova nesse dia
const jun02 = daily.find((d) => d.date === "2026-06-02")!;
assert(jun02.expired === 1, `02/06 expired esperado 1 (B), veio ${jun02.expired}`);
assert(jun02.renewed === 1, `02/06 renewed esperado 1 (B), veio ${jun02.renewed}`);
// Crucial: 02/06 NAO deve ter contagem das matriculas do aluno A (que tem changedAt=02/06 mas expiresAtBefore=30/05)
// Se eu somasse pelo changedAt erradamente, jun02.expired seria 2 (A + B). Sendo 1, prova que usa effectiveDate.

// KPIs sobre o range (30/05 -> 02/06): alunos unicos por effectiveDate
const kpiAll = kpiFromEvents(events, "2026-05-30", "2026-06-02");
assert(kpiAll.expired === 2, `kpi range expired esperado 2 (A em 30/05, B em 02/06), veio ${kpiAll.expired}`);
assert(kpiAll.renewed === 2, `kpi range renewed esperado 2 (A,B distintos), veio ${kpiAll.renewed}`);

// KPI so de 02/06 (1 dia): apenas B (que tanto expirou quanto renovou em 02/06)
const kpiToday = kpiFromEvents(events, "2026-06-02", "2026-06-02");
assert(kpiToday.expired === 1, `kpi 02/06 expired esperado 1 (so B, A nao conta pois expirou em 30/05), veio ${kpiToday.expired}`);
assert(kpiToday.renewed === 1, `kpi 02/06 renewed esperado 1 (B), veio ${kpiToday.renewed}`);

console.log("toLocalDateString sanity:", toLocalDateString(new Date("2026-06-02T02:00:00Z")));
console.log("OK");
