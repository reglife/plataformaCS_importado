# Aluno Unificado — Bloco 2 (Escrita) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add write capability to the unified student detail: edit Cadastro & CS fields, force the student's phase (`fase_override`), and create a new student manually — writing identity to Prisma and ficha fields to the Supabase `aluno` (created on demand).

**Architecture:** A Supabase migration adds `fase_override` + a unique key on `curseduca_id` and rewrites `vw_aluno_estado` to expose `fase_auto` and `fase = coalesce(fase_override, fase_auto)`. `aluno-db.ts` gains `upsertAluno(cursEducaId, patch)`. A new `/api/aluno` route writes ficha fields; identity uses the existing `PATCH /api/students`. Client forms in the tabs POST then `router.refresh()` to re-render the server component.

**Tech Stack:** Next.js 16 (App Router, server actions NOT used — REST + router.refresh), React 19, Prisma, `pg` via `@/lib/aluno-db`, Tailwind, lucide-react.

**Notes for the implementer:**
- Base branch: create `feat/aluno-unificado-bloco2` off `main` (Bloco 1 is already merged to main).
- The ficha tables live in the **ranking Supabase** (reachable here). The Prisma `Student` lives in **local Postgres** which is DOWN in this environment (ECONNREFUSED). So: Supabase-side tasks (migration, `upsertAluno`, `/api/aluno`, Forçar fase) are fully runtime-testable; Prisma-side tasks (identity edit, Novo aluno) verify via `tsc`/`build` only — note that explicitly when you reach them.
- No test runner. Verify with `npx tsc --noEmit` (ignore the 4 KNOWN pre-existing errors: next.config.ts + whatsapp/chats/route.ts), `npx eslint` on touched files, `npm run build`, and Supabase queries.
- `pg` returns `numeric` as strings; `aluno-db.ts` casts to `::float8`. Keep that.
- Editable tab components become `"use client"`. They POST to the API then call `useRouter().refresh()`.

---

### Task 1: Supabase migration — `fase_override` + unique curseduca + view rewrite

**Files:**
- Create: `scripts/migrate-fase-override.mjs`

- [ ] **Step 1: Write the migration script**

Runs DDL against the ranking Supabase via `pg` (same pattern as `scripts/seed-aluno.mjs`). Idempotent. Adds the column + unique index, then DROP+CREATE the view exposing `fase_auto` and `fase`.

```js
import fs from "node:fs";
import pg from "pg";

const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });

const VIEW_SQL = `
create view vw_aluno_estado as
with ultimo_snap as (
  select distinct on (aluno_id)
         aluno_id, volume, volume_treinos, spots_concluidos, profit, referencia
  from aluno_snapshot_quinzenal
  order by aluno_id, referencia desc
),
calc as (
  select
    a.id, a.nome, a.whatsapp, a.email,
    a.curseduca_id, a.sharkscope_nick, a.reglifesim_id,
    a.data_compra, a.data_ingresso,
    a.forms_status, a.forms_respondido_em, a.plano_gerado,
    a.volume_recente, a.volume_treinos, a.spots_total, a.spots_concluidos,
    a.profit_recente, a.sinais_atualizado_em,
    a.status_atendimento, a.responsavel_humano, a.resgate_forms_toques,
    a.ultimo_resgate_em, a.ultimo_checkin_em, a.proximo_checkin_em,
    a.created_at, a.updated_at,
    a.fase_override,
    (now()::date - a.data_compra::date) as dias_desde_compra,
    case
      when a.data_compra is null then 'sem_data'
      when (now()::date - a.data_compra::date) between 0  and 7  then 'ativacao'
      when (now()::date - a.data_compra::date) between 8  and 30 then 'rotina'
      when (now()::date - a.data_compra::date) between 31 and 60 then 'acompanhamento'
      when (now()::date - a.data_compra::date) between 61 and 90 then 'consolidacao'
      else 'pos_onboarding'
    end as fase_auto,
    case when coalesce(a.spots_total,0) > 0
         then round(100.0 * a.spots_concluidos / a.spots_total, 1)
         else null end as pct_plano,
    (a.forms_status = 'pendente'
       and (now()::date - coalesce(a.data_compra::date, now()::date)) >= 4) as flag_forms_pendente,
    (coalesce(a.volume_recente,0) < 5
       or coalesce(a.profit_recente,0) < 0
       or coalesce(a.volume_treinos,0) < 2) as flag_risco,
    (coalesce(a.spots_concluidos,0) >= coalesce(a.spots_total,1) * 0.70
       and s.profit is not null
       and coalesce(a.profit_recente,0) > s.profit
       and coalesce(a.volume_recente,0) >= coalesce(s.volume,0)) as flag_alto_potencial
  from aluno a
  left join ultimo_snap s on s.aluno_id = a.id
)
select
  calc.*,
  coalesce(calc.fase_override, calc.fase_auto) as fase
