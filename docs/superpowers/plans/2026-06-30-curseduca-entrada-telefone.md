# Colunas + 1ª Compra + Telefone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate each student's first purchase date (`min(enrollment.enrolledAt)`), use it to auto-fill the Supabase régua (`aluno.data_compra`), and optimize the Alunos list columns (add Entrada + Telefone, drop Segmento) plus surface the phone/WhatsApp in the ficha overview.

**Architecture:** A new `Student.firstPurchaseAt` field is populated by the Curseduca sync from the earliest enrollment; a sync step upserts it into Supabase `aluno.data_compra` (only when empty). The list page consumes `firstPurchaseAt` + `phone` (already returned by `/api/students`, which does `findMany` with `include`). No API route change needed.

**Tech Stack:** Next.js 16, React 19, Prisma 7 (client generated to `src/generated/prisma`), `pg` via `@/lib/ranking-db`, Tailwind, lucide-react, date-fns (already a dependency).

**Notes for the implementer:**
- Base branch: `feat/curseduca-entrada-telefone` (off `main`).
- **Local Postgres is DOWN in this environment (ECONNREFUSED)** — Prisma migrations and the sync CANNOT run here. `npx prisma generate` (which only reads the schema, no DB) DOES work and updates the client types so `tsc` passes. The actual column is added by the user later via `npx prisma db push` (or `migrate dev`) once their DB is up. State this in reports.
- The **ranking Supabase is reachable** — the `backfillDataCompra` step's Supabase upsert can be unit-tested against it directly, but it needs Postgres rows to feed it, so full end-to-end is deferred.
- No test runner. Verify with `npx tsc --noEmit` (ignore the KNOWN pre-existing errors: next.config.ts `eslint` key; whatsapp/chats/route.ts ×3), `npx eslint` on touched files, `npm run build`.
- `Student.cursEducaId` is `@unique`, so batched `ON CONFLICT (curseduca_id)` upserts won't hit intra-statement duplicate conflicts.

---

### Task 1: Prisma — `Student.firstPurchaseAt`

**Files:**
- Modify: `prisma/schema.prisma` (Student model)

- [ ] **Step 1: Add the field**

In `prisma/schema.prisma`, inside `model Student`, add this line next to the other CS date fields (e.g. right after `lastAccessAt    DateTime?`):

```prisma
  firstPurchaseAt DateTime?    @map("first_purchase_at")
```

- [ ] **Step 2: Regenerate the Prisma client (no DB needed)**

Run: `npx prisma generate`
Expected: "Generated Prisma Client" success. This updates `src/generated/prisma` types so `firstPurchaseAt` is known to TypeScript, without touching the database.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors (the client now includes `firstPurchaseAt`).

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat(sync): campo Student.firstPurchaseAt"
```

> The physical column is added by the user with `npx prisma db push` (or `npx prisma migrate dev -n first_purchase_at`) once local Postgres is running. Note this in the report — do NOT attempt to run it here (DB is down).

---

### Task 2: Sync — populate firstPurchaseAt + backfill Supabase data_compra

**Files:**
- Modify: `src/app/api/sync/route.ts`

- [ ] **Step 1: Add the import for the ranking client**

At the top of `src/app/api/sync/route.ts`, add to the imports:

```ts
import { withRankingClient } from "@/lib/ranking-db";
```

- [ ] **Step 2: Add the two helper functions**

Append these functions near the other sync helpers (e.g. after `updateStudentStatusFromEnrollments`):

```ts
// ==================== FIRST PURCHASE (1ª compra) ====================

/**
 * Consolida a 1ª compra por aluno = min(enrollment.enrolledAt) (o enrolledAt já é o boughtAt).
 */
async function updateFirstPurchase(): Promise<number> {
  const groups = await prisma.enrollment.groupBy({
    by: ["studentId"],
    _min: { enrolledAt: true },
  });
  let updated = 0;
  for (const g of groups) {
    if (!g._min.enrolledAt) continue;
    await prisma.student.update({
      where: { id: g.studentId },
      data: { firstPurchaseAt: g._min.enrolledAt },
    });
    updated++;
  }
  return updated;
}

/**
 * Alimenta aluno.data_compra (Supabase) a partir do firstPurchaseAt, SÓ quando data_compra
 * está vazio (coalesce preserva o que a Evê/n8n já definiu). Upsert por curseduca_id, em lotes.
 */
