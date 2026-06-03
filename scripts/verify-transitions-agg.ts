import { aggregateDaily, kpiFromEvents, toLocalDateString } from "@/lib/transitions";

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`FALHOU: ${msg}`);
  }
}

const from = new Date("2026-05-30T03:00:00Z"); // 00:00 em Sao Paulo
const to   = new Date("2026-06-02T03:00:00Z");

// Cenario chave: aluno A tem 5 matriculas expirando no mesmo dia (30/05).
// Deve contar como 1 aluno expirado naquele dia, nao 5.
// Aluno B renova no mesmo dia 30/05. Aluno A renova em 31/05.
// Aluno C cancela em 01/06. Aluno A reativa de cancelado em 01/06.
// Aluno B tem matricula expirando E renovando em 02/06 (deve contar nas duas colunas).
const events = [
  // Aluno A: 5 matriculas expirando em 30/05 (mesma pessoa, contagem unica)
  { changedAt: new Date("2026-05-30T15:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-05-30T15:01:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-05-30T15:02:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-05-30T15:03:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  { changedAt: new Date("2026-05-30T15:04:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A", studentId: "alunoA" },
  // Aluno B renova em 30/05 (1 matricula)
  { changedAt: new Date("2026-05-30T18:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "B", studentId: "alunoB" },
  // Aluno A renova em 31/05
  { changedAt: new Date("2026-05-31T10:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "A", studentId: "alunoA" },
  // Aluno C cancela em 01/06
  { changedAt: new Date("2026-06-01T12:00:00Z"), fromStatus: "ACTIVE",  toStatus: "CANCELLED", memberGroup: "B", studentId: "alunoC" },
  // Aluno A reativa de cancelado em 01/06 (evento UTC=02:00Z 02/06 -> 23:00 SP de 01/06)
  { changedAt: new Date("2026-06-02T01:00:00Z"), fromStatus: "CANCELLED", toStatus: "ACTIVE",  memberGroup: "A", studentId: "alunoA" },
  // Aluno B em 02/06: 1 expira E 1 renova (deve contar nas duas colunas no mesmo dia)
  { changedAt: new Date("2026-06-02T15:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "B", studentId: "alunoB" },
  { changedAt: new Date("2026-06-02T16:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "B", studentId: "alunoB" },
];

const daily = aggregateDaily(events, from, to);
console.log(JSON.stringify(daily, null, 2));

assert(daily.length === 4, `esperava 4 dias, veio ${daily.length}`);

// 30/05: aluno A expira (5 matriculas -> 1 aluno), aluno B renova
const may30 = daily.find((d) => d.date === "2026-05-30")!;
assert(may30.expired === 1, `30/05 expired esperado 1 (aluno A, 5 matriculas), veio ${may30.expired}`);
assert(may30.renewed === 1, `30/05 renewed esperado 1 (aluno B), veio ${may30.renewed}`);
assert(may30.net === 0, `30/05 net esperado 0, veio ${may30.net}`);

// 31/05: aluno A renova
const may31 = daily.find((d) => d.date === "2026-05-31")!;
assert(may31.expired === 0 && may31.renewed === 1 && may31.net === 1, "31/05 errado");

// 01/06: aluno C cancela; aluno A reativa de cancelado (vem do evento UTC 02:00Z 02/06)
const jun01 = daily.find((d) => d.date === "2026-06-01")!;
assert(jun01.cancelled === 1, `01/06 cancelled esperado 1, veio ${jun01.cancelled}`);
assert(jun01.reactivatedFromCancelled === 1, `01/06 reactivatedFromCancelled esperado 1, veio ${jun01.reactivatedFromCancelled}`);

// 02/06: aluno B expira E renova -> conta nos dois
const jun02 = daily.find((d) => d.date === "2026-06-02")!;
assert(jun02.expired === 1, `02/06 expired esperado 1 (aluno B), veio ${jun02.expired}`);
assert(jun02.renewed === 1, `02/06 renewed esperado 1 (aluno B), veio ${jun02.renewed}`);
assert(jun02.net === 0, `02/06 net esperado 0, veio ${jun02.net}`);

// KPIs sobre o range completo (30/05 -> 02/06): alunos unicos.
// Expiraram alguma vez no range: A (30/05), B (02/06) = 2
// Renovaram alguma vez no range: B (30/05 e 02/06 - conta 1), A (31/05) = 2
const kpiAll = kpiFromEvents(events, "2026-05-30", "2026-06-02");
assert(kpiAll.expired === 2, `kpi range expired esperado 2 (A,B distintos), veio ${kpiAll.expired}`);
assert(kpiAll.renewed === 2, `kpi range renewed esperado 2 (A,B distintos), veio ${kpiAll.renewed}`);
assert(kpiAll.net === 0, `kpi range net esperado 0, veio ${kpiAll.net}`);

// KPI so de 02/06 (1 dia): B expirou e renovou
const kpiToday = kpiFromEvents(events, "2026-06-02", "2026-06-02");
assert(kpiToday.expired === 1, `kpi hoje expired esperado 1 (B), veio ${kpiToday.expired}`);
assert(kpiToday.renewed === 1, `kpi hoje renewed esperado 1 (B), veio ${kpiToday.renewed}`);

console.log("toLocalDateString sanity:", toLocalDateString(new Date("2026-06-02T02:00:00Z")));
console.log("OK");