from calc;
`;

async function main() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`
      alter table aluno
        add column if not exists fase_override text
        check (fase_override in ('ativacao','rotina','acompanhamento','consolidacao','pos_onboarding'))
    `);
    await client.query(`create unique index if not exists uq_aluno_curseduca on aluno (curseduca_id)`);
    await client.query(`drop view if exists vw_aluno_estado`);
    await client.query(VIEW_SQL);
    await client.query("commit");
    console.log("Migração OK: fase_override + uq_aluno_curseduca + view recriada.");
  } catch (e) {
    await client.query("rollback");
    console.error("Migração FALHOU:", e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
```

- [ ] **Step 2: Run it**

Run: `node scripts/migrate-fase-override.mjs`
Expected: `Migração OK: fase_override + uq_aluno_curseduca + view recriada.`

- [ ] **Step 3: Verify the view exposes fase / fase_auto / fase_override and override wins**

Create `scripts/_t1.mjs`:

```js
import fs from "node:fs"; import pg from "pg";
const cs = fs.readFileSync(".env","utf8").match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 1, connectionTimeoutMillis: 10000 });
try {
  let r = await pool.query("select fase, fase_auto, fase_override from vw_aluno_estado where curseduca_id='CURS-1003'");
  console.log("antes:", JSON.stringify(r.rows[0])); // fase==fase_auto, override null
  await pool.query("update aluno set fase_override='pos_onboarding' where curseduca_id='CURS-1003'");
  r = await pool.query("select fase, fase_auto, fase_override from vw_aluno_estado where curseduca_id='CURS-1003'");
  console.log("override:", JSON.stringify(r.rows[0])); // fase=='pos_onboarding', fase_auto unchanged
  await pool.query("update aluno set fase_override=null where curseduca_id='CURS-1003'"); // restore
  console.log("restaurado");
} catch(e){ console.log("ERR", e.message); } finally { await pool.end(); }
```

Run: `node scripts/_t1.mjs && rm -f scripts/_t1.mjs`
Expected: `antes` shows `fase` equal to `fase_auto` and `fase_override: null`; `override` shows `fase: "pos_onboarding"` while `fase_auto` keeps the derived value; then `restaurado`.

- [ ] **Step 4: Commit**

```bash
git add scripts/migrate-fase-override.mjs
git commit -m "feat(bloco2): migracao fase_override + unique curseduca + view"
```

---

### Task 2: `aluno-db.ts` — expose new fields + `upsertAluno`

**Files:**
- Modify: `src/lib/aluno-db.ts`

- [ ] **Step 1: Add `fase_auto` and `fase_override` to the type and SELECT**

In `interface AlunoEstado`, add after the `fase: string;` line:

```ts
  fase_auto: string;
  fase_override: string | null;
```

In the `ALUNO_ESTADO_SELECT` constant, add these two projections (right after the `fase,` line):

```ts
    fase,
    fase_auto,
    fase_override,
```

- [ ] **Step 2: Add the `upsertAluno` writer**

Append to `src/lib/aluno-db.ts`. It upserts by `curseduca_id` using the unique index from Task 1, restricted to an allow-list of editable columns.

