# Enrollment Transitions Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma página `/enrollments/transitions` que mostra quantas matrículas expiraram (ACTIVE → EXPIRED) e quantas voltaram a ativo (EXPIRED → ACTIVE) por dia, com filtros por turma e drill-down de alunos.

**Architecture:** Tabela nova `enrollment_status_changes` registra cada mudança de `situation` durante o sync (hook inline em `syncEnrollmentForStudent`). Duas rotas de API agregam por dia (`/summary`) e listam eventos (`/details`). A página renderiza KPI cards + line chart (recharts) + tabela com drill-down inline.

**Tech Stack:** Next.js 16 (App Router) · React 19 · Prisma 7 · PostgreSQL · TailwindCSS 4 · recharts 3 · date-fns 4 · lucide-react.

**Important — project quirks** (read antes de codar):
- AGENTS.md avisa: "This is NOT the Next.js you know" — Next 16 tem APIs e convenções diferentes. Quando algo de Next/React parecer estranho, conferir `node_modules/next/dist/docs/` antes de assumir.
- Não há framework de testes instalado (`jest`/`vitest` ausentes). Verificação é via `tsc` / `next lint` / scripts `npx tsx` ad-hoc / smoke test no navegador.
- Migrations seguem numeração sequencial manual: próxima é `0004_*` (após `0003_discord_automations`).
- Spec de referência: [docs/superpowers/specs/2026-06-02-enrollment-transitions-design.md](../specs/2026-06-02-enrollment-transitions-design.md).

---

## File Structure

**Criar:**
- `prisma/migrations/0004_enrollment_status_changes/migration.sql` — DDL da tabela nova
- `src/lib/transitions.ts` — pure helpers de agregação (raw events → daily aggregates + KPIs)
- `src/app/api/enrollments/transitions/summary/route.ts` — endpoint de agregação
- `src/app/api/enrollments/transitions/details/route.ts` — endpoint de listagem detalhada
- `src/app/(dashboard)/enrollments/transitions/page.tsx` — server component que carrega summary e monta a página
- `src/components/transitions/TransitionsFilters.tsx` — client component (período, turma, toggle)
- `src/components/transitions/TransitionsKpiCards.tsx` — cards Hoje / 7d / 30d
- `src/components/transitions/TransitionsChart.tsx` — line chart (client component, recharts)
- `src/components/transitions/TransitionsTable.tsx` — tabela com drill-down inline
- `scripts/verify-transitions-agg.ts` — script de verificação rápida do helper
- `scripts/verify-transitions-capture.ts` — script para simular hook do sync

**Modificar:**
- `prisma/schema.prisma` — adicionar model `EnrollmentStatusChange` + relação reversa em `Enrollment`
- `src/app/api/sync/route.ts` (~linha 484, função `syncEnrollmentForStudent`) — gravar evento quando `existing.situation !== data.situation`; expor contador `transitions`
- `src/components/layout/sidebar.tsx` — adicionar item "Renovações" em `mainNav`

---

## Task 1: Schema + migração da tabela `enrollment_status_changes`

**Files:**
- Modify: `prisma/schema.prisma` (adicionar model + relação reversa)
- Create: `prisma/migrations/0004_enrollment_status_changes/migration.sql`

- [ ] **Step 1: Editar `prisma/schema.prisma`** — adicionar o model `EnrollmentStatusChange` ao final do arquivo, e a relação reversa no model `Enrollment` (logo abaixo da linha `expiresAt`).

Adicionar dentro do model `Enrollment` (entre `expiresAt DateTime?` e `@@index([studentId])`):

```prisma
  statusChanges   EnrollmentStatusChange[]
```

Adicionar ao final do arquivo:

```prisma
model EnrollmentStatusChange {
  id              String     @id @default(cuid())
  enrollmentId    String     @map("enrollment_id")
  enrollment      Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  studentId       String     @map("student_id")
  memberGroup     String?    @map("member_group")
  fromStatus      String?    @map("from_status")
  toStatus        String     @map("to_status")
  expiresAtBefore DateTime?  @map("expires_at_before")
  expiresAtAfter  DateTime?  @map("expires_at_after")
  changedAt       DateTime   @default(now()) @map("changed_at")

  @@index([changedAt])
  @@index([memberGroup, changedAt])
  @@index([fromStatus, toStatus, changedAt])
  @@map("enrollment_status_changes")
}
```

- [ ] **Step 2: Criar o diretório e o arquivo de migração**

Criar `prisma/migrations/0004_enrollment_status_changes/migration.sql` com:

```sql
-- Enrollment status change history: registra cada transicao de situation (ACTIVE/EXPIRED/CANCELLED)
-- detectada durante o sync com Curseduca.

CREATE TABLE IF NOT EXISTS "enrollment_status_changes" (
  "id"                TEXT NOT NULL PRIMARY KEY,
  "enrollment_id"     TEXT NOT NULL,
  "student_id"        TEXT NOT NULL,
  "member_group"      TEXT,
  "from_status"       TEXT,
  "to_status"         TEXT NOT NULL,
  "expires_at_before" TIMESTAMP(3),
  "expires_at_after"  TIMESTAMP(3),
  "changed_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enrollment_status_changes_enrollment_id_fkey"
    FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_changed_at_idx"
  ON "enrollment_status_changes"("changed_at");

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_member_group_changed_at_idx"
  ON "enrollment_status_changes"("member_group", "changed_at");

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_from_to_changed_at_idx"
  ON "enrollment_status_changes"("from_status", "to_status", "changed_at");
```

- [ ] **Step 3: Aplicar migration e regenerar Prisma Client**

Run:
```bash
npx prisma migrate deploy && npx prisma generate
```

