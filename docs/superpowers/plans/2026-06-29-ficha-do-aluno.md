# Ficha do Aluno Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a read-only "ficha do aluno" section that reads `vw_aluno_estado` (+ `aluno_snapshot_quinzenal`) from the ranking Supabase and shows each student's phase, flags, performance signals and biweekly evolution.

**Architecture:** Server components (`dynamic = "force-dynamic"`, `runtime = "nodejs"`) call a new `src/lib/aluno-db.ts` (reusing `withRankingClient` from `ranking-db.ts`) and pass plain data to client/presentation components — exactly the `gestao-profit` pattern. No API routes, no Prisma (this model lives in the ranking DB, parallel to Prisma's `Student`).

**Tech Stack:** Next.js 16 (App Router, async `params`), React 19, `pg`, recharts, Tailwind v4, lucide-react. No test runner exists in this repo — each task is verified with `npx tsc --noEmit`, `npm run lint`, throwaway DB query scripts, and a visual check in `npm run dev`.

**Notes for the implementer:**
- `pg` returns `numeric` columns as **strings**. The lib casts them to `::float8` so they arrive as JS numbers. Don't remove those casts.
- `date`/`timestamptz` columns are cast to `::text` so they arrive as strings (avoids UTC drift, mirrors `ranking-db.ts`). All temporal fields are typed `string | null` and formatted in the UI.
- Client components must import lib types with `import type { ... }` (never a value import) — otherwise `pg` gets bundled into the client. Mirror `EvolutionTab.tsx`.
- The `aluno` table is currently empty; Task 2 seeds test rows so everything is visible.

---

### Task 1: Data layer — `src/lib/aluno-db.ts`

**Files:**
- Create: `src/lib/aluno-db.ts`

- [ ] **Step 1: Write the data layer**

```ts
import { withRankingClient } from "@/lib/ranking-db";

export interface AlunoEstado {
  id: string;
  nome: string | null;
  whatsapp: string | null;
  email: string | null;
  curseduca_id: string | null;
  sharkscope_nick: string | null;
  reglifesim_id: string | null;
  data_compra: string | null;
  data_ingresso: string | null;
  forms_status: string;
  forms_respondido_em: string | null;
  plano_gerado: boolean;
  volume_recente: number | null;
  volume_treinos: number | null;
  spots_total: number | null;
  spots_concluidos: number | null;
  profit_recente: number | null;
  sinais_atualizado_em: string | null;
  status_atendimento: string;
  responsavel_humano: string | null;
  resgate_forms_toques: number;
  ultimo_resgate_em: string | null;
  ultimo_checkin_em: string | null;
  proximo_checkin_em: string | null;
  created_at: string;
  updated_at: string;
  dias_desde_compra: number | null;
  fase: string;
  pct_plano: number | null;
  flag_forms_pendente: boolean;
  flag_risco: boolean;
  flag_alto_potencial: boolean;
}

export interface AlunoSnapshot {
  id: string;
  aluno_id: string;
  referencia: string;
  volume: number | null;
  volume_treinos: number | null;
  spots_concluidos: number | null;
  profit: number | null;
  created_at: string;
}

// numeric -> ::float8 (chega como number); date/timestamptz -> ::text (chega como string)
const ALUNO_ESTADO_SELECT = `
  select
    id, nome, whatsapp, email,
    curseduca_id, sharkscope_nick, reglifesim_id,
    data_compra::text          as data_compra,
    data_ingresso::text        as data_ingresso,
    forms_status,
    forms_respondido_em::text  as forms_respondido_em,
    plano_gerado,
    volume_recente, volume_treinos, spots_total, spots_concluidos,
    profit_recente::float8     as profit_recente,
    sinais_atualizado_em::text as sinais_atualizado_em,
    status_atendimento, responsavel_humano,
    resgate_forms_toques,
    ultimo_resgate_em::text    as ultimo_resgate_em,
    ultimo_checkin_em::text    as ultimo_checkin_em,
    proximo_checkin_em::text   as proximo_checkin_em,
    created_at::text           as created_at,
    updated_at::text           as updated_at,
    dias_desde_compra,
    fase,
    pct_plano::float8          as pct_plano,
    flag_forms_pendente, flag_risco, flag_alto_potencial
  from vw_aluno_estado
`;

export async function listAlunoEstado(): Promise<AlunoEstado[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} order by nome nulls last`
    );
    return res.rows;
  });
}

