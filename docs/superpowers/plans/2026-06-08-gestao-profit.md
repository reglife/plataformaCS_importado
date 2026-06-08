# Gestão de Profit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma página `/gestao-profit` onde o time de CS vê 2 watchlists lado a lado: jogadores próximos de bater USD 1k e USD 10k de profit semestral, com filtros configuráveis por buyin class e thresholds.

**Architecture:** Server component carrega agregação SQL via função nova `getProfitMonitorData` (lê `rankings` + extrai profit do JSON em `raw_stats`). Client component renderiza KPIs + toolbar + 2 tabelas, com filtros locais (busca, classes, thresholds) recalculando somas em JS sobre o payload server-rendered.

**Tech Stack:** Next.js 16 · React 19 · TailwindCSS 4 · pg · lucide-react.

**Important — project quirks:**
- AGENTS.md avisa: "This is NOT the Next.js you know" — Next 16 tem APIs/convenções diferentes.
- Sem framework de testes. Verificação: `npx tsc --noEmit` + script `tsx` ad-hoc + smoke test no browser.
- Spec: [docs/superpowers/specs/2026-06-08-gestao-profit-design.md](../specs/2026-06-08-gestao-profit-design.md).
- Página de referência (server component que passa dados pro client): [src/app/(dashboard)/consolidar-playergroups/page.tsx](../../../src/app/(dashboard)/consolidar-playergroups/page.tsx).
- Badge variants disponíveis no codebase: `default | success | warning | danger | secondary` (NÃO existe `destructive`).
- IMPORTANTE: `pg` requer `raw_stats::jsonb` cast — a coluna é `json`, não `jsonb`, e `jsonb_array_elements` só aceita jsonb. Veja `scripts/probe-rankings-types.ts` pra exemplo confirmado.

---

## File Structure

**Criar:**
- `src/app/(dashboard)/gestao-profit/page.tsx` — server component que carrega dados
- `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx` — client component com toolbar + 2 tabelas
- `scripts/verify-profit-query.ts` — verificação ad-hoc da função `getProfitMonitorData`

**Modificar:**
- `src/lib/ranking-db.ts` — adicionar tipos `ProfitBreakdown`, `ProfitRow`, `ProfitMonitorData` + função `getProfitMonitorData`.
- `src/components/layout/sidebar.tsx` — adicionar item "Gestão de Profit".

---

## Task 1: Função `getProfitMonitorData` em `ranking-db.ts`

**Files:**
- Modify: `src/lib/ranking-db.ts` (adicionar tipos e função no final)

- [ ] **Step 1: Adicionar tipos e função no final do arquivo**

Abrir `src/lib/ranking-db.ts` e, depois da função `listPlayergroupsForConsolidation` (já existente), adicionar:

```ts
export type BuyinClass = "LOW" | "MEDIUM" | "HIGH";

export interface ProfitBreakdown {
  LOW: number;
  MEDIUM: number;
  HIGH: number;
}

export interface ProfitRow {
  player_id: number;
  name: string;
  nickname: string;
  semestral: ProfitBreakdown;
  mensal: ProfitBreakdown;
}

export interface ProfitMonitorData {
  rows: ProfitRow[];
  last_sync_semestral: string | null;
  last_sync_mensal: string | null;
}

interface ProfitDbRow {
  player_id: number;
  name: string | null;
  nickname: string | null;
  ranking_type: "semestral" | "mensal";
  buyin_class: BuyinClass;
  profit: string | null;
}

/**
 * Carrega o profit por jogador, separado em (semestral|mensal) x (LOW|MEDIUM|HIGH).
 * Extrai do JSON em `rankings.raw_stats.Response.PlayerResponse.PlayerView.PlayerGroup.Statistics.Statistic`,
 * elemento com @id='Profit'. Usa MAX(date) por ranking_type.
 *
 * Retorna todos os jogadores que tem pelo menos uma entrada de profit.
 */
export async function getProfitMonitorData(): Promise<ProfitMonitorData> {
  return withRankingClient(async (client) => {
    const datesRes = await client.query<{
      ranking_type: "semestral" | "mensal";
      last_date: string | null;
    }>(
      `SELECT ranking_type, MAX(date)::text AS last_date
       FROM rankings
       WHERE ranking_type IN ('semestral', 'mensal')
       GROUP BY ranking_type`
    );

    const dateBy: Record<string, string | null> = {
      semestral: null,
      mensal: null,
    };
    for (const r of datesRes.rows) dateBy[r.ranking_type] = r.last_date;

    if (!dateBy.semestral && !dateBy.mensal) {
      return { rows: [], last_sync_semestral: null, last_sync_mensal: null };
    }

    // Extrai profit por (player, ranking_type, buyin_class) na latest date de cada type.
    const dataRes = await client.query<ProfitDbRow>(
      `WITH latest AS (
         SELECT 'semestral'::text AS rt, $1::date AS d
         WHERE $1::date IS NOT NULL
         UNION ALL
         SELECT 'mensal'::text AS rt, $2::date AS d
         WHERE $2::date IS NOT NULL
       )
       SELECT
         r.player_id,
         p.name,
         p.nickname,
         r.ranking_type::text AS ranking_type,
         r.buyin_class::text AS buyin_class,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Profit'
           LIMIT 1
         ) AS profit
       FROM rankings r
       INNER JOIN latest l
         ON l.rt = r.ranking_type::text AND l.d = r.date
       LEFT JOIN players p ON p.id = r.player_id
       WHERE r.buyin_class IN ('LOW', 'MEDIUM', 'HIGH')`,
      [dateBy.semestral, dateBy.mensal]
    );

    const byPlayer = new Map<number, ProfitRow>();
    const ensure = (pid: number, name: string | null, nick: string | null) => {
      let row = byPlayer.get(pid);
      if (!row) {
        row = {
          player_id: pid,
          name: name ?? "Sem nome",
          nickname: nick ?? "",
          semestral: { LOW: 0, MEDIUM: 0, HIGH: 0 },
          mensal: { LOW: 0, MEDIUM: 0, HIGH: 0 },
        };
        byPlayer.set(pid, row);
      }
      return row;
    };

    for (const r of dataRes.rows) {
      if (!r.player_id) continue;
      const row = ensure(r.player_id, r.name, r.nickname);
      const value = r.profit ? Number(r.profit) : 0;
      if (!Number.isFinite(value)) continue;
      const bucket = r.ranking_type === "semestral" ? row.semestral : row.mensal;
      bucket[r.buyin_class] = value;
    }

    return {
      rows: Array.from(byPlayer.values()),
      last_sync_semestral: dateBy.semestral,
      last_sync_mensal: dateBy.mensal,
    };
  });
}
```