```ts
// Colunas que o front pode escrever na ficha (Supabase). Tudo fora disso é ignorado.
const ALUNO_EDITABLE = new Set([
  "nome", "whatsapp", "email",
  "data_compra", "data_ingresso",
  "sharkscope_nick", "reglifesim_id",
  "status_atendimento", "responsavel_humano",
  "forms_status", "fase_override",
]);

export async function upsertAluno(
  cursEducaId: string,
  patch: Record<string, string | null>
): Promise<{ id: string }> {
  const cols: string[] = [];
  const vals: (string | null)[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (ALUNO_EDITABLE.has(k)) {
      cols.push(k);
      vals.push(v === "" ? null : v);
    }
  }
  return withRankingClient(async (client) => {
    if (cols.length === 0) {
      // nada pra escrever além da chave — garante a existência da linha
      const r = await client.query<{ id: string }>(
        `insert into aluno (curseduca_id) values ($1)
         on conflict (curseduca_id) do update set updated_at = now()
         returning id`,
        [cursEducaId]
      );
      return r.rows[0];
    }
    const insertCols = ["curseduca_id", ...cols];
    const insertParams = insertCols.map((_, i) => `$${i + 1}`);
    const updateSet = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
    const r = await client.query<{ id: string }>(
      `insert into aluno (${insertCols.join(", ")})
       values (${insertParams.join(", ")})
       on conflict (curseduca_id) do update set ${updateSet}, updated_at = now()
       returning id`,
      [cursEducaId, ...vals]
    );
    return r.rows[0];
  });
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Runtime test the upsert + new view fields**

Create `scripts/_t2.mjs`:

```js
import fs from "node:fs"; import pg from "pg";
const cs = fs.readFileSync(".env","utf8").match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 1, connectionTimeoutMillis: 10000 });
try {
  // simula upsert: cria/atualiza uma ficha de teste por curseduca_id
  const key = "CURS-TESTE-UPSERT";
  await pool.query(
    `insert into aluno (curseduca_id, sharkscope_nick) values ($1,'nick1')
     on conflict (curseduca_id) do update set sharkscope_nick='nick2', updated_at=now()`, [key]);
  let r = await pool.query("select sharkscope_nick from aluno where curseduca_id=$1", [key]);
  console.log("insert:", r.rows[0].sharkscope_nick); // nick1
  await pool.query(
    `insert into aluno (curseduca_id, sharkscope_nick) values ($1,'x')
     on conflict (curseduca_id) do update set sharkscope_nick='nick2', updated_at=now()`, [key]);
  r = await pool.query("select sharkscope_nick from aluno where curseduca_id=$1", [key]);
  console.log("update:", r.rows[0].sharkscope_nick); // nick2
  await pool.query("delete from aluno where curseduca_id=$1", [key]); // cleanup
  console.log("limpo");
} catch(e){ console.log("ERR", e.message); } finally { await pool.end(); }
```

Run: `node scripts/_t2.mjs && rm -f scripts/_t2.mjs`
Expected: `insert: nick1`, `update: nick2`, `limpo` — proving the ON CONFLICT (curseduca_id) upsert works.

- [ ] **Step 5: Commit**

```bash
git add src/lib/aluno-db.ts
git commit -m "feat(bloco2): fase_auto/fase_override no tipo + upsertAluno"
```

---

### Task 3: Write API — `POST /api/aluno`

**Files:**
- Create: `src/app/api/aluno/route.ts`

- [ ] **Step 1: Write the route**

```ts
import { NextRequest, NextResponse } from "next/server";
import { upsertAluno } from "@/lib/aluno-db";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const cursEducaId: string | undefined = body.cursEducaId;
    const patch: Record<string, string | null> = body.patch ?? {};
    if (!cursEducaId) {
      return NextResponse.json({ error: "cursEducaId obrigatório" }, { status: 400 });
    }
    const res = await upsertAluno(cursEducaId, patch);
    return NextResponse.json({ ok: true, id: res.id });
  } catch (error) {
    console.error("Upsert aluno error:", error);
    return NextResponse.json({ error: "Falha ao salvar ficha" }, { status: 500 });
  }
}
```

- [ ] **Step 2: Type-check + build**

Run: `npx tsc --noEmit && npm run build`
Expected: no new tsc errors; build succeeds; `/api/aluno` appears in the route output.

- [ ] **Step 3: Runtime test the endpoint**

With `npm run dev` running: 
`curl -s -X POST http://localhost:3000/api/aluno -H "Content-Type: application/json" -d '{"cursEducaId":"CURS-1003","patch":{"status_atendimento":"ok"}}'`
Expected: `{"ok":true,"id":"..."}` (Carla's aluno id). Then confirm with
`curl -s -X POST http://localhost:3000/api/aluno -H "Content-Type: application/json" -d '{"patch":{}}'` → `{"error":"cursEducaId obrigatório"}` (400). Stop dev.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/aluno/route.ts
git commit -m "feat(bloco2): POST /api/aluno (escrita da ficha)"
```

---

### Task 4: "Forçar fase" control in the Performance & Fase tab

**Files:**
- Create: `src/app/(dashboard)/students/[id]/tabs/FaseControl.tsx` (client)
- Modify: `src/app/(dashboard)/students/[id]/tabs/PerformanceFaseTab.tsx`

- [ ] **Step 1: Write `FaseControl.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FASE_ORDER, faseLabel } from "@/lib/aluno-format";
import { Loader2 } from "lucide-react";

