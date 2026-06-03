import { aggregateDaily, kpiForRange, toLocalDateString } from "@/lib/transitions";

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error("FALHOU:", msg);
    process.exit(1);
  }
}

const from = new Date("2026-05-30T03:00:00Z"); // 00:00 em Sao Paulo
const to   = new Date("2026-06-02T03:00:00Z");

const events = [
  { changedAt: new Date("2026-05-30T15:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A" },
  { changedAt: new Date("2026-05-30T18:00:00Z"), fromStatus: "ACTIVE",  toStatus: "EXPIRED", memberGroup: "A" },
  { changedAt: new Date("2026-05-31T10:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "A" },
  { changedAt: new Date("2026-06-01T12:00:00Z"), fromStatus: "ACTIVE",  toStatus: "CANCELLED", memberGroup: "B" },
  { changedAt: new Date("2026-06-02T01:00:00Z"), fromStatus: "EXPIRED", toStatus: "ACTIVE",  memberGroup: "B" },
];

const daily = aggregateDaily(events, from, to);

console.log(JSON.stringify(daily, null, 2));

assert(daily.length === 4, `esperava 4 dias, veio ${daily.length}`);
const may30 = daily.find((d) => d.date === "2026-05-30")!;
assert(may30.expired === 2, "30/05 deve ter 2 expired");
assert(may30.renewed === 0, "30/05 nao deve ter renewed");
assert(may30.net === -2, "30/05 net deve ser -2");

const may31 = daily.find((d) => d.date === "2026-05-31")!;
assert(may31.renewed === 1 && may31.expired === 0 && may31.net === 1, "31/05 errado");

const jun01 = daily.find((d) => d.date === "2026-06-01")!;
assert(jun01.cancelled === 1, "01/06 deve ter 1 cancelled");

const jun02 = daily.find((d) => d.date === "2026-06-02")!;
// 2026-06-02T01:00Z = 2026-06-01 22:00 em Sao Paulo (-03)
assert(jun02.renewed === 0, "evento UTC-01:00 deveria cair no dia anterior em SP");
assert(jun01.renewed === 1, "evento UTC-01:00 deve aparecer em 01/06 (SP)");

const kpi7d = kpiForRange(daily, "2026-06-02", 6);
assert(kpi7d.expired === 2, `kpi 7d expired esperado 2, veio ${kpi7d.expired}`);
assert(kpi7d.renewed === 2, `kpi 7d renewed esperado 2, veio ${kpi7d.renewed}`);
assert(kpi7d.net === 0, "kpi 7d net deve ser 0");

console.log("toLocalDateString sanity:", toLocalDateString(new Date("2026-06-02T02:00:00Z")));
console.log("OK");