async function backfillDataCompra(): Promise<number> {
  const rows = await prisma.student.findMany({
    where: { cursEducaId: { not: null }, firstPurchaseAt: { not: null } },
    select: { cursEducaId: true, firstPurchaseAt: true },
  });
  if (rows.length === 0) return 0;

  const BATCH = 500;
  let written = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await withRankingClient(async (client) => {
      const values: string[] = [];
      const params: (string | Date)[] = [];
      chunk.forEach((r, idx) => {
        params.push(r.cursEducaId as string, r.firstPurchaseAt as Date);
        values.push(`($${idx * 2 + 1}, $${idx * 2 + 2}::timestamptz)`);
      });
      await client.query(
        `insert into aluno (curseduca_id, data_compra)
         values ${values.join(", ")}
         on conflict (curseduca_id) do update
           set data_compra = coalesce(aluno.data_compra, excluded.data_compra),
               updated_at = now()`,
        params
      );
    });
    written += chunk.length;
  }
  return written;
}
```

- [ ] **Step 3: Wire them into the POST flow**

In the `POST` handler, after Step 2.5 (`updateStudentStatusFromEnrollments`) and before Step 3 (Clint), add:

```ts
    // ========== STEP 2.6: Consolidar 1ª compra + alimentar régua ==========
    console.log("[Sync] Step 2.6: Consolidando 1ª compra por aluno...");
    try {
      const fp = await updateFirstPurchase();
      console.log(`[Sync] Step 2.6a: firstPurchaseAt atualizado em ${fp} alunos`);
      const bf = await backfillDataCompra();
      console.log(`[Sync] Step 2.6b: data_compra (Supabase) preenchido p/ ${bf} alunos`);
    } catch (err) {
      console.error("[Sync] Step 2.6 falhou (nao critico):", err);
    }
```

- [ ] **Step 4: Type-check + build**

Run: `npx tsc --noEmit && npm run build`
Expected: no new tsc errors; build succeeds. (The sync itself can't run here — local Postgres is down. Rely on tsc/build.)

- [ ] **Step 5: Commit**

```bash
git add src/app/api/sync/route.ts
git commit -m "feat(sync): 1a compra por aluno + backfill data_compra na regua"
```

---

### Task 3: Alunos list — colunas Balanceada (Entrada + Telefone, sem Segmento)

**Files:**
- Modify: `src/app/(dashboard)/students/page.tsx`

The `/api/students` route already returns every Student scalar (it does `findMany` with `include`), so `phone` and `firstPurchaseAt` arrive with no route change.

- [ ] **Step 1: Update the `Student` interface + add a date formatter, remove `segmentMap`**

In `src/app/(dashboard)/students/page.tsx`:

(a) In `interface Student`, add `firstPurchaseAt: string | null;` (after `progressPercent`). `phone` is already present.

(b) DELETE the `segmentMap` constant (the `const segmentMap: Record<string, string> = { ... };` block) — it becomes unused when the Segmento column is removed.

(c) Add a short date formatter next to the existing `timeAgo` function:

```tsx
function fmtDate(date: string | null) {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("pt-BR");
}
```

- [ ] **Step 2: Replace the table header row**

Replace the entire `<tr className="border-b border-neutral-800/60">…</tr>` inside `<thead>` with this (Balanceada order: Aluno · Status · Entrada · Health · Progresso · Telefone · CSM · Acesso · Ações):

```tsx
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Aluno</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Entrada</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Health</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Progresso</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Telefone</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">CSM</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Acesso</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Acoes</th>
              </tr>
```

- [ ] **Step 3: Bump the empty/loading `colSpan` from 8 to 9**

There are two `<td colSpan={8} …>` cells (the loading row and the empty row). Change BOTH to `colSpan={9}`.

- [ ] **Step 4: Replace the Segmento cell with Entrada, and add the Telefone cell**

In the `students.map((student) => (…))` row:

(a) Replace the Segmento `<td>`:
```tsx
                    <td className="px-4 py-3">
                      <span className="text-xs text-neutral-400">{segmentMap[student.segment] || student.segment}</span>
                    </td>
```
with the Entrada cell:
```tsx
                    <td className="px-4 py-3">
                      <span className="text-[11px] text-neutral-500">{fmtDate(student.firstPurchaseAt)}</span>
                    </td>