export async function getAlunoEstado(id: string): Promise<AlunoEstado | null> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} where id = $1`,
      [id]
    );
    return res.rows[0] ?? null;
  });
}

export async function getAlunoSnapshots(id: string): Promise<AlunoSnapshot[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoSnapshot>(
      `select
         id, aluno_id,
         referencia::text as referencia,
         volume, volume_treinos, spots_concluidos,
         profit::float8   as profit,
         created_at::text as created_at
       from aluno_snapshot_quinzenal
       where aluno_id = $1
       order by referencia asc`,
      [id]
    );
    return res.rows;
  });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Runtime smoke-test against the real DB**

Create `scripts/_smoke_aluno.mjs`:

```js
import fs from "node:fs";
import pg from "pg";
const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });
try {
  const r = await pool.query("select count(*)::int n from vw_aluno_estado");
  console.log("vw_aluno_estado OK, rows =", r.rows[0].n);
} catch (e) { console.log("ERR", e.message); } finally { await pool.end(); }
```

Run: `node scripts/_smoke_aluno.mjs && rm -f scripts/_smoke_aluno.mjs`
Expected: `vw_aluno_estado OK, rows = 0` (no error). Then the temp file is deleted.

- [ ] **Step 4: Commit**

```bash
git add src/lib/aluno-db.ts
git commit -m "feat(ficha-aluno): camada de dados lendo vw_aluno_estado"
```

---

### Task 2: Seed de teste — `scripts/seed-aluno.mjs`

**Files:**
- Create: `scripts/seed-aluno.mjs`

- [ ] **Step 1: Write the seed script**

Inserts 3 test students (one per relevant state) plus biweekly snapshots. Idempotent: deletes prior test rows (identified by `email` ending in `@teste.reglife`) before inserting. Snapshots cascade-delete with their `aluno`.

```js
import fs from "node:fs";
import pg from "pg";

const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });

async function main() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // limpa seeds anteriores (snapshots caem via on delete cascade)
    await client.query("delete from aluno where email like '%@teste.reglife'");

    // 1) Ana — Ativação, forms pendente (flag_forms_pendente)
    const ana = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, resgate_forms_toques, proximo_checkin_em)
       values
         ('Ana Souza (teste)', '5551990000001', 'ana@teste.reglife', 'CURS-1001',
          'ana_ss', 'SIM-1001',
          now() - interval '5 days', now() - interval '5 days', 'pendente',
          3, 1, 8, 1, 40.50, now() - interval '1 day',
          'eve', 1, (now() + interval '2 days')::date)
       returning id`
    );

    // 2) Bruno — Acompanhamento, em risco (flag_risco: volume baixo + profit negativo)
    const bruno = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status, forms_respondido_em, plano_gerado,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, responsavel_humano, ultimo_checkin_em, proximo_checkin_em)
       values
         ('Bruno Lima (teste)', '5551990000002', 'bruno@teste.reglife', 'CURS-1002',
          'bruno_ss', 'SIM-1002',
          now() - interval '40 days', now() - interval '39 days', 'respondido',
          now() - interval '38 days', true,
          2, 1, 10, 3, -150.00, now() - interval '2 days',
          'humano', 'Carla', now() - interval '6 days', (now() + interval '1 day')::date)
       returning id`
    );

    // 3) Carla — Consolidação, alto potencial (plano em dia + profit subindo vs snapshot)
    const carla = await client.query(
      `insert into aluno
         (nome, whatsapp, email, curseduca_id, sharkscope_nick, reglifesim_id,
          data_compra, data_ingresso, forms_status, forms_respondido_em, plano_gerado,
          volume_recente, volume_treinos, spots_total, spots_concluidos,
          profit_recente, sinais_atualizado_em,
          status_atendimento, ultimo_checkin_em, proximo_checkin_em)
       values
         ('Carla Dias (teste)', '5551990000003', 'carla@teste.reglife', 'CURS-1003',
          'carla_ss', 'SIM-1003',
          now() - interval '70 days', now() - interval '69 days', 'respondido',
          now() - interval '68 days', true,
          32, 6, 10, 8, 540.00, now() - interval '1 day',
          'ok', now() - interval '3 days', (now() + interval '7 days')::date)
       returning id`
    );

    const anaId = ana.rows[0].id;
    const brunoId = bruno.rows[0].id;
    const carlaId = carla.rows[0].id;

    // snapshots quinzenais (referencia = segundas) p/ alimentar o gráfico de evolução
    const snaps = [
      // Bruno: profit caindo
      [brunoId, "42 days", 8, 3, 1, 120.0],
      [brunoId, "28 days", 6, 2, 2, 40.0],
      [brunoId, "14 days", 4, 1, 3, -150.0],
      // Carla: evolução positiva (último snapshot < profit_recente atual => flag_alto_potencial)
      [carlaId, "56 days", 20, 3, 3, 150.0],
      [carlaId, "42 days", 24, 4, 5, 280.0],
      [carlaId, "28 days", 28, 5, 6, 380.0],
      [carlaId, "14 days", 30, 6, 7, 420.0],
      // Ana: 1 snapshot recente
      [anaId, "14 days", 2, 1, 0, 10.0],
    ];
    for (const [id, ago, volume, treinos, spots, profit] of snaps) {
      await client.query(
        `insert into aluno_snapshot_quinzenal
           (aluno_id, referencia, volume, volume_treinos, spots_concluidos, profit)
         values ($1, (date_trunc('week', now() - ($2)::interval))::date, $3, $4, $5, $6)
         on conflict (aluno_id, referencia) do nothing`,
        [id, ago, volume, treinos, spots, profit]
      );
    }

    await client.query("commit");
    console.log("Seed OK: 3 alunos de teste + snapshots inseridos.");
  } catch (e) {
    await client.query("rollback");
    console.error("Seed FALHOU:", e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
```

- [ ] **Step 2: Run the seed**

Run: `node scripts/seed-aluno.mjs`
Expected: `Seed OK: 3 alunos de teste + snapshots inseridos.`

- [ ] **Step 3: Verify via the data layer query**

Create `scripts/_verify_seed.mjs`:

```js
import fs from "node:fs";
import pg from "pg";
const cs = fs.readFileSync(".env", "utf8")
  .match(/SUPABASE_RANKING_DATABASE_URL\s*=\s*"?([^"\n]+)"?/)[1];
const pool = new pg.Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 10000 });
try {
  const r = await pool.query(
    `select nome, fase, flag_forms_pendente, flag_risco, flag_alto_potencial, pct_plano
     from vw_aluno_estado where email like '%@teste.reglife' order by nome`
  );
  console.table(r.rows);
} catch (e) { console.log("ERR", e.message); } finally { await pool.end(); }
```

Run: `node scripts/_verify_seed.mjs && rm -f scripts/_verify_seed.mjs`
Expected: 3 rows — Ana (`ativacao`, `flag_forms_pendente=true`), Bruno (`acompanhamento`, `flag_risco=true`), Carla (`consolidacao`, `flag_alto_potencial=true`, `pct_plano=80`).

> If a flag is unexpectedly false, the seed values don't cross the view's thresholds — re-read `vw_aluno_estado`'s flag logic and adjust the seed values, not the view.

- [ ] **Step 4: Commit**

```bash
git add scripts/seed-aluno.mjs
git commit -m "chore(ficha-aluno): seed de 3 alunos de teste + snapshots"
```

---

### Task 3: Shared helpers — `src/app/(dashboard)/fichas/shared.ts`

**Files:**
- Create: `src/app/(dashboard)/fichas/shared.ts`

Pure functions + label/variant maps usable from both server and client (no `"use client"`, no runtime DB import).

- [ ] **Step 1: Write the helpers**

```ts
import type { AlunoEstado } from "@/lib/aluno-db";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "secondary";

export const FASE_LABEL: Record<string, string> = {
  sem_data: "Sem data",
  ativacao: "Ativação",
  rotina: "Rotina",
  acompanhamento: "Acompanhamento",
  consolidacao: "Consolidação",
  pos_onboarding: "Pós-onboarding",
};

// Ordem da régua de 90 dias (sem_data fica fora da timeline).
export const FASE_ORDER = ["ativacao", "rotina", "acompanhamento", "consolidacao", "pos_onboarding"];

export const FASE_VARIANT: Record<string, BadgeVariant> = {
  sem_data: "secondary",
  ativacao: "default",
  rotina: "default",
  acompanhamento: "warning",
  consolidacao: "success",
  pos_onboarding: "secondary",
};

export const ATENDIMENTO_LABEL: Record<string, string> = {
  eve: "Evê (IA)",
  humano: "Humano",
  ok: "OK",
};