interface Props {
  cursEducaId: string | null;
  faseAuto: string;
  faseOverride: string | null;
}

export function FaseControl({ cursEducaId, faseAuto, faseOverride }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!cursEducaId) {
    return <p className="text-[11px] text-neutral-600">Defina o Curseduca ID (aba Cadastro) pra controlar a fase.</p>;
  }

  async function save(value: string | null) {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/aluno", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cursEducaId, patch: { fase_override: value } }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Erro");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-neutral-500">
        Fase automática: <span className="text-neutral-300">{faseLabel(faseAuto)}</span>
      </span>
      <div className="flex-1" />
      <select
        value={faseOverride ?? ""}
        disabled={saving}
        onChange={(e) => save(e.target.value || null)}
        className="rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-200"
      >
        <option value="">Automática (sem override)</option>
        {FASE_ORDER.map((f) => (
          <option key={f} value={f}>Forçar: {faseLabel(f)}</option>
        ))}
      </select>
      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-500" />}
      {err && <span className="text-[11px] text-destructive-500">{err}</span>}
    </div>
  );
}
```

- [ ] **Step 2: Render it in `PerformanceFaseTab.tsx`**

In `PerformanceFaseTab.tsx`: add the import at the top:

```tsx
import { FaseControl } from "./FaseControl";
```

Then inside the "Régua de 90 dias" `<Card>`, immediately AFTER the closing `</div>` of the dates row (the `<div className="mt-4 flex flex-wrap gap-x-6 ...">...</div>` block), add:

```tsx
        <div className="mt-4 border-t border-neutral-800/40 pt-3">
          <FaseControl cursEducaId={aluno.curseduca_id} faseAuto={aluno.fase_auto} faseOverride={aluno.fase_override} />
        </div>
```

(`aluno` is non-null inside this branch — the early-return guard handles the null case.)

- [ ] **Step 3: Type-check + lint + build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/[id]/tabs/FaseControl.tsx" "src/app/(dashboard)/students/[id]/tabs/PerformanceFaseTab.tsx" && npm run build`
Expected: no new tsc errors; eslint clean; build succeeds.

- [ ] **Step 4: Runtime test (Supabase-backed, works here)**

This path needs a student whose `cursEducaId` matches a seeded aluno. Since the local Postgres (student source) is DOWN, you cannot load `/students/[id]` end-to-end. Verify the WRITE path instead via the API (already covered in Task 3) and rely on tsc/build for the component. Note this limitation in your report.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/students/[id]/tabs/FaseControl.tsx" "src/app/(dashboard)/students/[id]/tabs/PerformanceFaseTab.tsx"
git commit -m "feat(bloco2): controle Forcar fase na aba Performance"
```

---

### Task 5: Editable "Cadastro & CS" tab

Convert the read-only tab into a client form: identity/CS fields PATCH `/api/students` (existing route, takes `{ id, ...data }`); ficha fields POST `/api/aluno`.

**Files:**
- Rewrite: `src/app/(dashboard)/students/[id]/tabs/CadastroCsTab.tsx` (now `"use client"`)

- [ ] **Step 1: Rewrite the tab as an editable form**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Loader2, Check } from "lucide-react";

function Field({ label, value, onChange, mono, type = "text" }: {
  label: string; value: string; onChange: (v: string) => void; mono?: boolean; type?: string;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="text-neutral-500 shrink-0">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-900/60 px-2 py-1 text-right text-neutral-200 focus:border-neutral-600 focus:outline-none ${mono ? "font-mono text-[11px]" : ""}`}
      />
    </label>
  );
}