- [ ] **Step 2: Criar verificação ad-hoc** em `scripts/verify-profit-query.ts`

```ts
import { config } from "dotenv";
config();
import { getProfitMonitorData } from "../src/lib/ranking-db";

async function main() {
  const data = await getProfitMonitorData();
  console.log("last_sync_semestral:", data.last_sync_semestral);
  console.log("last_sync_mensal:", data.last_sync_mensal);
  console.log("total rows:", data.rows.length);

  const top = [...data.rows]
    .map((r) => ({
      pid: r.player_id,
      name: r.name,
      nick: r.nickname,
      sem_total: r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH,
      sem: r.semestral,
      men_total: r.mensal.LOW + r.mensal.MEDIUM + r.mensal.HIGH,
    }))
    .sort((a, b) => b.sem_total - a.sem_total)
    .slice(0, 5);

  console.log("\nTop 5 por profit semestral total:");
  for (const r of top) console.log("  ", r);

  const near1k = data.rows.filter((r) => {
    const t = r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH;
    return t >= 500 && t <= 1000;
  }).length;
  const near10k = data.rows.filter((r) => {
    const t = r.semestral.LOW + r.semestral.MEDIUM + r.semestral.HIGH;
    return t >= 7000 && t <= 10000;
  }).length;

  console.log("\nNear 1k (500-1000):", near1k);
  console.log("Near 10k (7000-10000):", near10k);

  if (data.rows.length === 0) {
    console.error("FAIL: no rows returned");
    process.exit(1);
  }
  console.log("\nPASS");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

- [ ] **Step 3: Rodar verificação**

Run: `npx tsx scripts/verify-profit-query.ts`
Expected: imprime totais (esperar ~591 jogadores), top 5 com totais reais (Renan/Josnei/David no topo), e `PASS`. Os contadores `Near 1k` e `Near 10k` devem ser positivos (esperado: 34 e 26 baseado no probe).

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 erros nos arquivos novos. Pre-existing errors em `next.config.ts` / `whatsapp/chats/route.ts` continuam — ignore.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ranking-db.ts scripts/verify-profit-query.ts
git commit -m "feat(profit): adiciona getProfitMonitorData em ranking-db"
```

---

## Task 2: Server component `page.tsx`

**Files:**
- Create: `src/app/(dashboard)/gestao-profit/page.tsx`

- [ ] **Step 1: Criar arquivo**

```tsx
import { getProfitMonitorData, type ProfitMonitorData } from "@/lib/ranking-db";
import { ProfitMonitor } from "./ProfitMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function GestaoProfitPage() {
  let data: ProfitMonitorData = {
    rows: [],
    last_sync_semestral: null,
    last_sync_mensal: null,
  };
  let loadError: string | null = null;
  try {
    data = await getProfitMonitorData();
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Gestao de Profit</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Jogadores proximos de bater USD 1k e USD 10k de profit semestral. Os
          thresholds e as buyin classes sao configuraveis na toolbar.
        </p>
      </div>
      <ProfitMonitor data={data} loadError={loadError} />
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/gestao-profit/page.tsx"
git commit -m "feat(profit): server component da pagina /gestao-profit"
```