```

(b) Immediately AFTER the Progresso `<td>` (the one with `<ProgressBar value={student.progressPercent} …>`), INSERT the Telefone cell:
```tsx
                    <td className="px-4 py-3">
                      {student.phone ? (
                        <a
                          href={`https://wa.me/${student.phone.replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-primary-500"
                        >
                          <MessageCircle className="h-3 w-3" /> {student.phone}
                        </a>
                      ) : (
                        <span className="text-xs text-neutral-600">—</span>
                      )}
                    </td>
```
(The Entrada cell now sits between Status and Health; Health and Progresso stay; Telefone sits between Progresso and CSM. `MessageCircle` is already imported.)

- [ ] **Step 5: Type-check + lint + build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/page.tsx" && npm run build`
Expected: no new tsc errors; eslint clean (confirm `segmentMap` removal left no dangling reference); build succeeds.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(dashboard)/students/page.tsx"
git commit -m "feat(alunos): colunas Entrada + Telefone, remove Segmento"
```

---

### Task 4: Ficha — telefone/WhatsApp na Visão geral

**Files:**
- Modify: `src/app/(dashboard)/students/[id]/tabs/VisaoGeralTab.tsx`

- [ ] **Step 1: Add a phone line with WhatsApp link**

In `VisaoGeralTab.tsx`:

(a) Add `waLink` to the existing import from `@/lib/aluno-format`:
```tsx
import {
  faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT, fmtUsd, fmtPct, fmtDate, waLink,
} from "@/lib/aluno-format";
```

(b) Inside the "Alertas" `<Card>`, at the end of the bottom `<div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 …">` row (right after the atendimento `<span>`), add a phone item:
```tsx
          {student.phone && (
            <span className="inline-flex items-center gap-1">
              Telefone:
              {(() => {
                const wa = waLink(student.phone);
                return wa ? (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="text-primary-500 hover:underline">{student.phone}</a>
                ) : (
                  <span className="text-neutral-300">{student.phone}</span>
                );
              })()}
            </span>
          )}
```

- [ ] **Step 2: Type-check + lint + build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/[id]/tabs/VisaoGeralTab.tsx" && npm run build`
Expected: no new tsc errors; eslint clean; build succeeds.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/students/[id]/tabs/VisaoGeralTab.tsx"
git commit -m "feat(ficha): telefone/WhatsApp na Visao geral"
```

---

### Task 5: Final verification

**Files:** none

- [ ] **Step 1: Build + lint**

Run: `npm run build` (succeeds; `/students` + `/students/[id]` present) and `npx eslint "src/app/(dashboard)/students" src/app/api/sync/route.ts` (clean).

- [ ] **Step 2: Supabase-side sanity of the backfill SQL (optional, works here)**

The `backfillDataCompra` upsert can be sanity-checked against the ranking Supabase without Postgres by running its SQL shape once. Create `scripts/_bf.mjs`:
```js
import fs from "node:fs"; import pg from "pg";
const cs = fs.readFileSync(".env","utf8").match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 1, connectionTimeoutMillis: 10000 });
try {
  // usa um curseduca_id de teste; NÃO deve sobrescrever se já houver data_compra
  await pool.query(`insert into aluno (curseduca_id, data_compra) values ('CURS-BF-TEST','2020-01-01')
    on conflict (curseduca_id) do update set data_compra = coalesce(aluno.data_compra, excluded.data_compra), updated_at=now()`);
  let r = await pool.query("select data_compra from aluno where curseduca_id='CURS-BF-TEST'");
  console.log("insert:", r.rows[0].data_compra);
  await pool.query(`insert into aluno (curseduca_id, data_compra) values ('CURS-BF-TEST','2099-12-31')
    on conflict (curseduca_id) do update set data_compra = coalesce(aluno.data_compra, excluded.data_compra), updated_at=now()`);
  r = await pool.query("select data_compra from aluno where curseduca_id='CURS-BF-TEST'");
  console.log("nao-sobrescreve:", r.rows[0].data_compra); // deve continuar 2020
  await pool.query("delete from aluno where curseduca_id='CURS-BF-TEST'");
  console.log("limpo");
} catch(e){ console.log("ERR", e.message); } finally { await pool.end(); }
```
Run `node scripts/_bf.mjs && rm -f scripts/_bf.mjs`. Expected: `insert: 2020-...`, `nao-sobrescreve: 2020-...` (coalesce preserved the existing value), `limpo`. Do NOT commit the temp file.

- [ ] **Step 3: Document the Prisma/sync gap**

The column add (`npx prisma db push`), the sync run, and the list rendering with real data require local Postgres (down here). The user validates after `docker compose up -d db`:
1. `npx prisma db push` (or `migrate dev`) to add `first_purchase_at`.
2. Run a sync (Sincronizar Curseduca) — populates `firstPurchaseAt` + backfills `aluno.data_compra`.
3. Open `/students`: Entrada + Telefone columns filled, Segmento gone.
4. Open a ficha: régua de 90 dias now reflects the purchase date; Telefone/WhatsApp visible.

---

## Self-Review

**Spec coverage:**
- 1ª compra = min(enrolledAt) → Task 2 `updateFirstPurchase`. ✓
- Auto-feed régua (aluno.data_compra when empty) → Task 2 `backfillDataCompra` (coalesce). ✓
- `Student.firstPurchaseAt` field → Task 1. ✓
- List columns Balanceada (Entrada + Telefone, drop Segmento) → Task 3. ✓
- Telefone/WhatsApp na ficha (overview) → Task 4 (Cadastro tab + header already done in prior blocks). ✓
- API returns firstPurchaseAt + phone with no change (findMany+include) → noted in Task 3. ✓

**Placeholder scan:** No TBD/TODO; complete code per step; concrete commands + expected output. ✓

**Type consistency:** `firstPurchaseAt: DateTime?` (Prisma, Task 1) → serialized as `string | null` in the list `Student` interface (Task 3). `student.phone` (existing) used in Tasks 3 & 4. `fmtDate` (list, Task 3) is a local helper distinct from `@/lib/aluno-format`'s `fmtDate` (used in Task 4 via VisaoGeralTab) — no collision (different modules). `waLink` from `@/lib/aluno-format` (Task 4). `withRankingClient` from `@/lib/ranking-db` (Task 2). No duplicate `on conflict` intra-batch risk since `cursEducaId` is `@unique`. ✓