export function CadastroCsTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // identidade (Prisma)
  const [name, setName] = useState(student.name);
  const [email, setEmail] = useState(student.email);
  const [phone, setPhone] = useState(student.phone ?? "");
  const [document, setDocument] = useState(student.document ?? "");
  const [cursEducaId, setCursEducaId] = useState(student.cursEducaId ?? "");
  // ficha (Supabase)
  const [sharkscope, setSharkscope] = useState(aluno?.sharkscope_nick ?? "");
  const [reglifesim, setReglifesim] = useState(aluno?.reglifesim_id ?? "");

  async function save() {
    setSaving(true);
    setErr(null);
    setSavedAt(false);
    try {
      const r1 = await fetch("/api/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: student.id,
          name, email,
          phone: phone || null,
          document: document || null,
          cursEducaId: cursEducaId || null,
        }),
      });
      if (!r1.ok) throw new Error("Falha ao salvar identidade");

      // ficha só se houver curseduca_id pra costurar
      if (cursEducaId) {
        const r2 = await fetch("/api/aluno", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cursEducaId,
            patch: { sharkscope_nick: sharkscope || null, reglifesim_id: reglifesim || null },
          }),
        });
        if (!r2.ok) throw new Error("Falha ao salvar ficha");
      }
      setSavedAt(true);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Identidade & CS</p>
          <div className="divide-y divide-neutral-800/40">
            <Field label="Nome" value={name} onChange={setName} />
            <Field label="Email" value={email} onChange={setEmail} />
            <Field label="Telefone" value={phone} onChange={setPhone} />
            <Field label="Documento" value={document} onChange={setDocument} />
          </div>
          <p className="mt-3 text-[11px] text-neutral-600">CSM e tags: gestão dedicada fica fora deste form (Bloco 2 é cadastro básico).</p>
        </Card>

        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Chaves & Ficha</p>
          <div className="divide-y divide-neutral-800/40">
            <Field label="Curseduca ID" value={cursEducaId} onChange={setCursEducaId} mono />
            <Field label="SharkScope nick" value={sharkscope} onChange={setSharkscope} mono />
            <Field label="RegLife Sim ID" value={reglifesim} onChange={setReglifesim} mono />
          </div>
          {!cursEducaId && (
            <p className="mt-3 text-[11px] text-warning-500">Sem Curseduca ID, os campos de ficha (SharkScope/Sim) não são salvos — defina o ID primeiro.</p>
          )}
        </Card>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-4 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {saving ? "Salvando..." : "Salvar"}
        </button>
        {savedAt && <span className="text-xs text-success-500">Salvo ✓</span>}
        {err && <span className="text-xs text-destructive-500">{err}</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Type-check + lint + build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/[id]/tabs/CadastroCsTab.tsx" && npm run build`
Expected: no new tsc errors; eslint clean; build succeeds. (The page `page.tsx` already passes `student` + `aluno` to this tab — the props shape is unchanged, so no page edit is needed.)

- [ ] **Step 3: Runtime note**

The identity save hits `PATCH /api/students` (local Postgres → DOWN here) so it can't be exercised end-to-end in this environment; the ficha save hits `/api/aluno` (Supabase → works). Verify build/tsc and note the DB limitation. The `/api/aluno` half is already proven in Task 3.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(dashboard)/students/[id]/tabs/CadastroCsTab.tsx"
git commit -m "feat(bloco2): aba Cadastro & CS editavel (identidade + ficha)"
```

---

### Task 6: "Novo aluno" on the list

Adds a header button on `/students` that opens a small modal to create a student (POST `/api/students`, existing route) with a generated `cursEducaId` when none is given, then navigates to the new detail.

**Files:**
- Create: `src/app/(dashboard)/students/NovoAlunoButton.tsx` (client)
- Modify: `src/app/(dashboard)/students/page.tsx` (render the button in the header)

- [ ] **Step 1: Write `NovoAlunoButton.tsx`**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Loader2, X } from "lucide-react";

export function NovoAlunoButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  async function create() {
    setSaving(true);
    setErr(null);
    try {
      // gera um curseduca_id manual quando o aluno nao vem da Curseduca
      const cursEducaId = `MANUAL-${crypto.randomUUID().slice(0, 8)}`;
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, phone: phone || null, cursEducaId }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Erro");
      const student = await res.json();
      router.push(`/students/${student.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao criar");
      setSaving(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-3 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400"
      >
        <UserPlus className="h-3.5 w-3.5" /> Novo aluno
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => !saving && setOpen(false)}>
          <div className="m-4 w-full max-w-md rounded-2xl border border-neutral-800/60 bg-background-secondary p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-neutral-50">Novo aluno</h3>
              <button onClick={() => setOpen(false)} className="text-neutral-500 hover:text-neutral-300"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2">
              <input autoFocus placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
              <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
              <input placeholder="Telefone (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
            </div>
            {err && <p className="mt-2 text-xs text-destructive-500">{err}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setOpen(false)} disabled={saving} className="rounded-lg px-3 py-2 text-xs text-neutral-400 hover:text-neutral-200">Cancelar</button>
              <button onClick={create} disabled={saving || !name || !email}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-4 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                {saving ? "Criando..." : "Criar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

- [ ] **Step 2: Render the button in the list header**

In `src/app/(dashboard)/students/page.tsx`, add the import near the top:

```tsx
import { NovoAlunoButton } from "./NovoAlunoButton";
```

Then place `<NovoAlunoButton />` in the page header's action row. Find the header action container — the `<div className="flex items-center gap-2">` that wraps the "Exportar CSV" button and the sync button group (near the top of the returned JSX) — and add `<NovoAlunoButton />` as the FIRST child of that div:

```tsx
        <div className="flex items-center gap-2">
          <NovoAlunoButton />
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
```

- [ ] **Step 3: Type-check + lint + build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/NovoAlunoButton.tsx" "src/app/(dashboard)/students/page.tsx" && npm run build`
Expected: no new tsc errors; eslint clean; build succeeds.

- [ ] **Step 4: Runtime note**

Creating a student writes to local Postgres (DOWN here), so end-to-end create can't run in this environment — verify via tsc/build and note it. The POST `/api/students` route already exists and is unchanged in shape.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/students/NovoAlunoButton.tsx" "src/app/(dashboard)/students/page.tsx"
git commit -m "feat(bloco2): botao Novo aluno na lista"
```

---

### Task 7: Final verification

**Files:** none

- [ ] **Step 1: Build + lint**

Run: `npm run build` (succeeds; `/api/aluno` present) and `npx eslint "src/app/(dashboard)/students" src/lib/aluno-db.ts src/app/api/aluno` (clean).

- [ ] **Step 2: Supabase-side end-to-end (works here)**

With `npm run dev`:
- Force phase: `curl -s -X POST http://localhost:3000/api/aluno -H "Content-Type: application/json" -d '{"cursEducaId":"CURS-1003","patch":{"fase_override":"pos_onboarding"}}'` → `{"ok":true,...}`; verify with a query that `vw_aluno_estado.fase` for CURS-1003 is now `pos_onboarding` and `fase_auto` is unchanged; then clear it: `... -d '{"cursEducaId":"CURS-1003","patch":{"fase_override":null}}'`.
- Confirm the allow-list blocks unknown columns: `... -d '{"cursEducaId":"CURS-1003","patch":{"id":"hack","status_atendimento":"ok"}}'` → succeeds but only `status_atendimento` changes (the `id` key is not in `ALUNO_EDITABLE`).

- [ ] **Step 3: Prisma-side (document the gap)**

Identity edit and Novo aluno write to local Postgres, which is DOWN in this environment. They are verified by `tsc`/`build` only. The user validates end-to-end after `docker compose up -d db`: create a student via "Novo aluno", edit fields in Cadastro & CS, and force a phase, confirming each persists and the page re-renders.

---

## Self-Review

**Spec coverage (Bloco 2):**
- `fase_override` column + view `coalesce(fase_override, fase_auto)` → Task 1. ✓
- `aluno-db` exposes fase_auto/fase_override + `upsertAluno` → Task 2. ✓
- Ficha write endpoint → Task 3 (`/api/aluno`). ✓
- "Forçar fase" control → Task 4. ✓
- Editable Cadastro & CS (identity→Prisma PATCH, ficha→/api/aluno) → Task 5. ✓
- "Novo aluno" (create Student + generated cursEducaId; ficha created lazily on first ficha edit) → Task 6. ✓
- Writes go to the correct DB per field; on-demand aluno creation via upsert → Tasks 2/3/5. ✓

**Placeholder scan:** No TBD/TODO; complete code in every step; concrete commands + expected output. ✓

**Type consistency:** `AlunoEstado` gains `fase_auto`/`fase_override` (Task 2), consumed by `FaseControl` (Task 4). `upsertAluno(cursEducaId, patch)` (Task 2) matches `/api/aluno` (Task 3) and both client callers (Tasks 4, 5). `PATCH /api/students` body `{ id, ...data }` matches the existing route. `crypto.randomUUID()` is available in the browser (client component, Task 6). The `ALUNO_EDITABLE` allow-list gates `fase_override`, `sharkscope_nick`, `reglifesim_id`, `status_atendimento` — all written by the UI. ✓

**Decisions baked in (flag for user):**
- "Novo aluno" generates `MANUAL-<8hex>` as `cursEducaId` so the ficha can be keyed; the `aluno` row is created lazily on the first ficha edit / forced phase (consistent with Bloco 1's empty-state design).
- CSM assignment and tag management are NOT in this form (kept to basic cadastro); can be a follow-up.
```