---

## Task 3: Client component `ProfitMonitor.tsx`

**Files:**
- Create: `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx`

- [ ] **Step 1: Criar arquivo**

```tsx
"use client";

import { useMemo, useState } from "react";
import {
  Target,
  Search,
  XCircle,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  ProfitMonitorData,
  ProfitRow,
} from "@/lib/ranking-db";

interface Props {
  data: ProfitMonitorData;
  loadError: string | null;
}

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function fmtDate(iso: string | null): string {
  if (!iso) return "sem dados";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR");
}

function sumClasses(b: { LOW: number; MEDIUM: number; HIGH: number }, classes: Set<BuyinClass>): number {
  let s = 0;
  if (classes.has("LOW")) s += b.LOW;
  if (classes.has("MEDIUM")) s += b.MEDIUM;
  if (classes.has("HIGH")) s += b.HIGH;
  return s;
}

export function ProfitMonitor({ data, loadError }: Props) {
  const [search, setSearch] = useState("");
  const [classes, setClasses] = useState<Set<BuyinClass>>(
    () => new Set(ALL_CLASSES)
  );
  const [low1k, setLow1k] = useState(500);
  const [high1k, setHigh1k] = useState(1000);
  const [low10k, setLow10k] = useState(7000);
  const [high10k, setHigh10k] = useState(10000);

  const toggleClass = (c: BuyinClass) => {
    setClasses((prev) => {
      const next = new Set(prev);
      if (next.has(c)) {
        if (next.size > 1) next.delete(c);
      } else next.add(c);
      return next;
    });
  };

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rows
      .map((r) => ({
        ...r,
        semestral_total: sumClasses(r.semestral, classes),
        mensal_total: sumClasses(r.mensal, classes),
      }))
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.nickname.toLowerCase().includes(q)
        );
      });
  }, [data.rows, classes, search]);

  const near1k = useMemo(
    () =>
      enriched
        .filter(
          (r) => r.semestral_total >= low1k && r.semestral_total <= high1k
        )
        .sort((a, b) => 1000 - a.semestral_total - (1000 - b.semestral_total)),
    [enriched, low1k, high1k]
  );

  const near10k = useMemo(
    () =>
      enriched
        .filter(
          (r) => r.semestral_total >= low10k && r.semestral_total <= high10k
        )
        .sort(
          (a, b) => 10000 - a.semestral_total - (10000 - b.semestral_total)
        ),
    [enriched, low10k, high10k]
  );

  const over10k = useMemo(
    () => enriched.filter((r) => r.semestral_total >= 10000).length,
    [enriched]
  );

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar dados do Ranking: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  if (data.rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-neutral-500">
        Nenhum sync de rankings encontrado.
      </Card>
    );
  }

  return (
    <>
      {/* Sync info */}
      <div className="text-[11px] text-neutral-500 flex gap-4">
        <span>
          Semestral atualizado em <strong>{fmtDate(data.last_sync_semestral)}</strong>
        </span>
        <span>
          Mensal atualizado em <strong>{fmtDate(data.last_sync_mensal)}</strong>
        </span>
      </div>

      {/* Toolbar */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-neutral-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou nickname..."
            className="h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              Buyin classes:
            </span>
            {ALL_CLASSES.map((c) => (
              <label
                key={c}
                className="flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={classes.has(c)}
                  onChange={() => toggleClass(c)}
                  className="h-3.5 w-3.5 accent-primary-500"
                />
                {c}
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <span className="font-semibold text-neutral-300">1k:</span>
            de
            <Input
              type="number"
              value={low1k}
              onChange={(e) => setLow1k(Number(e.target.value) || 0)}
              className="h-7 w-20 text-xs"
            />
            a
            <Input
              type="number"
              value={high1k}
              onChange={(e) => setHigh1k(Number(e.target.value) || 0)}
              className="h-7 w-20 text-xs"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <span className="font-semibold text-neutral-300">10k:</span>
            de
            <Input
              type="number"
              value={low10k}
              onChange={(e) => setLow10k(Number(e.target.value) || 0)}
              className="h-7 w-24 text-xs"
            />
            a
            <Input
              type="number"
              value={high10k}
              onChange={(e) => setHigh10k(Number(e.target.value) || 0)}
              className="h-7 w-24 text-xs"
            />
          </div>
        </div>
      </Card>

      {/* KPI cards */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Em alcance de 1k
              </p>
              <p className="text-2xl font-bold text-primary-500 mt-1">
                {near1k.length}
              </p>
            </div>
            <Target className="h-5 w-5 text-primary-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Em alcance de 10k
              </p>
              <p className="text-2xl font-bold text-success-500 mt-1">
                {near10k.length}
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-success-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Acima de 10k
              </p>
              <p className="text-2xl font-bold text-neutral-100 mt-1">
                {over10k}
              </p>
            </div>
            <Trophy className="h-5 w-5 text-neutral-400" />
          </div>
        </Card>
      </div>

      {/* Two watchlists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WatchlistCard
          title="Proximos de USD 1k"
          milestone={1000}
          rows={near1k}
          accent="primary"
        />
        <WatchlistCard
          title="Proximos de USD 10k"
          milestone={10000}
          rows={near10k}
          accent="success"
        />
      </div>
    </>
  );
}

interface WatchlistCardProps {
  title: string;
  milestone: number;
  rows: (ProfitRow & { semestral_total: number; mensal_total: number })[];
  accent: "primary" | "success";
}

function WatchlistCard({ title, milestone, rows, accent }: WatchlistCardProps) {
  const accentClass = accent === "primary" ? "text-primary-500" : "text-success-500";
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className={`text-sm font-semibold ${accentClass}`}>{title}</h3>
        <Badge variant="secondary">{rows.length}</Badge>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-neutral-500 py-6 text-center">
          Nenhum jogador na faixa selecionada.
        </p>
      ) : (
        <div className="max-h-[520px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-background-secondary">
              <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800/60">
                <th className="py-2 pr-2">Aluno</th>
                <th className="py-2 px-2 text-right">Semestral</th>
                <th className="py-2 px-2 text-right">Mensal</th>
                <th className="py-2 pl-2 text-right">Faltam</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const missing = Math.max(0, milestone - r.semestral_total);
                return (
                  <tr
                    key={r.player_id}
                    className="border-b border-neutral-800/40 hover:bg-neutral-900/40"
                  >
                    <td className="py-2 pr-2 min-w-0">
                      <div className="text-neutral-100 truncate">{r.name}</div>
                      <div className="text-[10px] text-neutral-500 truncate">
                        {r.nickname}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-100 tabular-nums">
                      {fmtUsd(r.semestral_total)}
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-400 tabular-nums">
                      {fmtUsd(r.mensal_total)}
                    </td>
                    <td
                      className={`py-2 pl-2 text-right tabular-nums font-medium ${accentClass}`}
                    >
                      {fmtUsd(missing)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
```