Expected: migration `0004_enrollment_status_changes` aplicada; client regenerado sem erros. Confirmar no PostgreSQL:
```bash
npx prisma db execute --stdin <<< 'SELECT to_regclass(\'public.enrollment_status_changes\');'
```
deve retornar `enrollment_status_changes`.

- [ ] **Step 4: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: 0 erros. Confirma que o client regenerado conhece o novo model.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/0004_enrollment_status_changes
git commit -m "feat(transitions): tabela enrollment_status_changes para historico de situation"
```

---

## Task 2: Hook de captura no sync

**Files:**
- Modify: `src/app/api/sync/route.ts` (linhas ~42-48 e ~484-514)
- Create: `scripts/verify-transitions-capture.ts`

- [ ] **Step 1: Adicionar contador `transitions` no objeto `results`**

Editar `src/app/api/sync/route.ts` linha 45. Substituir:
```ts
enrollments: { imported: 0, updated: 0, errors: 0, firstErrors: [] as string[] },
```
por:
```ts
enrollments: { imported: 0, updated: 0, errors: 0, transitions: 0, firstErrors: [] as string[] },
```

- [ ] **Step 2: Modificar `syncEnrollmentForStudent` para gravar o evento**

Localizar o bloco `if (existing) { ... }` (em torno da linha 506) e substituir por:

```ts
  if (existing) {
    const statusChanged = existing.situation !== data.situation;
    await prisma.enrollment.update({ where: { id: existing.id }, data });

    if (statusChanged) {
      await prisma.enrollmentStatusChange.create({
        data: {
          enrollmentId: existing.id,
          studentId,
          memberGroup: data.memberGroup,
          fromStatus: existing.situation,
          toStatus: data.situation,
          expiresAtBefore: existing.expiresAt,
          expiresAtAfter: data.expiresAt,
        },
      });
      results.enrollments.transitions++;
    }
    results.enrollments.updated++;
  } else {
    await prisma.enrollment.create({
      data: { ...data, cursEducaEnrollId, studentId },
    });
    results.enrollments.imported++;
  }
```

- [ ] **Step 3: Atualizar o `console.log` final do Step 2 do sync**

Localizar linha ~154:
```ts
console.log(`[Sync] Step 2 done: ${results.enrollments.imported} imported, ${results.enrollments.updated} updated`);
```
Substituir por:
```ts
console.log(`[Sync] Step 2 done: ${results.enrollments.imported} imported, ${results.enrollments.updated} updated, ${results.enrollments.transitions} transitions logged`);
```

- [ ] **Step 4: Criar script de verificação `scripts/verify-transitions-capture.ts`**

```ts
// Smoke test para confirmar que mudancas de situation geram registros em enrollment_status_changes.
// Cria um aluno + matricula descartaveis, simula transicoes e checa os eventos. Limpa tudo no final.
import { prisma } from "@/lib/prisma";

async function main() {
  const sentinelEmail = `transitions-test-${Date.now()}@example.com`;
  const student = await prisma.student.create({
    data: { name: "Transitions Test", email: sentinelEmail, status: "ACTIVE", segment: "ONBOARDING" },
  });
  const enrollment = await prisma.enrollment.create({
    data: {
      studentId: student.id,
      contentName: "Curso Teste",
      situation: "ACTIVE",
      memberGroup: "Turma X",
      expiresAt: new Date("2026-05-01"),
    },
  });

  // Simula um sync que detecta ACTIVE -> EXPIRED
  const before = enrollment;
  const updated = await prisma.enrollment.update({
    where: { id: enrollment.id },
    data: { situation: "EXPIRED" },
  });
  if (before.situation !== updated.situation) {
    await prisma.enrollmentStatusChange.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        memberGroup: enrollment.memberGroup,
        fromStatus: before.situation,
        toStatus: updated.situation,
        expiresAtBefore: before.expiresAt,
        expiresAtAfter: updated.expiresAt,
      },
    });
  }

  // Simula renovacao EXPIRED -> ACTIVE
  const before2 = updated;
  const renewed = await prisma.enrollment.update({
    where: { id: enrollment.id },
    data: { situation: "ACTIVE", expiresAt: new Date("2026-12-01") },
  });
  if (before2.situation !== renewed.situation) {
    await prisma.enrollmentStatusChange.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        memberGroup: renewed.memberGroup,
        fromStatus: before2.situation,
        toStatus: renewed.situation,
        expiresAtBefore: before2.expiresAt,
        expiresAtAfter: renewed.expiresAt,
      },
    });
  }

  const events = await prisma.enrollmentStatusChange.findMany({
    where: { enrollmentId: enrollment.id },
    orderBy: { changedAt: "asc" },
  });

  console.log(`Eventos registrados: ${events.length}`);
  for (const ev of events) {
    console.log(`  ${ev.fromStatus} -> ${ev.toStatus} em ${ev.changedAt.toISOString()}`);
  }

  // Cleanup
  await prisma.enrollmentStatusChange.deleteMany({ where: { enrollmentId: enrollment.id } });
  await prisma.enrollment.delete({ where: { id: enrollment.id } });
  await prisma.student.delete({ where: { id: student.id } });

  if (events.length !== 2) {
    console.error("FALHOU: esperava 2 eventos");
    process.exit(1);
  }
  if (events[0].fromStatus !== "ACTIVE" || events[0].toStatus !== "EXPIRED") {
    console.error("FALHOU: primeiro evento incorreto");
    process.exit(1);
  }
  if (events[1].fromStatus !== "EXPIRED" || events[1].toStatus !== "ACTIVE") {
    console.error("FALHOU: segundo evento incorreto");
    process.exit(1);
  }
  console.log("OK");
}

main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 5: Rodar o script de verificação**

Run: `npx tsx scripts/verify-transitions-capture.ts`
Expected: log com 2 eventos (`ACTIVE -> EXPIRED` e `EXPIRED -> ACTIVE`) e `OK` no final. Exit code 0.