export const ATENDIMENTO_VARIANT: Record<string, BadgeVariant> = {
  eve: "default",
  humano: "warning",
  ok: "success",
};

export function faseLabel(fase: string): string {
  return FASE_LABEL[fase] ?? fase;
}

export function atendimentoLabel(status: string): string {
  return ATENDIMENTO_LABEL[status] ?? status;
}

// Datas vêm como texto 'YYYY-MM-DD...' — parse manual evita drift de UTC.
export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function fmtUsd(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function fmtInt(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR");
}

export function fmtPct(n: number | null): string {
  if (n == null) return "—";
  return `${Math.round(n)}%`;
}

export function initials(name: string | null): string {
  if (!name) return "??";
  return name.trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

export function waLink(whatsapp: string | null): string | null {
  if (!whatsapp) return null;
  const digits = whatsapp.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}

// Conta quantas flags estão ativas — usado na lista pra ordenar/destacar.
export function flagCount(a: AlunoEstado): number {
  return (a.flag_risco ? 1 : 0) + (a.flag_forms_pendente ? 1 : 0) + (a.flag_alto_potencial ? 1 : 0);
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/fichas/shared.ts"
git commit -m "feat(ficha-aluno): helpers de label/formatacao compartilhados"
```

---

### Task 4: Navegação na sidebar

**Files:**
- Modify: `src/components/layout/sidebar.tsx` (icon import block lines 6-25; `mainNav` array lines 27-42)

- [ ] **Step 1: Add the icon import**

In the `lucide-react` import block (the one ending `Target,` near line 24), add `IdCard` on its own line right after `Target,`:

```tsx
  Target,
  IdCard,
} from "lucide-react";
```

- [ ] **Step 2: Add the nav item**

In `mainNav`, add a new entry immediately after the `/students` line:

```tsx
  { href: "/students", label: "Alunos", icon: Users },
  { href: "/fichas", label: "Fichas", icon: IdCard },
```

- [ ] **Step 3: Type-check and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors. (If `IdCard` is not exported by the installed lucide-react, swap it for `UserCircle` in both the import and the nav item, then re-run.)

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(ficha-aluno): item Fichas na sidebar"
```

---

### Task 5: Página de lista — `/fichas`

**Files:**
- Create: `src/app/(dashboard)/fichas/page.tsx` (server)
- Create: `src/app/(dashboard)/fichas/FichasList.tsx` (client)

- [ ] **Step 1: Write the server page**

```tsx
import { listAlunoEstado, type AlunoEstado } from "@/lib/aluno-db";
import { FichasList } from "./FichasList";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FichasPage() {
  let alunos: AlunoEstado[] = [];
  let loadError: string | null = null;

  try {
    alunos = await listAlunoEstado();
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Fichas dos Alunos</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Estado atual de cada aluno — fase, flags e sinais de performance (fonte: Evê + n8n).
        </p>
      </div>
      <FichasList alunos={alunos} loadError={loadError} />
    </div>
  );
}
```

- [ ] **Step 2: Write the client list**

```tsx
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AlunoEstado } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Search, AlertTriangle, Clock, Star, IdCard, ChevronRight,
} from "lucide-react";
import {
  FASE_ORDER, faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT,
  fmtUsd, fmtPct, fmtDate, initials, flagCount,
} from "./shared";

interface Props {
  alunos: AlunoEstado[];
  loadError: string | null;
}

type FaseFilter = "ALL" | (typeof FASE_ORDER)[number] | "sem_data";
type AtFilter = "ALL" | "eve" | "humano" | "ok";

export function FichasList({ alunos, loadError }: Props) {
  const [search, setSearch] = useState("");
  const [fase, setFase] = useState<FaseFilter>("ALL");
  const [atendimento, setAtendimento] = useState<AtFilter>("ALL");
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alunos
      .filter((a) => {
        if (fase !== "ALL" && a.fase !== fase) return false;
        if (atendimento !== "ALL" && a.status_atendimento !== atendimento) return false;
        if (onlyFlagged && flagCount(a) === 0) return false;
        if (q) {
          const hay = `${a.nome ?? ""} ${a.whatsapp ?? ""} ${a.email ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => flagCount(b) - flagCount(a) || (a.nome ?? "").localeCompare(b.nome ?? ""));
  }, [alunos, search, fase, atendimento, onlyFlagged]);

  if (loadError) {
    return (
      <Card className="p-6 text-sm text-destructive-500">
        Erro ao carregar fichas: {loadError}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
          <Input
            placeholder="Buscar por nome, whatsapp ou email..."
            className="pl-9 h-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(["ALL", ...FASE_ORDER, "sem_data"] as FaseFilter[]).map((f) => (
            <Button
              key={f}
              variant={fase === f ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setFase(f)}
            >
              {f === "ALL" ? "Todas fases" : faseLabel(f)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {(["ALL", "eve", "humano", "ok"] as AtFilter[]).map((s) => (
            <Button
              key={s}
              variant={atendimento === s ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setAtendimento(s)}
            >
              {s === "ALL" ? "Todos atend." : atendimentoLabel(s)}
            </Button>
          ))}
        </div>
        <Button
          variant={onlyFlagged ? "default" : "ghost"}
          size="sm"
          className="h-8 text-xs gap-1.5"
          onClick={() => setOnlyFlagged((v) => !v)}
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Só com flag
        </Button>
      </div>

      {/* Tabela */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Aluno</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Fase</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Flags</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Plano</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Profit</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Atend.</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Próx. check-in</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/40">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <IdCard className="h-10 w-10 text-neutral-700" />
                      <p className="text-sm text-neutral-400">Nenhuma ficha encontrada</p>
                      <p className="text-xs text-neutral-600">
                        {alunos.length === 0
                          ? "A Evê / n8n ainda não populou a tabela de alunos."
                          : "Ajuste os filtros acima."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className="group transition-colors hover:bg-neutral-800/20">
                    <td className="px-4 py-3">
                      <Link href={`/fichas/${a.id}`} className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-300 ring-1 ring-neutral-700/50">
                          {initials(a.nome)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-neutral-100 truncate">{a.nome ?? "Sem nome"}</p>
                          <p className="text-[11px] text-neutral-500 truncate">{a.email ?? a.whatsapp ?? "—"}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={FASE_VARIANT[a.fase] ?? "secondary"}>{faseLabel(a.fase)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        {a.flag_risco && <AlertTriangle className="h-4 w-4 text-destructive-500" aria-label="Em risco" />}
                        {a.flag_forms_pendente && <Clock className="h-4 w-4 text-warning-500" aria-label="Forms pendente" />}
                        {a.flag_alto_potencial && <Star className="h-4 w-4 text-success-500" aria-label="Alto potencial" />}
                        {flagCount(a) === 0 && <span className="text-xs text-neutral-600">—</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3"><span className="text-xs text-neutral-300 tabular-nums">{fmtPct(a.pct_plano)}</span></td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-xs tabular-nums ${a.profit_recente != null && a.profit_recente < 0 ? "text-destructive-500" : "text-neutral-300"}`}>
                        {fmtUsd(a.profit_recente)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={ATENDIMENTO_VARIANT[a.status_atendimento] ?? "secondary"} dot>
                        {atendimentoLabel(a.status_atendimento)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3"><span className="text-[11px] text-neutral-500">{fmtDate(a.proximo_checkin_em)}</span></td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/fichas/${a.id}`} className="inline-flex opacity-0 group-hover:opacity-100 transition-opacity">
                        <ChevronRight className="h-4 w-4 text-neutral-500" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-[11px] text-neutral-600">{filtered.length} de {alunos.length} fichas</p>
    </div>
  );
}
```

- [ ] **Step 3: Type-check and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors.

- [ ] **Step 4: Visual check**

Run: `npm run dev` (if not already running), open `http://localhost:3000/fichas`.
Expected: 3 seeded students listed; Bruno shows the risk icon, Ana the forms-pending icon, Carla the star; filters and search narrow the list; clicking a row navigates to `/fichas/<id>` (404 page until Task 6). Stop the dev server or leave it for Task 6.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/fichas/page.tsx" "src/app/(dashboard)/fichas/FichasList.tsx"
git commit -m "feat(ficha-aluno): pagina de lista /fichas"
```

---

### Task 6: Ficha de detalhe — `/fichas/[id]`

**Files:**
- Create: `src/app/(dashboard)/fichas/[id]/EvolutionChart.tsx` (client, recharts)
- Create: `src/app/(dashboard)/fichas/[id]/FichaView.tsx` (server, presentation blocks)
- Create: `src/app/(dashboard)/fichas/[id]/page.tsx` (server, data loading)

- [ ] **Step 1: Write the evolution chart (client)**

```tsx
"use client";

import { useMemo } from "react";
import type { AlunoSnapshot } from "@/lib/aluno-db";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Activity } from "lucide-react";

interface Props {
  snapshots: AlunoSnapshot[];
}

function fmtRef(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

export function EvolutionChart({ snapshots }: Props) {
  const data = useMemo(
    () =>
      snapshots.map((s) => ({
        ref: fmtRef(s.referencia),
        profit: s.profit ?? 0,
        volume: s.volume ?? 0,
        treinos: s.volume_treinos ?? 0,
      })),
    [snapshots]
  );

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <Activity className="h-8 w-8 text-neutral-700" />
        <p className="text-sm text-neutral-400">Sem snapshots ainda</p>
        <p className="text-xs text-neutral-600">A evolução aparece quando o job quinzenal rodar.</p>
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
          <XAxis dataKey="ref" tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <YAxis tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <Tooltip
            contentStyle={{ background: "#171717", border: "1px solid #404040", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#a3a3a3" }}
          />
          <Line type="monotone" dataKey="profit" name="Profit (US$)" stroke="#22c55e" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="volume" name="Volume" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="treinos" name="Treinos" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 2: Write the presentation view (server)**

```tsx
import Link from "next/link";
import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  ArrowLeft, MessageCircle, Mail, AlertTriangle, Clock, Star,
  DollarSign, Dumbbell, Target, Activity, CheckCircle2,
} from "lucide-react";
import { EvolutionChart } from "./EvolutionChart";
import {
  FASE_ORDER, faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT,
  fmtUsd, fmtInt, fmtPct, fmtDate, initials, waLink,
} from "../shared";

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "success" }) {
  return (
    <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
      <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-bold mt-2 tabular-nums ${tone === "danger" ? "text-destructive-500" : tone === "success" ? "text-success-500" : "text-neutral-100"}`}>{value}</p>
      {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export function FichaView({ aluno, snapshots }: { aluno: AlunoEstado; snapshots: AlunoSnapshot[] }) {
  const wa = waLink(aluno.whatsapp);
  const faseIdx = FASE_ORDER.indexOf(aluno.fase);

  return (
    <div className="space-y-5 pb-6">
      {/* Voltar */}
      <Link href="/fichas" className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-300">
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar pra Fichas
      </Link>

      {/* Cabeçalho */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-500/10 text-base font-bold text-primary-500 ring-1 ring-primary-500/20">
              {initials(aluno.nome)}
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-50">{aluno.nome ?? "Sem nome"}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={FASE_VARIANT[aluno.fase] ?? "secondary"}>{faseLabel(aluno.fase)}</Badge>
                <Badge variant={ATENDIMENTO_VARIANT[aluno.status_atendimento] ?? "secondary"} dot>
                  {atendimentoLabel(aluno.status_atendimento)}
                </Badge>
                {aluno.responsavel_humano && (
                  <span className="text-[11px] text-neutral-500">resp. {aluno.responsavel_humano}</span>
                )}
                {aluno.dias_desde_compra != null && (
                  <span className="text-[11px] text-neutral-500">· {aluno.dias_desde_compra} dias desde a compra</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer"
                 className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500/10 px-3 py-2 text-xs font-medium text-primary-500 ring-1 ring-primary-500/20 hover:bg-primary-500/20">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            )}
            {aluno.email && (
              <a href={`mailto:${aluno.email}`}
                 className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800/60 px-3 py-2 text-xs font-medium text-neutral-300 ring-1 ring-neutral-700/50 hover:bg-neutral-800">
                <Mail className="h-3.5 w-3.5" /> Email
              </a>
            )}
          </div>
        </div>
      </Card>

      {/* Régua de 90 dias */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Régua de 90 dias</p>
        {aluno.fase === "sem_data" ? (
          <p className="text-xs text-neutral-500">Sem data de compra registrada — régua indisponível.</p>
        ) : (
          <div className="flex items-center gap-1">
            {FASE_ORDER.map((f, i) => {
              const done = faseIdx >= 0 && i <= faseIdx;
              const current = i === faseIdx;
              return (
                <div key={f} className="flex-1">
                  <div className={`h-1.5 rounded-full ${done ? "bg-primary-500" : "bg-neutral-800"}`} />
                  <p className={`mt-2 text-[11px] ${current ? "text-primary-500 font-semibold" : done ? "text-neutral-300" : "text-neutral-600"}`}>
                    {faseLabel(f)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span>Compra: <span className="text-neutral-300">{fmtDate(aluno.data_compra)}</span></span>
          <span>Ingresso: <span className="text-neutral-300">{fmtDate(aluno.data_ingresso)}</span></span>
        </div>
      </Card>

      {/* Alertas / Flags */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <FlagCard active={aluno.flag_risco} icon={<AlertTriangle className="h-4 w-4" />} tone="danger"
          title="Em risco" desc="Volume/profit/treinos abaixo do esperado." />
        <FlagCard active={aluno.flag_forms_pendente} icon={<Clock className="h-4 w-4" />} tone="warning"
          title="Forms pendente" desc={`Status: ${aluno.forms_status} · ${aluno.resgate_forms_toques} toque(s) de resgate.`} />
        <FlagCard active={aluno.flag_alto_potencial} icon={<Star className="h-4 w-4" />} tone="success"
          title="Alto potencial" desc="Plano em dia e profit subindo vs. quinzena anterior." />
      </div>

      {/* Sinais de performance */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Sinais de performance</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Profit recente" value={fmtUsd(aluno.profit_recente)}
            tone={aluno.profit_recente != null && aluno.profit_recente < 0 ? "danger" : aluno.profit_recente != null && aluno.profit_recente > 0 ? "success" : undefined} />
          <Stat label="Volume" value={fmtInt(aluno.volume_recente)} />
          <Stat label="Treinos" value={fmtInt(aluno.volume_treinos)} />
          <Stat label="Plano" value={fmtPct(aluno.pct_plano)}
            sub={`${fmtInt(aluno.spots_concluidos)}/${fmtInt(aluno.spots_total)} spots`} />
        </div>
        <div className="mt-4">
          <ProgressBar value={aluno.pct_plano ?? 0} size="md" />
        </div>
        <p className="mt-3 text-[11px] text-neutral-500">Sinais atualizados em: <span className="text-neutral-400">{fmtDate(aluno.sinais_atualizado_em)}</span></p>
      </Card>

      {/* Evolução quinzenal */}
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Evolução quinzenal</p>
        <EvolutionChart snapshots={snapshots} />
      </Card>

      {/* Atendimento + chaves */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Atendimento</p>
          <dl className="space-y-2 text-xs">
            <Row k="Status" v={atendimentoLabel(aluno.status_atendimento)} />
            <Row k="Responsável" v={aluno.responsavel_humano ?? "—"} />
            <Row k="Último check-in" v={fmtDate(aluno.ultimo_checkin_em)} />
            <Row k="Próximo check-in" v={fmtDate(aluno.proximo_checkin_em)} />
            <Row k="Último resgate" v={fmtDate(aluno.ultimo_resgate_em)} />
          </dl>
        </Card>
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Chaves de costura</p>
          <dl className="space-y-2 text-xs">
            <Row k="Curseduca ID" v={aluno.curseduca_id ?? "—"} mono />
            <Row k="SharkScope nick" v={aluno.sharkscope_nick ?? "—"} mono />
            <Row k="RegLife Sim ID" v={aluno.reglifesim_id ?? "—"} mono />
            <Row k="WhatsApp" v={aluno.whatsapp ?? "—"} mono />
          </dl>
        </Card>
      </div>
    </div>
  );
}

function FlagCard({ active, icon, tone, title, desc }: {
  active: boolean; icon: React.ReactNode; tone: "danger" | "warning" | "success"; title: string; desc: string;
}) {
  const toneCls = active
    ? tone === "danger"
      ? "border-destructive-300/30 bg-destructive-50 text-destructive-500"
      : tone === "warning"
      ? "border-warning-300/30 bg-warning-50 text-warning-500"
      : "border-success-300/30 bg-success-50 text-success-500"
    : "border-neutral-800/40 bg-neutral-900/40 text-neutral-600";
  return (
    <div className={`rounded-xl border p-4 ${toneCls}`}>
      <div className="flex items-center gap-2">
        {active ? icon : <CheckCircle2 className="h-4 w-4" />}
        <p className="text-sm font-semibold">{title}</p>
        {!active && <span className="ml-auto text-[10px] uppercase tracking-wide">ok</span>}
      </div>
      <p className={`mt-1.5 text-[11px] ${active ? "opacity-90" : "text-neutral-600"}`}>{active ? desc : "Sem alerta."}</p>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-neutral-500">{k}</dt>
      <dd className={`text-neutral-300 ${mono ? "font-mono text-[11px]" : ""}`}>{v}</dd>
    </div>
  );
}
```

> The `DollarSign`, `Dumbbell`, `Target`, `Activity` imports are intentionally available for future block icons; if `npm run lint` flags them as unused, remove the unused names from the import line.

- [ ] **Step 3: Write the data-loading page (server)**

```tsx
import { notFound } from "next/navigation";
import { getAlunoEstado, getAlunoSnapshots } from "@/lib/aluno-db";
import { FichaView } from "./FichaView";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const aluno = await getAlunoEstado(id).catch(() => null);
  if (!aluno) notFound();

  const snapshots = await getAlunoSnapshots(id).catch(() => []);

  return <FichaView aluno={aluno} snapshots={snapshots} />;
}
```

- [ ] **Step 4: Type-check and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors. (Resolve any unused-import lint warnings per the note in Step 2.)

- [ ] **Step 5: Visual check**

Run: `npm run dev`, open `/fichas`, click **Carla Dias (teste)**.
Expected at `/fichas/<id>`: header with phase + attendance badges; 90-day ruler highlighting "Consolidação"; the "Alto potencial" flag card lit green and the other two greyed "ok"; performance stats (profit `$540`, plano `80%`); the evolution line chart with 4 points trending up. Open **Bruno** → "Em risco" card lit red, profit shown in red, chart trending down. Visit `/fichas/does-not-exist` → Next 404.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(dashboard)/fichas/[id]"
git commit -m "feat(ficha-aluno): ficha de detalhe /fichas/[id]"
```

---

### Task 7: Verificação final

**Files:** none (verification only)

- [ ] **Step 1: Production build**

Run: `npm run build`
Expected: build succeeds; `/fichas` and `/fichas/[id]` appear in the route output with no type/lint errors.

- [ ] **Step 2: Full lint**

Run: `npm run lint`
Expected: clean (no errors).

- [ ] **Step 3: End-to-end visual walkthrough**

Run: `npm run dev`. Verify, with the seeded data:
- Sidebar shows **Fichas**; active state highlights on `/fichas`.
- List: search, the 3 fase/atendimento filter rows, and "Só com flag" all narrow results; empty-filter state message appears when nothing matches.
- Each ficha renders all blocks; WhatsApp button opens `wa.me/<digits>`; empty evolution state shows for a student with no snapshots (temporarily filter or check Ana, who has 1 point).

- [ ] **Step 4: Confirm seed is removable (document only)**

The seeded rows are identifiable by `email like '%@teste.reglife'`. To remove later:
`delete from aluno where email like '%@teste.reglife';` (snapshots cascade). No code change needed.

---

## Self-Review

**Spec coverage:**
- Data layer reading `vw_aluno_estado` (+ snapshots) via `withRankingClient` → Task 1. ✓
- Seed of 2-3 example students + snapshots, removable → Task 2. ✓
- Sidebar nav entry ("Fichas") → Task 4. ✓
- List page `/fichas` (server + client table/filters, search by name/whatsapp, filters by fase/flag/atendimento, no pagination) → Task 5. ✓
- Ficha `/fichas/[id]` blocks: header (wa.me link), 90-day ruler, flags, performance signals, biweekly evolution chart, attendance, stitch keys → Task 6. ✓
- Error handling: DB error block, `notFound()`, empty-list state, empty-snapshot state, null fallbacks, `fase='sem_data'` handling → Tasks 5 & 6. ✓
- Read-only (no writes) → no write paths in any task. ✓
- Out of scope (actions, Prisma link, pagination, RLS) → not implemented, per spec. ✓

**Placeholder scan:** No TBD/TODO; every code step contains complete, copy-pasteable code. Verification uses concrete commands with expected output. ✓

**Type consistency:** `AlunoEstado` / `AlunoSnapshot` field names match the SQL column aliases in Task 1 and every consumer (`shared.ts`, `FichasList`, `FichaView`, `EvolutionChart`). Helper names (`faseLabel`, `atendimentoLabel`, `fmtUsd`, `fmtInt`, `fmtPct`, `fmtDate`, `initials`, `waLink`, `flagCount`, `FASE_ORDER`, `FASE_VARIANT`, `ATENDIMENTO_VARIANT`) are defined in Task 3 and used consistently thereafter. `listAlunoEstado` / `getAlunoEstado` / `getAlunoSnapshots` signatures match their callers. ✓