- [ ] **Step 2: Verificar UI components**

`Card`, `Input`, `Badge` já existem (mesmos da `ConsolidatePicker`). Ícones (`Target`, `Search`, `XCircle`, `TrendingUp`, `Trophy`) do `lucide-react`.

Run: `npx tsc --noEmit`
Expected: 0 erros nos novos arquivos.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx"
git commit -m "feat(profit): client component ProfitMonitor"
```

---

## Task 4: Sidebar — item "Gestão de Profit"

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Adicionar import `Target`** no bloco do `lucide-react`:

```tsx
  FilePlus2,
  Target,
} from "lucide-react";
```

- [ ] **Step 2: Adicionar entrada no `mainNav`** depois de "Criar PGs (lote)":

```tsx
  { href: "/criar-playergroups", label: "Criar PGs (lote)", icon: FilePlus2 },
  { href: "/gestao-profit", label: "Gestao de Profit", icon: Target },
];
```

- [ ] **Step 3: Typecheck + lint**

```bash
npx tsc --noEmit && npm run lint
```

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(profit): adiciona item no sidebar"
```

---

## Task 5: Smoke test (manual)

- [ ] **Step 1:** `npm run dev`

- [ ] **Step 2:** Acessar `/gestao-profit`. Verificar:
  - Lista renderiza com jogadores reais (~591 alunos).
  - Datas de sync aparecem no topo.
  - 3 KPI cards com counts.
  - 2 watchlists lado a lado (Próximos 1k / 10k).
  - Default thresholds (500–1000 e 7000–10000) mostram ~34 e ~26 jogadores respectivamente.

- [ ] **Step 3:** Testar filtros:
  - Mudar threshold 1k pra 800–1000 — número diminui.
  - Desmarcar "HIGH" — totais de jogadores HIGH-only somem.
  - Buscar por nome — filtra ambas tabelas.

- [ ] **Step 4:** Sidebar mostra item "Gestao de Profit"; outras páginas (`/atualiza-playergroups`, `/playergroup-unico`, `/consolidar-playergroups`, `/criar-playergroups`) continuam funcionando.

- [ ] **Step 5:** Caso de erro — desligar DB do Ranking momentaneamente (ou simular) → ver card vermelho "Erro ao carregar dados".