- [ ] **Step 6: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/sync/route.ts scripts/verify-transitions-capture.ts
git commit -m "feat(transitions): registrar mudancas de situation durante o sync"
```

---

## Task 3: Helpers puros de agregação em `lib/transitions.ts`

**Files:**
- Create: `src/lib/transitions.ts`
- Create: `scripts/verify-transitions-agg.ts`

- [ ] **Step 1: Implementar `src/lib/transitions.ts`**

```ts
import { format, eachDayOfInterval, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";

export type RawEvent = {
  changedAt: Date;
  fromStatus: string | null;
  toStatus: string;
  memberGroup: string | null;
};

export type DailyAgg = {
  date: string;                     // YYYY-MM-DD
  expired: number;                  // ACTIVE -> EXPIRED
  renewed: number;                  // EXPIRED -> ACTIVE
  net: number;                      // renewed - expired
  cancelled: number;                // ACTIVE -> CANCELLED
  reactivatedFromCancelled: number; // CANCELLED -> ACTIVE
};

export type KpiBucket = { expired: number; renewed: number; net: number };

const TZ_OFFSET_HOURS = -3; // America/Sao_Paulo (fixo; nao usa horario de verao)

/**
 * Converte um Date UTC para YYYY-MM-DD no fuso de Sao Paulo.
 * Centralizar aqui evita usar toISOString() (que esta em UTC) acidentalmente.
 */
export function toLocalDateString(d: Date): string {
  const offsetMs = TZ_OFFSET_HOURS * 60 * 60 * 1000;
  const local = new Date(d.getTime() + offsetMs);
  return format(local, "yyyy-MM-dd");
}

/**
 * Agrupa eventos brutos em buckets diarios. Garante que dias sem eventos no
 * range aparecam zerados (eachDayOfInterval).
 */
export function aggregateDaily(
  events: RawEvent[],
  from: Date,
  to: Date
): DailyAgg[] {
  const buckets = new Map<string, DailyAgg>();

  for (const day of eachDayOfInterval({ start: from, end: to })) {
    const key = toLocalDateString(day);
    buckets.set(key, {
      date: key,
      expired: 0,
      renewed: 0,
      net: 0,
      cancelled: 0,
      reactivatedFromCancelled: 0,
    });
  }

  for (const ev of events) {
    const key = toLocalDateString(ev.changedAt);
    const bucket = buckets.get(key);
    if (!bucket) continue;

    if (ev.fromStatus === "ACTIVE" && ev.toStatus === "EXPIRED") bucket.expired++;
    else if (ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE") bucket.renewed++;
    else if (ev.fromStatus === "ACTIVE" && ev.toStatus === "CANCELLED") bucket.cancelled++;
    else if (ev.fromStatus === "CANCELLED" && ev.toStatus === "ACTIVE") bucket.reactivatedFromCancelled++;
  }

  for (const b of buckets.values()) b.net = b.renewed - b.expired;

  return Array.from(buckets.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Soma de expired/renewed/net em um subconjunto contiguo de buckets.
 * `daysBack=0` significa apenas hoje (1 bucket); `daysBack=6` ultimos 7 dias.
 */
export function kpiForRange(daily: DailyAgg[], todayLocal: string, daysBack: number): KpiBucket {
  const todayIdx = daily.findIndex((d) => d.date === todayLocal);
  if (todayIdx < 0) return { expired: 0, renewed: 0, net: 0 };
  const startIdx = Math.max(0, todayIdx - daysBack);
  const slice = daily.slice(startIdx, todayIdx + 1);
  const expired = slice.reduce((s, d) => s + d.expired, 0);
  const renewed = slice.reduce((s, d) => s + d.renewed, 0);
  return { expired, renewed, net: renewed - expired };
}

export function dateRange(fromIso: string, toIso: string): { from: Date; to: Date } {
  return { from: parseISO(fromIso), to: parseISO(toIso) };
}

// =====================================================================
// loadSummary: executa a query + agregacao. Usado tanto pelo endpoint
// /summary quanto diretamente pela pagina (evita fetch self-loop).
// =====================================================================

export type SummaryPayload = {
  kpis: {
    today:   KpiBucket;
    last7d:  KpiBucket;
    last30d: KpiBucket;
  };
  daily: DailyAgg[];
  meta: { firstEventAt: string | null; memberGroups: string[] };
};

export async function loadSummary(opts: {
  from: Date;
  to: Date;
  memberGroups: string[];
  includeAllTransitions: boolean;
}): Promise<SummaryPayload> {
  const { from, to, memberGroups, includeAllTransitions } = opts;

  const events = await prisma.enrollmentStatusChange.findMany({
    where: {
      changedAt: { gte: from, lte: to },
      ...(memberGroups.length > 0 ? { memberGroup: { in: memberGroups } } : {}),
    },
    select: { changedAt: true, fromStatus: true, toStatus: true, memberGroup: true },
  });

  const daily = aggregateDaily(events, from, to);

  const todayLocal = toLocalDateString(new Date());
  const kpis = {
    today:   kpiForRange(daily, todayLocal, 0),
    last7d:  kpiForRange(daily, todayLocal, 6),
    last30d: kpiForRange(daily, todayLocal, 29),
  };

  const firstEvent = await prisma.enrollmentStatusChange.findFirst({
    orderBy: { changedAt: "asc" },
    select: { changedAt: true },
  });

  const groupsRaw = await prisma.enrollmentStatusChange.findMany({
    select: { memberGroup: true },
    distinct: ["memberGroup"],
    where: { memberGroup: { not: null } },
  });
  const memberGroupsList = groupsRaw
    .map((g) => g.memberGroup as string)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  const dailyOut = daily.map((d) =>
    includeAllTransitions ? d : { ...d, cancelled: 0, reactivatedFromCancelled: 0 }
  );

  return {
    kpis,
    daily: dailyOut,
    meta: {
      firstEventAt: firstEvent?.changedAt.toISOString() ?? null,
      memberGroups: memberGroupsList,
    },
  };
}
```

- [ ] **Step 2: Criar `scripts/verify-transitions-agg.ts`**

```ts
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
```

- [ ] **Step 3: Rodar o script de verificação**

Run: `npx tsx scripts/verify-transitions-agg.ts`
Expected: imprime os buckets, sanity check da data, e `OK` no final. Exit code 0.

- [ ] **Step 4: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add src/lib/transitions.ts scripts/verify-transitions-agg.ts
git commit -m "feat(transitions): helpers puros de agregacao diaria + KPIs"
```

---

## Task 4: API `GET /api/enrollments/transitions/summary`

**Files:**
- Create: `src/app/api/enrollments/transitions/summary/route.ts`

- [ ] **Step 1: Criar o arquivo**

```ts
import { NextRequest, NextResponse } from "next/server";
import { loadSummary, dateRange } from "@/lib/transitions";
import { subDays, endOfDay, startOfDay } from "date-fns";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);

    const today = new Date();
    const defaultFrom = startOfDay(subDays(today, 29));
    const defaultTo   = endOfDay(today);

    const fromParam = searchParams.get("from");
    const toParam   = searchParams.get("to");
    const memberGroups = searchParams.getAll("memberGroup").filter(Boolean);
    const includeAllTransitions = searchParams.get("includeAllTransitions") === "true";

    const { from, to } = fromParam && toParam
      ? dateRange(fromParam, toParam)
      : { from: defaultFrom, to: defaultTo };

    const payload = await loadSummary({ from, to, memberGroups, includeAllTransitions });
    return NextResponse.json(payload);
  } catch (err) {
    console.error("[transitions/summary] error:", err);
    return NextResponse.json({ error: "Falha ao agregar transicoes", details: String(err) }, { status: 500 });
  }
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Smoke test no dev server**

Em um terminal:
```bash
npm run dev
```
Em outro:
```bash
curl -s "http://localhost:3000/api/enrollments/transitions/summary" | head -c 800
```
Expected: JSON com `kpis`, `daily` (30 buckets, talvez todos zerados se ainda nao houve sync com transicao) e `meta.firstEventAt`. HTTP 200.

Smoke com filtros:
```bash
curl -s "http://localhost:3000/api/enrollments/transitions/summary?includeAllTransitions=true&memberGroup=Turma%20A" | head -c 800
```
Expected: JSON respondendo, sem erro 500. (Conteudo pode ser zerado dependendo dos dados.)

- [ ] **Step 4: Commit**

```bash
git add src/app/api/enrollments/transitions/summary/route.ts
git commit -m "feat(transitions): endpoint /api/enrollments/transitions/summary"
```

---

## Task 5: API `GET /api/enrollments/transitions/details`

**Files:**
- Create: `src/app/api/enrollments/transitions/details/route.ts`

- [ ] **Step 1: Criar o arquivo**

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseISO } from "date-fns";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateStr   = searchParams.get("date");
    const fromStatus = searchParams.get("fromStatus");
    const toStatus   = searchParams.get("toStatus");
    const memberGroup = searchParams.get("memberGroup");

    if (!dateStr || !toStatus) {
      return NextResponse.json(
        { error: "Parametros obrigatorios: date, toStatus" },
        { status: 400 }
      );
    }

    // date eh YYYY-MM-DD no fuso local (Sao Paulo). Convertemos para intervalo UTC.
    // SP=-03, entao 2026-06-02 00:00 SP = 2026-06-02 03:00 UTC.
    // Usamos parseISO com offset explicito (-03:00) em vez de startOfDay/endOfDay,
    // que dependem do TZ do servidor e dao resultado errado em UTC.
    const gte = parseISO(`${dateStr}T00:00:00.000-03:00`);
    const lte = parseISO(`${dateStr}T23:59:59.999-03:00`);

    const events = await prisma.enrollmentStatusChange.findMany({
      where: {
        changedAt: { gte, lte },
        toStatus,
        ...(fromStatus ? { fromStatus } : {}),
        ...(memberGroup ? { memberGroup } : {}),
      },
      orderBy: { changedAt: "desc" },
      include: {
        enrollment: { select: { id: true, contentName: true, memberGroup: true } },
      },
    });

    // Buscar dados dos alunos em uma query (evita N+1)
    const studentIds = Array.from(new Set(events.map((e) => e.studentId)));
    const students = await prisma.student.findMany({
      where: { id: { in: studentIds } },
      select: { id: true, name: true, email: true, phone: true },
    });
    const studentMap = new Map(students.map((s) => [s.id, s]));

    const out = events.map((ev) => {
      const daysExpiredBefore =
        ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE" && ev.expiresAtBefore
          ? Math.max(0, Math.floor((ev.changedAt.getTime() - ev.expiresAtBefore.getTime()) / ONE_DAY_MS))
          : null;

      const student = studentMap.get(ev.studentId);

      return {
        changedAt: ev.changedAt.toISOString(),
        student: student
          ? { id: student.id, name: student.name, email: student.email, phone: student.phone }
          : { id: ev.studentId, name: "(aluno removido)", email: "", phone: null },
        enrollment: {
          id: ev.enrollment.id,
          contentName: ev.enrollment.contentName,
          memberGroup: ev.enrollment.memberGroup,
        },
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        expiresAtBefore: ev.expiresAtBefore?.toISOString() ?? null,
        expiresAtAfter:  ev.expiresAtAfter?.toISOString() ?? null,
        daysExpiredBefore,
      };
    });

    return NextResponse.json({ events: out });
  } catch (err) {
    console.error("[transitions/details] error:", err);
    return NextResponse.json({ error: "Falha ao buscar detalhes", details: String(err) }, { status: 500 });
  }
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Smoke test**

Com dev server rodando:
```bash
curl -s "http://localhost:3000/api/enrollments/transitions/details?date=2026-06-02&fromStatus=EXPIRED&toStatus=ACTIVE" | head -c 800
```
Expected: HTTP 200 com `{ events: [...] }` (array possivelmente vazio).

Validar resposta 400 quando falta parametro:
```bash
curl -i -s "http://localhost:3000/api/enrollments/transitions/details" | head -n 5
```
Expected: `HTTP/1.1 400`.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/enrollments/transitions/details/route.ts
git commit -m "feat(transitions): endpoint /api/enrollments/transitions/details"
```

---

## Task 6: Item de menu no sidebar

**Files:**
- Modify: `src/components/layout/sidebar.tsx` (lines 6-20 e 22-32)

- [ ] **Step 1: Adicionar `RefreshCw` aos imports do lucide-react**

Em `src/components/layout/sidebar.tsx` linhas 6-20, acrescentar `RefreshCw` à lista de imports:

```tsx
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Trophy,
  MessageCircle,
  ClipboardList,
  BarChart3,
  Bell,
  TrendingUp,
  MessageSquare,
  BookOpen,
  ChevronRight,
  Users2,
  RefreshCw,
} from "lucide-react";
```

- [ ] **Step 2: Adicionar item "Renovações" ao `mainNav`**

Substituir o array `mainNav` (linhas 22-32) por:

```tsx
const mainNav = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/students", label: "Alunos", icon: Users },
  { href: "/enrollments/transitions", label: "Renovacoes", icon: RefreshCw },
  { href: "/team", label: "Time CS", icon: UserCheck },
  { href: "/tasks", label: "Tarefas", icon: ClipboardList },
  { href: "/success-cases", label: "Casos de Sucesso", icon: Trophy },
  { href: "/messages", label: "WhatsApp", icon: MessageCircle },
  { href: "/reports", label: "Relatorios", icon: BarChart3 },
  { href: "/notifications", label: "Notificacoes", icon: Bell },
  { href: "/atualiza-playergroups", label: "PlayerGroups", icon: Users2 },
];
```

- [ ] **Step 3: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(transitions): item Renovacoes no sidebar"
```

---

## Task 7: Filtros (client component)

**Files:**
- Create: `src/components/transitions/TransitionsFilters.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

type Props = {
  memberGroups: string[];
};

const PERIODS = [
  { value: "today",  label: "Hoje" },
  { value: "7d",     label: "Ultimos 7 dias" },
  { value: "30d",    label: "Ultimos 30 dias" },
  { value: "90d",    label: "Ultimos 90 dias" },
];

export function TransitionsFilters({ memberGroups }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const currentPeriod = params.get("period") ?? "30d";
  const currentGroup  = params.get("memberGroup") ?? "";
  const includeAll    = params.get("includeAllTransitions") === "true";

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    startTransition(() => {
      router.push(`?${next.toString()}`);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-800/60 bg-background-secondary p-4">
      <label className="flex items-center gap-2 text-xs text-neutral-400">
        Periodo
        <select
          value={currentPeriod}
          onChange={(e) => updateParam("period", e.target.value)}
          className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-200"
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs text-neutral-400">
        Turma
        <select
          value={currentGroup}
          onChange={(e) => updateParam("memberGroup", e.target.value || null)}
          className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-200 max-w-xs"
        >
          <option value="">Todas</option>
          {memberGroups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs text-neutral-400">
        <input
          type="checkbox"
          checked={includeAll}
          onChange={(e) => updateParam("includeAllTransitions", e.target.checked ? "true" : null)}
          className="h-4 w-4 rounded border-neutral-700 bg-neutral-900"
        />
        Incluir cancelamentos
      </label>

      {pending && <span className="text-xs text-neutral-500">atualizando...</span>}
    </div>
  );
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/components/transitions/TransitionsFilters.tsx
git commit -m "feat(transitions): filtros (periodo, turma, toggle de cancelamentos)"
```

---

## Task 8: KPI cards (server-friendly)

**Files:**
- Create: `src/components/transitions/TransitionsKpiCards.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
import { Card } from "@/components/ui/card";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";

type Bucket = { expired: number; renewed: number; net: number };

type Props = {
  today: Bucket;
  last7d: Bucket;
  last30d: Bucket;
};

function netClass(net: number) {
  if (net > 0) return "text-emerald-400";
  if (net < 0) return "text-red-400";
  return "text-neutral-400";
}

function NetIcon({ net }: { net: number }) {
  if (net > 0) return <TrendingUp className="h-4 w-4 text-emerald-400" />;
  if (net < 0) return <TrendingDown className="h-4 w-4 text-red-400" />;
  return <Minus className="h-4 w-4 text-neutral-400" />;
}

function Bloc({ title, bucket }: { title: string; bucket: Bucket }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{title}</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Expiraram</p>
          <p className="mt-0.5 text-2xl font-semibold text-red-400">{bucket.expired}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Renovaram</p>
          <p className="mt-0.5 text-2xl font-semibold text-emerald-400">{bucket.renewed}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Saldo</p>
          <div className="mt-0.5 flex items-center gap-1">
            <p className={`text-2xl font-semibold ${netClass(bucket.net)}`}>
              {bucket.net > 0 ? "+" : ""}{bucket.net}
            </p>
            <NetIcon net={bucket.net} />
          </div>
        </div>
      </div>
    </Card>
  );
}

export function TransitionsKpiCards({ today, last7d, last30d }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Bloc title="Hoje" bucket={today} />
      <Bloc title="Ultimos 7 dias" bucket={last7d} />
      <Bloc title="Ultimos 30 dias" bucket={last30d} />
    </div>
  );
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/components/transitions/TransitionsKpiCards.tsx
git commit -m "feat(transitions): KPI cards (hoje/7d/30d)"
```

---

## Task 9: Line chart com recharts

**Files:**
- Create: `src/components/transitions/TransitionsChart.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
"use client";

import {
  LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Legend,
} from "recharts";
import { format, parseISO } from "date-fns";

type Daily = {
  date: string;
  expired: number;
  renewed: number;
  cancelled: number;
  reactivatedFromCancelled: number;
};

type Props = {
  daily: Daily[];
  includeAll: boolean;
};

export function TransitionsChart({ daily, includeAll }: Props) {
  const data = daily.map((d) => ({
    ...d,
    dayLabel: format(parseISO(d.date), "dd/MM"),
  }));

  return (
    <div className="rounded-xl border border-neutral-800/60 bg-background-secondary p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-neutral-500">
        Evolucao diaria
      </p>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
            <XAxis dataKey="dayLabel" stroke="#737373" fontSize={11} />
            <YAxis stroke="#737373" fontSize={11} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: "#171717", border: "1px solid #404040", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "#a3a3a3" }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="expired"  name="Expiraram" stroke="#f87171" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="renewed"  name="Renovaram" stroke="#34d399" strokeWidth={2} dot={false} />
            {includeAll && (
              <>
                <Line type="monotone" dataKey="cancelled" name="Cancelaram" stroke="#f87171" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                <Line type="monotone" dataKey="reactivatedFromCancelled" name="Reativaram (de cancelado)" stroke="#34d399" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/components/transitions/TransitionsChart.tsx
git commit -m "feat(transitions): grafico de linha diario (recharts)"
```

---

## Task 10: Tabela com drill-down inline

**Files:**
- Create: `src/components/transitions/TransitionsTable.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";

type Daily = {
  date: string;
  expired: number;
  renewed: number;
  net: number;
  cancelled: number;
  reactivatedFromCancelled: number;
};

type EventRow = {
  changedAt: string;
  student: { id: string; name: string; email: string; phone: string | null };
  enrollment: { id: string; contentName: string; memberGroup: string | null };
  fromStatus: string;
  toStatus: string;
  expiresAtBefore: string | null;
  expiresAtAfter: string | null;
  daysExpiredBefore: number | null;
};

type DetailsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; events: EventRow[] }
  | { status: "error"; message: string };

type Props = {
  daily: Daily[];
  includeAll: boolean;
  memberGroup: string | null;
};

const TRANSITION_OPTIONS = [
  { key: "expired",  label: "Expiraram",  fromStatus: "ACTIVE",  toStatus: "EXPIRED" },
  { key: "renewed",  label: "Renovaram",  fromStatus: "EXPIRED", toStatus: "ACTIVE"  },
  { key: "cancelled", label: "Cancelaram", fromStatus: "ACTIVE", toStatus: "CANCELLED" },
  { key: "reactivatedFromCancelled", label: "Reativaram (cancelado)", fromStatus: "CANCELLED", toStatus: "ACTIVE" },
] as const;

function netClass(n: number) {
  if (n > 0) return "text-emerald-400";
  if (n < 0) return "text-red-400";
  return "text-neutral-400";
}

export function TransitionsTable({ daily, includeAll, memberGroup }: Props) {
  // Cada celula expansivel: key = `${date}|${transitionKey}`
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailsState>>({});

  const rowsDesc = [...daily].sort((a, b) => b.date.localeCompare(a.date));

  async function loadDetails(key: string, date: string, fromStatus: string, toStatus: string) {
    setDetails((prev) => ({ ...prev, [key]: { status: "loading" } }));
    try {
      const params = new URLSearchParams({ date, fromStatus, toStatus });
      if (memberGroup) params.set("memberGroup", memberGroup);
      const res = await fetch(`/api/enrollments/transitions/details?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { events: EventRow[] };
      setDetails((prev) => ({ ...prev, [key]: { status: "loaded", events: data.events } }));
    } catch (err) {
      setDetails((prev) => ({ ...prev, [key]: { status: "error", message: String(err) } }));
    }
  }

  function toggle(date: string, transitionKey: string, fromStatus: string, toStatus: string) {
    const key = `${date}|${transitionKey}`;
    if (open === key) {
      setOpen(null);
      return;
    }
    setOpen(key);
    if (!details[key] || details[key].status === "error") {
      void loadDetails(key, date, fromStatus, toStatus);
    }
  }

  const visibleTransitions = includeAll
    ? TRANSITION_OPTIONS
    : TRANSITION_OPTIONS.filter((t) => t.key === "expired" || t.key === "renewed");

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-800/60 bg-background-secondary">
      <table className="w-full text-sm">
        <thead className="bg-neutral-900/40 text-left text-xs uppercase tracking-wider text-neutral-500">
          <tr>
            <th className="px-4 py-3">Data</th>
            <th className="px-4 py-3 text-right">Expiraram</th>
            <th className="px-4 py-3 text-right">Renovaram</th>
            <th className="px-4 py-3 text-right">Saldo</th>
            {includeAll && <th className="px-4 py-3 text-right">Cancelaram</th>}
            {includeAll && <th className="px-4 py-3 text-right">Reativaram</th>}
          </tr>
        </thead>
        <tbody>
          {rowsDesc.map((row) => (
            <DayRow
              key={row.date}
              row={row}
              includeAll={includeAll}
              open={open}
              details={details}
              visibleTransitions={visibleTransitions}
              onToggle={toggle}
            />
          ))}
          {rowsDesc.length === 0 && (
            <tr>
              <td colSpan={includeAll ? 6 : 4} className="px-4 py-8 text-center text-neutral-500">
                Nenhum dia no periodo.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DayRow(props: {
  row: Daily;
  includeAll: boolean;
  open: string | null;
  details: Record<string, DetailsState>;
  visibleTransitions: typeof TRANSITION_OPTIONS;
  onToggle: (date: string, transitionKey: string, fromStatus: string, toStatus: string) => void;
}) {
  const { row, includeAll, open, details, visibleTransitions, onToggle } = props;

  function Cell({ value, transitionKey, fromStatus, toStatus, className = "" }: {
    value: number; transitionKey: string; fromStatus: string; toStatus: string; className?: string;
  }) {
    const key = `${row.date}|${transitionKey}`;
    const isOpen = open === key;
    const disabled = value === 0;
    return (
      <td className={`px-4 py-3 text-right ${className}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggle(row.date, transitionKey, fromStatus, toStatus)}
          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono tabular-nums ${
            disabled
              ? "cursor-default text-neutral-600"
              : "text-neutral-200 hover:bg-neutral-800/60"
          } ${isOpen ? "bg-neutral-800/60" : ""}`}
        >
          {!disabled && (isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
          {value}
        </button>
      </td>
    );
  }

  const openKey = open?.startsWith(`${row.date}|`) ? open : null;
  const openDetail = openKey ? details[openKey] : null;
  const openTransitionLabel = openKey
    ? visibleTransitions.find((t) => `${row.date}|${t.key}` === openKey)?.label
    : null;

  return (
    <>
      <tr className="border-t border-neutral-800/60">
        <td className="px-4 py-3 text-neutral-300">
          {format(parseISO(row.date), "dd/MM/yyyy")}
        </td>
        <Cell value={row.expired}  transitionKey="expired"  fromStatus="ACTIVE"  toStatus="EXPIRED" />
        <Cell value={row.renewed}  transitionKey="renewed"  fromStatus="EXPIRED" toStatus="ACTIVE"  />
        <td className={`px-4 py-3 text-right font-mono tabular-nums ${netClass(row.net)}`}>
          {row.net > 0 ? "+" : ""}{row.net}
        </td>
        {includeAll && <Cell value={row.cancelled} transitionKey="cancelled" fromStatus="ACTIVE" toStatus="CANCELLED" />}
        {includeAll && <Cell value={row.reactivatedFromCancelled} transitionKey="reactivatedFromCancelled" fromStatus="CANCELLED" toStatus="ACTIVE" />}
      </tr>
      {openKey && (
        <tr className="border-t border-neutral-800/40 bg-neutral-900/40">
          <td colSpan={includeAll ? 6 : 4} className="px-4 py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
              {openTransitionLabel} em {format(parseISO(row.date), "dd/MM/yyyy")}
            </p>
            <DetailList state={openDetail} />
          </td>
        </tr>
      )}
    </>
  );
}

function DetailList({ state }: { state: DetailsState | null }) {
  if (!state || state.status === "loading") return <p className="text-xs text-neutral-500">Carregando...</p>;
  if (state.status === "error") return <p className="text-xs text-red-400">Erro: {state.message}</p>;
  if (state.status === "idle") return null;
  if (state.events.length === 0) return <p className="text-xs text-neutral-500">Sem alunos.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-neutral-500">
          <tr>
            <th className="px-2 py-1 text-left">Aluno</th>
            <th className="px-2 py-1 text-left">Curso</th>
            <th className="px-2 py-1 text-left">Turma</th>
            <th className="px-2 py-1 text-left">Contato</th>
            <th className="px-2 py-1 text-left">Nova expiracao</th>
            <th className="px-2 py-1 text-right">Dias expirado</th>
            <th className="px-2 py-1"></th>
          </tr>
        </thead>
        <tbody>
          {state.events.map((ev, i) => (
            <tr key={`${ev.student.id}-${i}`} className="border-t border-neutral-800/40 text-neutral-300">
              <td className="px-2 py-1.5">{ev.student.name}</td>
              <td className="px-2 py-1.5">{ev.enrollment.contentName}</td>
              <td className="px-2 py-1.5">{ev.enrollment.memberGroup ?? "-"}</td>
              <td className="px-2 py-1.5 text-neutral-400">
                {ev.student.phone ?? ev.student.email}
              </td>
              <td className="px-2 py-1.5">
                {ev.expiresAtAfter ? format(parseISO(ev.expiresAtAfter), "dd/MM/yyyy") : "-"}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {ev.daysExpiredBefore ?? "-"}
              </td>
              <td className="px-2 py-1.5">
                <a
                  href={`/students/${ev.student.id}`}
                  className="inline-flex items-center gap-1 text-primary-500 hover:underline"
                >
                  perfil <ExternalLink className="h-3 w-3" />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/components/transitions/TransitionsTable.tsx
git commit -m "feat(transitions): tabela diaria com drill-down inline por celula"
```

---

## Task 11: Página `/enrollments/transitions`

**Files:**
- Create: `src/app/(dashboard)/enrollments/transitions/page.tsx`

- [ ] **Step 1: Criar a página (server component)**

```tsx
import { TransitionsFilters } from "@/components/transitions/TransitionsFilters";
import { TransitionsKpiCards } from "@/components/transitions/TransitionsKpiCards";
import { TransitionsChart } from "@/components/transitions/TransitionsChart";
import { TransitionsTable } from "@/components/transitions/TransitionsTable";
import { loadSummary } from "@/lib/transitions";
import { subDays, endOfDay, startOfDay, format, parseISO } from "date-fns";

export const dynamic = "force-dynamic";

function resolveRange(period: string) {
  const today = new Date();
  const to = endOfDay(today);
  const map: Record<string, number> = { today: 0, "7d": 6, "30d": 29, "90d": 89 };
  const days = map[period] ?? 29;
  return { from: startOfDay(subDays(today, days)), to };
}

export default async function TransitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Next 16: searchParams eh Promise em server components — sempre `await`.
  const sp = await searchParams;
  const period = typeof sp.period === "string" ? sp.period : "30d";
  const memberGroup = typeof sp.memberGroup === "string" ? sp.memberGroup : "";
  const includeAll = sp.includeAllTransitions === "true";

  const { from, to } = resolveRange(period);

  // Chama Prisma diretamente (sem fetch ao proprio endpoint), evitando depender
  // de NEXT_PUBLIC_APP_URL em producao.
  const data = await loadSummary({
    from,
    to,
    memberGroups: memberGroup ? [memberGroup] : [],
    includeAllTransitions: includeAll,
  });

  const showHistoryNotice =
    data.meta.firstEventAt && parseISO(data.meta.firstEventAt) > from;

  return (
    <div className="space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-neutral-100">Renovacoes de Matriculas</h1>
        <p className="text-sm text-neutral-500">
          Transicoes diarias entre ACTIVE e EXPIRED — quantas matriculas encerram e quantas voltam apos renovacao.
        </p>
      </header>

      {showHistoryNotice && data.meta.firstEventAt && (
        <div className="rounded-lg border border-amber-900/50 bg-amber-900/10 px-4 py-2 text-xs text-amber-300">
          Historico de transicoes disponivel a partir de{" "}
          {format(parseISO(data.meta.firstEventAt), "dd/MM/yyyy")}.
        </div>
      )}

      <TransitionsFilters memberGroups={data.meta.memberGroups} />

      <TransitionsKpiCards
        today={data.kpis.today}
        last7d={data.kpis.last7d}
        last30d={data.kpis.last30d}
      />

      <TransitionsChart daily={data.daily} includeAll={includeAll} />

      <TransitionsTable
        daily={data.daily}
        includeAll={includeAll}
        memberGroup={memberGroup || null}
      />
    </div>
  );
}
```

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: sem erros. **Se aparecer erro** sobre `searchParams` não ser Promise (ou ser Promise) — checar `node_modules/next/dist/docs/` ou exemplos em outras páginas do projeto. A assinatura para Next 16 está como Promise; ajustar se o resto do projeto usa outro padrão.

- [ ] **Step 3: Smoke test no navegador**

Com `npm run dev` rodando, abrir `http://localhost:3000/enrollments/transitions`.

Checagens:
- Página carrega sem erro
- KPI cards aparecem com valores (mesmo que zeros)
- Chart renderiza (área cinza com legendas Expiraram/Renovaram, mesmo sem dados)
- Tabela mostra 30 linhas (default)
- Filtro de período altera URL (`?period=7d`) e recarrega
- Filtro de turma popula com os memberGroups distintos da base (se houver eventos)
- Toggle "Incluir cancelamentos" mostra colunas e linhas extras no chart
- Sidebar destaca "Renovacoes" como ativo

Se houver eventos no banco (criados pelo script da Task 2 ou por um sync real após o deploy), clicar numa célula de número > 0 deve expandir a lista de alunos.

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/enrollments/transitions
git commit -m "feat(transitions): pagina /enrollments/transitions integrando cards, chart e tabela"
```

---

## Task 12: Integração final — popular base e verificar end-to-end

**Files:**
- (Nenhum arquivo novo; verificação ao vivo)

- [ ] **Step 1: Disparar um sync manual pra gerar transições reais**

Pré-condição: ambiente apontando pra base com matrículas já sincronizadas (não pode ser base vazia, senão não detecta mudança).

```bash
curl -X POST "http://localhost:3000/api/sync" -H "Content-Type: application/json"
```

Esperado: response 200, log do sync no terminal incluindo `transitions logged: N` (`N` pode ser 0 se nada mudou desde o último sync — esse é o comportamento esperado em base estável).

Forma alternativa de gerar transições sem depender do Curseduca: rodar de novo o script da Task 2 (`npx tsx scripts/verify-transitions-capture.ts`) e tirar os `deleteMany`/`delete` do final pra deixar evento residual. **Reverter o script** depois do teste.

- [ ] **Step 2: Conferir a página com dados reais**

Abrir `http://localhost:3000/enrollments/transitions`:
- KPI "Hoje" reflete a transição que acabou de ocorrer
- Linha de hoje na tabela mostra valor > 0
- Clicar na célula abre drill-down com o aluno correto
- Filtro de turma mostra a turma do evento gravado

- [ ] **Step 3: Build de produção**

Run: `npm run build`
Expected: build completa sem erros e sem warnings novos.

- [ ] **Step 4: Commit (se houve algum ajuste)**

Se a Task 12 não exigiu alteração de código (apenas verificação), pular este passo.

```bash
git status
# se houver mudanças:
git add -A
git commit -m "chore(transitions): ajustes finais pos-smoke-test"
```

---

## Done criteria

- [ ] Tabela `enrollment_status_changes` existe e tem os 3 índices
- [ ] Sync grava 1 linha por mudança real de `situation` (e não grava para enrollment novo)
- [ ] `/api/enrollments/transitions/summary` responde 200 com `kpis`, `daily`, `meta`
- [ ] `/api/enrollments/transitions/details` responde 200 com lista e calcula `daysExpiredBefore` corretamente
- [ ] Página renderiza header + filtros + 3 KPI cards + chart + tabela
- [ ] Filtros (período, turma, toggle cancelamentos) alteram URL e recarregam dados
- [ ] Drill-down inline carrega via fetch e mostra dados do aluno
- [ ] Sidebar tem "Renovacoes" como item ativo na rota `/enrollments/transitions`
- [ ] `npm run lint` e `npx tsc --noEmit` passam limpos
- [ ] `npm run build` passa
