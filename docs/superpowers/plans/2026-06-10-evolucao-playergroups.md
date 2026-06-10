# Evolução de Profit/Volume desde Inscrição — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma aba "Evolução desde inscrição" em `/gestao-profit` que mostra, por playergroup, o profit e o nº de torneios acumulados a partir da data de inscrição no Modo Carreira (lida de planilha xlsx via script CLI).

**Architecture:** Script CLI lê `.xlsx`, popula nova tabela `playergroup_inscriptions` no Supabase Ranking. Função server `getPlayergroupEvolutionData` faz JOIN com `rankings` (mensal) filtrando `date >= inscription_at`, extrai Profit + Count do JSON, agrega no Node. Página passa a carregar dois datasets em paralelo; `ProfitMonitor` ganha toggle entre "Snapshot atual" (existente) e "Evolução desde inscrição" (nova), compartilhando uma `Toolbar` extraída.

**Tech Stack:** Next.js 16 · React 19 · TailwindCSS 4 · pg · lucide-react · recharts (já instalado) · xlsx (a instalar).

**Important — project quirks:**
- AGENTS.md avisa: "This is NOT the Next.js you know" — Next 16 tem APIs/convenções diferentes.
- Sem framework de testes. Verificação: `npx tsc --noEmit` + scripts `tsx` ad-hoc + smoke test no browser.
- Spec: [docs/superpowers/specs/2026-06-10-evolucao-playergroups-design.md](../specs/2026-06-10-evolucao-playergroups-design.md).
- `pg` requer `raw_stats::jsonb` cast — a coluna é `json`, não `jsonb`, e `jsonb_array_elements` só aceita jsonb. Veja `scripts/probe-rankings-types.ts` pra exemplo confirmado.
- Padrão dos scripts: `import { config } from "dotenv"; config();` no topo, depois imports relativos. Saída via `console.log`, exit codes claros, idempotência quando aplicável.
- `playergroup_inscriptions` mora no **banco do Ranking** (Supabase separado, `SUPABASE_RANKING_DATABASE_URL`), NÃO no Prisma principal — por isso o setup é via script raw SQL, não via Prisma migration.
- Badge variants disponíveis: `default | success | warning | danger | secondary` (NÃO existe `destructive`).
- `recharts` já é dep — use `<LineChart>` em vez de SVG manual pro sparkline.
- Caminho da planilha de referência: `C:\Users\User\Downloads\Modo Carreira _ Dados Shark.xlsx`. Aba a ser lida: **"COM | Inscrição Modo Carreira"**.

---

## File Structure

**Criar:**
- `scripts/setup-playergroup-inscriptions-table.ts` — cria a tabela no Ranking (idempotente, `CREATE TABLE IF NOT EXISTS`).
- `scripts/import-playergroup-inscriptions.ts` — lê o `.xlsx` e popula a tabela.
- `scripts/verify-evolution-query.ts` — smoke test da função nova.
- `src/app/(dashboard)/gestao-profit/Toolbar.tsx` — toolbar compartilhada (busca + buyin classes + thresholds opcionais).
- `src/app/(dashboard)/gestao-profit/EvolutionTab.tsx` — UI da nova aba.

**Modificar:**
- `package.json` — adicionar dep `xlsx`.
- `src/lib/ranking-db.ts` — adicionar tipos + `getPlayergroupEvolutionData`.
- `src/app/(dashboard)/gestao-profit/page.tsx` — carregar ambos datasets em paralelo.
- `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx` — toggle entre abas + extrair Toolbar.

---

## Task 1: Instalar dependência `xlsx`

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Instalar**

Run: `npm install xlsx@^0.18.5`

Expected: `package.json` ganha `"xlsx": "^0.18.5"` em `dependencies` e `package-lock.json` é atualizado.

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: adiciona dep xlsx para leitura da planilha de inscricoes"
```

---

## Task 2: Criar tabela `playergroup_inscriptions` no Ranking

**Files:**
- Create: `scripts/setup-playergroup-inscriptions-table.ts`

- [ ] **Step 1: Criar o script**

```ts
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

async function main() {
  await withRankingClient(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS playergroup_inscriptions (
        nickname        text PRIMARY KEY,
        name            text,
        inscription_at  timestamptz NOT NULL,
        email           text,
        commitment      smallint,
        raw_row         jsonb,
        updated_at      timestamptz NOT NULL DEFAULT now()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS ix_pg_insc_inscription_at
        ON playergroup_inscriptions(inscription_at);
    `);
    const res = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM playergroup_inscriptions"
    );
    console.log("playergroup_inscriptions OK — linhas atuais:", res.rows[0].count);
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

- [ ] **Step 2: Rodar**

Run: `npx tsx scripts/setup-playergroup-inscriptions-table.ts`

Expected output:
```
playergroup_inscriptions OK — linhas atuais: 0
```

- [ ] **Step 3: Verificar idempotência (rodar de novo)**

Run: `npx tsx scripts/setup-playergroup-inscriptions-table.ts`

Expected: mesmo output, sem erro.

- [ ] **Step 4: Commit**

```bash
git add scripts/setup-playergroup-inscriptions-table.ts
git commit -m "feat(ranking): tabela playergroup_inscriptions + script de setup"
```

---

## Task 3: Script de import da planilha

**Files:**
- Create: `scripts/import-playergroup-inscriptions.ts`

- [ ] **Step 1: Criar o script**

```ts
import { config } from "dotenv";
config();
import * as XLSX from "xlsx";
import { withRankingClient } from "../src/lib/ranking-db";

const SHEET_NAME = "COM | Inscrição Modo Carreira";

// Colunas (1-indexed na planilha; aqui usamos 0-indexed no array da linha):
// 0 = nome | 1 = email | 2 = playergroup | 12 = commitment | 20 = inscription_at
const COL_NAME = 0;
const COL_EMAIL = 1;
const COL_PLAYERGROUP = 2;
const COL_COMMITMENT = 12;
const COL_INSCRIPTION = 20;

function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  // Excel base date: 1899-12-30 (compensa o bug do ano 1900)
  const ms = (serial - 25569) * 86400 * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function asString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length === 0 ? null : s;
}

function asNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function main() {
  const path = process.argv[2] ?? process.env.INSCRIPTIONS_XLSX_PATH;
  if (!path) {
    console.error(
      "Uso: npx tsx scripts/import-playergroup-inscriptions.ts <caminho.xlsx>"
    );
    process.exit(2);
  }

  console.log(`Lendo: ${path}`);
  const wb = XLSX.readFile(path, { cellDates: false });
  const sheet = wb.Sheets[SHEET_NAME];
  if (!sheet) {
    console.error(`Aba "${SHEET_NAME}" não encontrada. Abas disponíveis:`);
    for (const name of wb.SheetNames) console.error(`  - ${name}`);
    process.exit(1);
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: null,
  });

  let read = 0;
  let skippedNoNickname = 0;
  let skippedNoDate = 0;
  let inserted = 0;
  let updated = 0;

  await withRankingClient(async (client) => {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row)) continue;
      read++;
      const nickname = asString(row[COL_PLAYERGROUP]);
      if (!nickname) {
        skippedNoNickname++;
        continue;
      }
      const inscriptionSerial = asNumber(row[COL_INSCRIPTION]);
      const inscriptionISO = inscriptionSerial
        ? excelSerialToISO(inscriptionSerial)
        : null;
      if (!inscriptionISO) {
        skippedNoDate++;
        continue;
      }
      const name = asString(row[COL_NAME]);
      const email = asString(row[COL_EMAIL]);
      const commitment = asNumber(row[COL_COMMITMENT]);
      const rawRow = JSON.stringify(row);

      const res = await client.query<{ inserted: boolean }>(
        `INSERT INTO playergroup_inscriptions
           (nickname, name, inscription_at, email, commitment, raw_row, updated_at)
         VALUES ($1, $2, $3::timestamptz, $4, $5, $6::jsonb, now())
         ON CONFLICT (nickname) DO UPDATE
           SET name = EXCLUDED.name,
               inscription_at = EXCLUDED.inscription_at,
               email = EXCLUDED.email,
               commitment = EXCLUDED.commitment,
               raw_row = EXCLUDED.raw_row,
               updated_at = now()
         RETURNING (xmax = 0) AS inserted`,
        [nickname, name, inscriptionISO, email, commitment, rawRow]
      );
      if (res.rows[0]?.inserted) inserted++;
      else updated++;
    }
  });

  console.log("\nResumo:");
  console.log(`  Linhas lidas:           ${read}`);
  console.log(`  Inseridas:              ${inserted}`);
  console.log(`  Atualizadas:            ${updated}`);
  console.log(`  Puladas (sem nickname): ${skippedNoNickname}`);
  console.log(`  Puladas (sem data):     ${skippedNoDate}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

- [ ] **Step 2: Rodar contra a planilha real**

Run:
```
npx tsx scripts/import-playergroup-inscriptions.ts "C:\Users\User\Downloads\Modo Carreira _ Dados Shark.xlsx"
```

Expected: resumo com `Inseridas: ~1300+`, `Atualizadas: 0`, alguns pulados sem motivo grave.

- [ ] **Step 3: Verificar idempotência**

Run o mesmo comando de novo.

Expected: `Inseridas: 0`, `Atualizadas: ~1300+`.

- [ ] **Step 4: Spot-check no DB**

Run:
```
npx tsx -e "import('./src/lib/ranking-db').then(m=>m.withRankingClient(async c=>{const r=await c.query('SELECT nickname,name,inscription_at FROM playergroup_inscriptions ORDER BY inscription_at DESC LIMIT 3');console.log(r.rows);})).then(()=>process.exit(0))"
```

Expected: 3 linhas com `inscription_at` em formato ISO recente.

- [ ] **Step 5: Commit**

```bash
git add scripts/import-playergroup-inscriptions.ts
git commit -m "feat(ranking): script de import das inscricoes Modo Carreira do xlsx"
```

---

## Task 4: Estender `ranking-db.ts` com tipos + `getPlayergroupEvolutionData`

**Files:**
- Modify: `src/lib/ranking-db.ts` (adicionar no final)

- [ ] **Step 1: Adicionar tipos e função no final do arquivo**

Abrir `src/lib/ranking-db.ts` e adicionar depois da função `getProfitMonitorData` existente:

```ts
export interface PlayergroupEvolutionMonth {
  date: string; // ISO date
  profit: ProfitBreakdown;
  entries: ProfitBreakdown;
}

export interface PlayergroupEvolutionRow {
  player_id: number;
  name: string;
  nickname: string;
  inscription_at: string;
  profit_since: ProfitBreakdown;
  entries_since: ProfitBreakdown;
  last_month_profit: ProfitBreakdown;
  months_covered: number;
  months_expected: number;
  first_snapshot_after_inscription: string | null;
  monthly_series: PlayergroupEvolutionMonth[];
}

export interface PlayergroupEvolutionData {
  rows: PlayergroupEvolutionRow[];
  last_sync_mensal: string | null;
}

interface EvolutionDbRow {
  player_id: number;
  name: string | null;
  nickname: string;
  inscription_at: string;
  snapshot_date: string;
  buyin_class: BuyinClass;
  profit: string | null;
  count: string | null;
}

function emptyBreakdown(): ProfitBreakdown {
  return { LOW: 0, MEDIUM: 0, HIGH: 0 };
}

function monthsBetween(fromISO: string, toISO: string): number {
  const from = new Date(fromISO);
  const to = new Date(toISO);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  const months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  return Math.max(0, months) + 1; // inclusivo: jan→jan = 1 mês esperado
}

/**
 * Profit + entries (Count) acumulados desde a data de inscrição de cada playergroup,
 * a partir de snapshots mensais. Faz JOIN com playergroup_inscriptions pelo nickname.
 *
 * Snapshots considerados: ranking_type='mensal' com date >= inscription_at::date.
 * Profit e Count são extraídos do JSON em raw_stats (mesma estrutura usada por getProfitMonitorData).
 *
 * Quem não tem snapshot algum desde a inscrição ainda aparece (profit/entries zerados,
 * months_covered=0), pra o usuário enxergar cobertura ⚠⚠.
 */
export async function getPlayergroupEvolutionData(): Promise<PlayergroupEvolutionData> {
  return withRankingClient(async (client) => {
    const lastSyncRes = await client.query<{ last_date: string | null }>(
      `SELECT MAX(date)::text AS last_date
       FROM rankings
       WHERE ranking_type = 'mensal'`
    );
    const lastSyncMensal = lastSyncRes.rows[0]?.last_date ?? null;

    const dataRes = await client.query<EvolutionDbRow>(
      `SELECT
         p.id AS player_id,
         p.name,
         i.nickname,
         i.inscription_at::text AS inscription_at,
         r.date::text AS snapshot_date,
         r.buyin_class::text AS buyin_class,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Profit'
           LIMIT 1
         ) AS profit,
         (
           SELECT (s->>'$')
           FROM jsonb_array_elements(
             (r.raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
           ) AS s
           WHERE s->>'@id' = 'Count'
           LIMIT 1
         ) AS count
       FROM playergroup_inscriptions i
       INNER JOIN players p ON p.nickname = i.nickname
       LEFT JOIN rankings r
         ON r.player_id = p.id
        AND r.ranking_type = 'mensal'
        AND r.buyin_class IN ('LOW', 'MEDIUM', 'HIGH')
        AND r.date >= i.inscription_at::date`
    );

    interface Acc {
      player_id: number;
      name: string;
      nickname: string;
      inscription_at: string;
      profit_since: ProfitBreakdown;
      entries_since: ProfitBreakdown;
      // chave: snapshot_date -> { profit, entries }
      byDate: Map<string, { profit: ProfitBreakdown; entries: ProfitBreakdown }>;
    }
    const byPlayer = new Map<number, Acc>();

    for (const r of dataRes.rows) {
      let acc = byPlayer.get(r.player_id);
      if (!acc) {
        acc = {
          player_id: r.player_id,
          name: r.name ?? "Sem nome",
          nickname: r.nickname,
          inscription_at: r.inscription_at,
          profit_since: emptyBreakdown(),
          entries_since: emptyBreakdown(),
          byDate: new Map(),
        };
        byPlayer.set(r.player_id, acc);
      }
      // r.snapshot_date é null se o LEFT JOIN não bateu nenhum snapshot
      if (!r.snapshot_date) continue;
      const profit = r.profit ? Number(r.profit) : 0;
      const count = r.count ? Number(r.count) : 0;
      const safeProfit = Number.isFinite(profit) ? profit : 0;
      const safeCount = Number.isFinite(count) ? count : 0;

      acc.profit_since[r.buyin_class] += safeProfit;
      acc.entries_since[r.buyin_class] += safeCount;

      let month = acc.byDate.get(r.snapshot_date);
      if (!month) {
        month = { profit: emptyBreakdown(), entries: emptyBreakdown() };
        acc.byDate.set(r.snapshot_date, month);
      }
      month.profit[r.buyin_class] += safeProfit;
      month.entries[r.buyin_class] += safeCount;
    }

    const rows: PlayergroupEvolutionRow[] = [];
    for (const acc of byPlayer.values()) {
      const dates = Array.from(acc.byDate.keys()).sort();
      const monthly_series: PlayergroupEvolutionMonth[] = dates.map((d) => {
        const m = acc.byDate.get(d)!;
        return { date: d, profit: m.profit, entries: m.entries };
      });
      const lastDate = dates[dates.length - 1] ?? null;
      const last_month_profit = lastDate
        ? acc.byDate.get(lastDate)!.profit
        : emptyBreakdown();
      const months_expected = lastSyncMensal
        ? monthsBetween(acc.inscription_at, lastSyncMensal)
        : 0;
      rows.push({
        player_id: acc.player_id,
        name: acc.name,
        nickname: acc.nickname,
        inscription_at: acc.inscription_at,
        profit_since: acc.profit_since,
        entries_since: acc.entries_since,
        last_month_profit,
        months_covered: dates.length,
        months_expected,
        first_snapshot_after_inscription: dates[0] ?? null,
        monthly_series,
      });
    }

    return { rows, last_sync_mensal: lastSyncMensal };
  });
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`

Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/lib/ranking-db.ts
git commit -m "feat(ranking-db): getPlayergroupEvolutionData (profit/Count desde inscricao)"
```

---

## Task 5: Smoke test da query

**Files:**
- Create: `scripts/verify-evolution-query.ts`

- [ ] **Step 1: Criar o script**

```ts
import { config } from "dotenv";
config();
import { getPlayergroupEvolutionData } from "../src/lib/ranking-db";

async function main() {
  const data = await getPlayergroupEvolutionData();
  console.log("last_sync_mensal:", data.last_sync_mensal);
  console.log("total rows:", data.rows.length);

  if (data.rows.length === 0) {
    console.error("FAIL: 0 rows — rodou setup + import?");
    process.exit(1);
  }

  const top = [...data.rows]
    .map((r) => ({
      nick: r.nickname,
      name: r.name,
      inscrito: r.inscription_at.slice(0, 10),
      profit_total:
        r.profit_since.LOW + r.profit_since.MEDIUM + r.profit_since.HIGH,
      entries_total:
        r.entries_since.LOW + r.entries_since.MEDIUM + r.entries_since.HIGH,
      cobertura: `${r.months_covered}/${r.months_expected}`,
      first_snap: r.first_snapshot_after_inscription?.slice(0, 10) ?? null,
    }))
    .sort((a, b) => b.profit_total - a.profit_total)
    .slice(0, 5);

  console.log("\nTop 5 por profit acumulado desde inscricao:");
  for (const r of top) console.log("  ", r);

  const withGap = data.rows.filter(
    (r) => r.months_covered < r.months_expected
  ).length;
  const noSnapshot = data.rows.filter((r) => r.months_covered === 0).length;
  console.log("\nCom gap (covered<expected):", withGap);
  console.log("Sem snapshot algum (covered=0):", noSnapshot);

  const sample = data.rows.find((r) => r.monthly_series.length >= 2);
  if (sample) {
    console.log("\nSerie mensal do exemplo", sample.nickname, ":");
    for (const m of sample.monthly_series.slice(0, 6)) {
      console.log(
        "  ",
        m.date,
        "profit:",
        m.profit.LOW + m.profit.MEDIUM + m.profit.HIGH,
        "entries:",
        m.entries.LOW + m.entries.MEDIUM + m.entries.HIGH
      );
    }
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

- [ ] **Step 2: Rodar**

Run: `npx tsx scripts/verify-evolution-query.ts`

Expected:
- `total rows`: número parecido com o de inscrições importadas (alguns podem sumir se o `-COM` não existe ainda em `players`).
- Top 5 com `profit_total` > 0 e `entries_total` > 0.
- Série mensal do exemplo com pelo menos 2 entradas, datas ordenadas crescentes.
- `PASS` no final.

- [ ] **Step 3: Commit**

```bash
git add scripts/verify-evolution-query.ts
git commit -m "chore: script de verificacao da getPlayergroupEvolutionData"
```

---

## Task 6: Extrair `Toolbar` compartilhada (refactor sem mudança de comportamento)

**Files:**
- Create: `src/app/(dashboard)/gestao-profit/Toolbar.tsx`
- Modify: `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx`

- [ ] **Step 1: Criar `Toolbar.tsx`**

```tsx
"use client";

import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { BuyinClass } from "@/lib/ranking-db";

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

interface ToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  classes: Set<BuyinClass>;
  onToggleClass: (c: BuyinClass) => void;
  thresholds?: {
    low1k: number;
    high1k: number;
    low10k: number;
    high10k: number;
    onChange: (key: "low1k" | "high1k" | "low10k" | "high10k", v: number) => void;
  };
}

export function Toolbar({
  search,
  onSearchChange,
  classes,
  onToggleClass,
  thresholds,
}: ToolbarProps) {
  return (
    <Card className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-neutral-500" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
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
                onChange={() => onToggleClass(c)}
                className="h-3.5 w-3.5 accent-primary-500"
              />
              {c}
            </label>
          ))}
        </div>

        {thresholds && (
          <>
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="font-semibold text-neutral-300">1k:</span>
              de
              <Input
                type="number"
                value={thresholds.low1k}
                onChange={(e) =>
                  thresholds.onChange("low1k", Number(e.target.value) || 0)
                }
                className="h-7 w-20 text-xs"
              />
              a
              <Input
                type="number"
                value={thresholds.high1k}
                onChange={(e) =>
                  thresholds.onChange("high1k", Number(e.target.value) || 0)
                }
                className="h-7 w-20 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="font-semibold text-neutral-300">10k:</span>
              de
              <Input
                type="number"
                value={thresholds.low10k}
                onChange={(e) =>
                  thresholds.onChange("low10k", Number(e.target.value) || 0)
                }
                className="h-7 w-24 text-xs"
              />
              a
              <Input
                type="number"
                value={thresholds.high10k}
                onChange={(e) =>
                  thresholds.onChange("high10k", Number(e.target.value) || 0)
                }
                className="h-7 w-24 text-xs"
              />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
```

- [ ] **Step 2: Refatorar `ProfitMonitor.tsx` pra usar `Toolbar` (sem outras mudanças)**

No `ProfitMonitor.tsx`:
1. Adicionar import: `import { Toolbar } from "./Toolbar";`
2. Remover o bloco JSX `<Card className="p-4 space-y-4">...</Card>` que contém Search/buyin classes/1k/10k (linhas ~148-216 hoje).
3. No lugar, colocar:

```tsx
<Toolbar
  search={search}
  onSearchChange={setSearch}
  classes={classes}
  onToggleClass={toggleClass}
  thresholds={{
    low1k,
    high1k,
    low10k,
    high10k,
    onChange: (key, v) => {
      if (key === "low1k") setLow1k(v);
      else if (key === "high1k") setHigh1k(v);
      else if (key === "low10k") setLow10k(v);
      else setHigh10k(v);
    },
  }}
/>
```

4. Remover imports não mais usados em `ProfitMonitor.tsx`: `Search` de lucide-react (se não usado em outro lugar), `Input` (idem). Manter `Card`, `Badge`, etc.

- [ ] **Step 3: Verificar tipos e renderizar**

Run: `npx tsc --noEmit`

Expected: sem erros.

Run: `npm run dev` em terminal separado, abrir `http://localhost:3000/gestao-profit`.

Expected: página visualmente idêntica à anterior, todos os filtros funcionando.

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/gestao-profit/Toolbar.tsx src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx
git commit -m "refactor(gestao-profit): extrai Toolbar compartilhada"
```

---

## Task 7: Componente `EvolutionTab` (cards + tabela, sem expansão ainda)

**Files:**
- Create: `src/app/(dashboard)/gestao-profit/EvolutionTab.tsx`

- [ ] **Step 1: Criar o componente**

```tsx
"use client";

import { useMemo, useState } from "react";
import { Users, DollarSign, Activity, ChevronDown, ChevronRight, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  PlayergroupEvolutionData,
  PlayergroupEvolutionRow,
  ProfitBreakdown,
} from "@/lib/ranking-db";

interface Props {
  data: PlayergroupEvolutionData | null;
  loadError: string | null;
  search: string;
  classes: Set<BuyinClass>;
}

type SortKey = "name" | "inscription_at" | "profit_since" | "entries_since" | "last_month";

function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function fmtInt(n: number): string {
  return n.toLocaleString("pt-BR");
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR");
}

function sumBreakdown(b: ProfitBreakdown, classes: Set<BuyinClass>): number {
  let s = 0;
  if (classes.has("LOW")) s += b.LOW;
  if (classes.has("MEDIUM")) s += b.MEDIUM;
  if (classes.has("HIGH")) s += b.HIGH;
  return s;
}

interface EnrichedRow extends PlayergroupEvolutionRow {
  profit_total: number;
  entries_total: number;
  last_month_total: number;
}

function severeGap(r: EnrichedRow): boolean {
  // ⚠⚠ vermelho: primeiro snapshot é > 35 dias depois da inscrição
  if (!r.first_snapshot_after_inscription) return true;
  const ins = new Date(r.inscription_at).getTime();
  const first = new Date(r.first_snapshot_after_inscription).getTime();
  const diffDays = (first - ins) / 86400000;
  return diffDays > 35;
}

export function EvolutionTab({ data, loadError, search, classes }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("profit_since");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar evolucao: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  if (!data || data.rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-neutral-500 space-y-2">
        <p>Nenhuma inscricao carregada.</p>
        <p className="text-xs">
          Rode <code className="text-neutral-300">npx tsx scripts/import-playergroup-inscriptions.ts &lt;xlsx&gt;</code> para popular.
        </p>
      </Card>
    );
  }

  const enriched: EnrichedRow[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rows
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.nickname.toLowerCase().includes(q)
        );
      })
      .map((r) => ({
        ...r,
        profit_total: sumBreakdown(r.profit_since, classes),
        entries_total: sumBreakdown(r.entries_since, classes),
        last_month_total: sumBreakdown(r.last_month_profit, classes),
      }));
  }, [data.rows, search, classes]);

  const sorted = useMemo(() => {
    const sign = sortDir === "asc" ? 1 : -1;
    const copy = [...enriched];
    copy.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return sign * a.name.localeCompare(b.name);
        case "inscription_at":
          return sign * a.inscription_at.localeCompare(b.inscription_at);
        case "profit_since":
          return sign * (a.profit_total - b.profit_total);
        case "entries_since":
          return sign * (a.entries_total - b.entries_total);
        case "last_month":
          return sign * (a.last_month_total - b.last_month_total);
      }
    });
    return copy;
  }, [enriched, sortKey, sortDir]);

  const totals = useMemo(() => {
    let profit = 0;
    let entries = 0;
    for (const r of enriched) {
      profit += r.profit_total;
      entries += r.entries_total;
    }
    return { profit, entries, count: enriched.length };
  }, [enriched]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" || key === "inscription_at" ? "asc" : "desc");
    }
  };

  const toggleExpand = (pid: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  };

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  return (
    <>
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Inscritos com dados
              </p>
              <p className="text-2xl font-bold text-neutral-100 mt-1">
                {fmtInt(totals.count)}
              </p>
            </div>
            <Users className="h-5 w-5 text-neutral-400" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Profit acumulado
              </p>
              <p className="text-2xl font-bold text-success-500 mt-1">
                {fmtUsd(totals.profit)}
              </p>
            </div>
            <DollarSign className="h-5 w-5 text-success-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Torneios totais
              </p>
              <p className="text-2xl font-bold text-primary-500 mt-1">
                {fmtInt(totals.entries)}
              </p>
            </div>
            <Activity className="h-5 w-5 text-primary-500" />
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-neutral-100">
            Evolucao por playergroup
          </h3>
          <Badge variant="secondary">{sorted.length}</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800/60">
                <th className="py-2 pr-2 w-6"></th>
                <th
                  className="py-2 pr-2 cursor-pointer select-none"
                  onClick={() => handleSort("name")}
                >
                  Aluno{sortIndicator("name")}
                </th>
                <th
                  className="py-2 px-2 cursor-pointer select-none"
                  onClick={() => handleSort("inscription_at")}
                >
                  Inscrito em{sortIndicator("inscription_at")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("profit_since")}
                >
                  Profit desde{sortIndicator("profit_since")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("entries_since")}
                >
                  Torneios{sortIndicator("entries_since")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("last_month")}
                >
                  Ultimo mes{sortIndicator("last_month")}
                </th>
                <th className="py-2 pl-2 text-right">Cobertura</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const isExpanded = expanded.has(r.player_id);
                const severe = severeGap(r);
                const partial =
                  !severe && r.months_covered < r.months_expected;
                return (
                  <ExpandableRow
                    key={r.player_id}
                    row={r}
                    classes={classes}
                    isExpanded={isExpanded}
                    severe={severe}
                    partial={partial}
                    onToggle={() => toggleExpand(r.player_id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

interface ExpandableRowProps {
  row: EnrichedRow;
  classes: Set<BuyinClass>;
  isExpanded: boolean;
  severe: boolean;
  partial: boolean;
  onToggle: () => void;
}

function ExpandableRow({
  row,
  classes,
  isExpanded,
  severe,
  partial,
  onToggle,
}: ExpandableRowProps) {
  return (
    <>
      <tr
        className="border-b border-neutral-800/40 hover:bg-neutral-900/40 cursor-pointer"
        onClick={onToggle}
      >
        <td className="py-2 pr-2 text-neutral-500">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </td>
        <td className="py-2 pr-2 min-w-0">
          <div className="text-neutral-100 truncate">{row.name}</div>
          <div className="text-[10px] text-neutral-500 truncate">
            {row.nickname}
          </div>
        </td>
        <td className="py-2 px-2 text-neutral-400 whitespace-nowrap">
          {fmtDate(row.inscription_at)}
        </td>
        <td className="py-2 px-2 text-right text-success-500 tabular-nums font-medium">
          {fmtUsd(row.profit_total)}
        </td>
        <td className="py-2 px-2 text-right text-neutral-100 tabular-nums">
          {fmtInt(row.entries_total)}
        </td>
        <td className="py-2 px-2 text-right text-neutral-400 tabular-nums">
          {fmtUsd(row.last_month_total)}
        </td>
        <td className="py-2 pl-2 text-right">
          <span
            className="inline-flex items-center gap-1 tabular-nums"
            title={
              severe
                ? `Inscricao em ${fmtDate(row.inscription_at)}, primeiro snapshot disponivel ${row.first_snapshot_after_inscription ? "em " + fmtDate(row.first_snapshot_after_inscription) : "inexistente"} — historico parcial significativo`
                : partial
                  ? "Faltam snapshots no meio do periodo"
                  : "Cobertura completa"
            }
          >
            <span className="text-neutral-300">
              {row.months_covered}/{row.months_expected || "-"}
            </span>
            {severe && (
              <Badge variant="danger" className="text-[9px] px-1 py-0">
                ⚠⚠
              </Badge>
            )}
            {partial && (
              <Badge variant="warning" className="text-[9px] px-1 py-0">
                ⚠
              </Badge>
            )}
          </span>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-neutral-900/30">
          <td colSpan={7} className="px-4 py-3">
            <MonthlyDetail row={row} classes={classes} />
          </td>
        </tr>
      )}
    </>
  );
}

function MonthlyDetail({
  row,
  classes,
}: {
  row: EnrichedRow;
  classes: Set<BuyinClass>;
}) {
  // placeholder: tabela simples. Sparkline adicionado na Task 8.
  if (row.monthly_series.length === 0) {
    return (
      <p className="text-xs text-neutral-500">Sem snapshots disponiveis.</p>
    );
  }
  return (
    <div className="space-y-2">
      <table className="text-[11px]">
        <thead className="text-neutral-500">
          <tr>
            <th className="pr-4 text-left">Mes</th>
            <th className="pr-4 text-right">Profit</th>
            <th className="text-right">Torneios</th>
          </tr>
        </thead>
        <tbody>
          {row.monthly_series.map((m) => (
            <tr key={m.date}>
              <td className="pr-4 text-neutral-300">{fmtDate(m.date)}</td>
              <td className="pr-4 text-right text-success-500 tabular-nums">
                {fmtUsd(sumBreakdown(m.profit, classes))}
              </td>
              <td className="text-right text-neutral-100 tabular-nums">
                {fmtInt(sumBreakdown(m.entries, classes))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`

Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/app/(dashboard)/gestao-profit/EvolutionTab.tsx
git commit -m "feat(gestao-profit): EvolutionTab com cards + tabela ordenavel"
```

---

## Task 8: Sparkline com recharts no detalhe expandido

**Files:**
- Modify: `src/app/(dashboard)/gestao-profit/EvolutionTab.tsx`

- [ ] **Step 1: Substituir `MonthlyDetail` por versão com gráfico**

No `EvolutionTab.tsx`, adicionar no topo (com os outros imports):

```tsx
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
```

Substituir o componente `MonthlyDetail` inteiro por:

```tsx
function MonthlyDetail({
  row,
  classes,
}: {
  row: EnrichedRow;
  classes: Set<BuyinClass>;
}) {
  const chartData = useMemo(
    () =>
      row.monthly_series.map((m) => ({
        date: m.date.slice(0, 7), // YYYY-MM
        profit: sumBreakdown(m.profit, classes),
        entries: sumBreakdown(m.entries, classes),
      })),
    [row.monthly_series, classes]
  );

  if (chartData.length === 0) {
    return (
      <p className="text-xs text-neutral-500">Sem snapshots disponiveis.</p>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 items-start">
      <div className="h-32 min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
          >
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: "#737373" }}
              axisLine={{ stroke: "#404040" }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#737373" }}
              axisLine={{ stroke: "#404040" }}
              tickLine={false}
              width={48}
              tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
            />
            <Tooltip
              contentStyle={{
                background: "#171717",
                border: "1px solid #404040",
                borderRadius: 4,
                fontSize: 11,
              }}
              labelStyle={{ color: "#a3a3a3" }}
              formatter={(v: number, name: string) =>
                name === "profit" ? [fmtUsd(v), "Profit"] : [fmtInt(v), "Torneios"]
              }
            />
            <Line
              type="monotone"
              dataKey="profit"
              stroke="#22c55e"
              strokeWidth={2}
              dot={{ r: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="text-[11px]">
        <thead className="text-neutral-500">
          <tr>
            <th className="pr-4 text-left">Mes</th>
            <th className="pr-4 text-right">Profit</th>
            <th className="text-right">Torneios</th>
          </tr>
        </thead>
        <tbody>
          {row.monthly_series.map((m) => (
            <tr key={m.date}>
              <td className="pr-4 text-neutral-300">{fmtDate(m.date)}</td>
              <td className="pr-4 text-right text-success-500 tabular-nums">
                {fmtUsd(sumBreakdown(m.profit, classes))}
              </td>
              <td className="text-right text-neutral-100 tabular-nums">
                {fmtInt(sumBreakdown(m.entries, classes))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`

Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add src/app/(dashboard)/gestao-profit/EvolutionTab.tsx
git commit -m "feat(gestao-profit): sparkline de profit mensal no detalhe expandido"
```

---

## Task 9: Toggle de aba em `ProfitMonitor` e wire na page

**Files:**
- Modify: `src/app/(dashboard)/gestao-profit/page.tsx`
- Modify: `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx`

- [ ] **Step 1: Atualizar `page.tsx` para carregar ambos os datasets**

Substituir o conteúdo de `src/app/(dashboard)/gestao-profit/page.tsx` por:

```tsx
import {
  getProfitMonitorData,
  getPlayergroupEvolutionData,
  type ProfitMonitorData,
  type PlayergroupEvolutionData,
} from "@/lib/ranking-db";
import { ProfitMonitor } from "./ProfitMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function GestaoProfitPage() {
  let snapshotData: ProfitMonitorData = {
    rows: [],
    last_sync_semestral: null,
    last_sync_mensal: null,
  };
  let snapshotError: string | null = null;
  let evolutionData: PlayergroupEvolutionData | null = null;
  let evolutionError: string | null = null;

  const [snapRes, evoRes] = await Promise.allSettled([
    getProfitMonitorData(),
    getPlayergroupEvolutionData(),
  ]);

  if (snapRes.status === "fulfilled") snapshotData = snapRes.value;
  else snapshotError = snapRes.reason instanceof Error ? snapRes.reason.message : String(snapRes.reason);

  if (evoRes.status === "fulfilled") evolutionData = evoRes.value;
  else evolutionError = evoRes.reason instanceof Error ? evoRes.reason.message : String(evoRes.reason);

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Gestao de Profit</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Snapshot atual de profit semestral/mensal e evolucao desde a
          inscricao no Modo Carreira.
        </p>
      </div>
      <ProfitMonitor
        snapshotData={snapshotData}
        snapshotError={snapshotError}
        evolutionData={evolutionData}
        evolutionError={evolutionError}
      />
    </div>
  );
}
```

- [ ] **Step 2: Atualizar `ProfitMonitor.tsx` com toggle + share state**

Substituir a interface `Props` e o início do componente. O arquivo passa a ter esta estrutura:

```tsx
"use client";

import { useMemo, useState } from "react";
import { Target, XCircle, TrendingUp, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  PlayergroupEvolutionData,
  ProfitMonitorData,
  ProfitRow,
} from "@/lib/ranking-db";
import { Toolbar } from "./Toolbar";
import { EvolutionTab } from "./EvolutionTab";

interface Props {
  snapshotData: ProfitMonitorData;
  snapshotError: string | null;
  evolutionData: PlayergroupEvolutionData | null;
  evolutionError: string | null;
}

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

type ViewMode = "snapshot" | "evolution";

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

function sumClasses(
  b: { LOW: number; MEDIUM: number; HIGH: number },
  classes: Set<BuyinClass>
): number {
  let s = 0;
  if (classes.has("LOW")) s += b.LOW;
  if (classes.has("MEDIUM")) s += b.MEDIUM;
  if (classes.has("HIGH")) s += b.HIGH;
  return s;
}

export function ProfitMonitor({
  snapshotData,
  snapshotError,
  evolutionData,
  evolutionError,
}: Props) {
  const [view, setView] = useState<ViewMode>("snapshot");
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

  const handleThresholdChange = (
    key: "low1k" | "high1k" | "low10k" | "high10k",
    v: number
  ) => {
    if (key === "low1k") setLow1k(v);
    else if (key === "high1k") setHigh1k(v);
    else if (key === "low10k") setLow10k(v);
    else setHigh10k(v);
  };

  return (
    <>
      <div className="text-[11px] text-neutral-500 flex gap-4">
        <span>
          Semestral atualizado em{" "}
          <strong>{fmtDate(snapshotData.last_sync_semestral)}</strong>
        </span>
        <span>
          Mensal atualizado em{" "}
          <strong>{fmtDate(snapshotData.last_sync_mensal)}</strong>
        </span>
      </div>

      <div className="inline-flex rounded-md border border-neutral-800 bg-background-secondary p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setView("snapshot")}
          className={`px-3 py-1.5 rounded ${view === "snapshot" ? "bg-neutral-800 text-neutral-100" : "text-neutral-400 hover:text-neutral-200"}`}
        >
          Snapshot atual
        </button>
        <button
          type="button"
          onClick={() => setView("evolution")}
          className={`px-3 py-1.5 rounded ${view === "evolution" ? "bg-neutral-800 text-neutral-100" : "text-neutral-400 hover:text-neutral-200"}`}
        >
          Evolucao desde inscricao
        </button>
      </div>

      <Toolbar
        search={search}
        onSearchChange={setSearch}
        classes={classes}
        onToggleClass={toggleClass}
        thresholds={
          view === "snapshot"
            ? {
                low1k,
                high1k,
                low10k,
                high10k,
                onChange: handleThresholdChange,
              }
            : undefined
        }
      />

      {view === "snapshot" ? (
        <SnapshotView
          data={snapshotData}
          loadError={snapshotError}
          search={search}
          classes={classes}
          low1k={low1k}
          high1k={high1k}
          low10k={low10k}
          high10k={high10k}
        />
      ) : (
        <EvolutionTab
          data={evolutionData}
          loadError={evolutionError}
          search={search}
          classes={classes}
        />
      )}
    </>
  );
}

interface SnapshotViewProps {
  data: ProfitMonitorData;
  loadError: string | null;
  search: string;
  classes: Set<BuyinClass>;
  low1k: number;
  high1k: number;
  low10k: number;
  high10k: number;
}

function SnapshotView({
  data,
  loadError,
  search,
  classes,
  low1k,
  high1k,
  low10k,
  high10k,
}: SnapshotViewProps) {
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
        .sort(
          (a, b) =>
            1000 - a.semestral_total - (1000 - b.semestral_total)
        ),
    [enriched, low1k, high1k]
  );

  const near10k = useMemo(
    () =>
      enriched
        .filter(
          (r) => r.semestral_total >= low10k && r.semestral_total <= high10k
        )
        .sort(
          (a, b) =>
            10000 - a.semestral_total - (10000 - b.semestral_total)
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
  const accentClass =
    accent === "primary" ? "text-primary-500" : "text-success-500";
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

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`

Expected: sem erros.

- [ ] **Step 3: Smoke test no browser**

Run: `npm run dev` (se ainda não estiver rodando).

Abrir `http://localhost:3000/gestao-profit` e verificar:
- Toggle visível com "Snapshot atual" selecionado por padrão.
- Toolbar visível com busca + buyin classes + thresholds 1k/10k.
- 3 cards e 2 watchlists renderizam igual ao antes da feature.
- Clicar em "Evolucao desde inscricao":
  - Thresholds desaparecem da toolbar.
  - 3 cards trocam para Inscritos / Profit acumulado / Torneios totais.
  - Tabela única renderiza com playergroups, ordenação clicável funciona.
  - Clicar em uma linha expande detalhe com gráfico recharts + tabelinha mensal.
  - Badges de cobertura ⚠/⚠⚠ aparecem quando aplicável (tooltip ao passar mouse).
- Voltar para "Snapshot atual": volta tudo, busca persiste entre as views.

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/gestao-profit/page.tsx src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx
git commit -m "feat(gestao-profit): aba Evolucao desde inscricao integrada"
```

---

## Self-Review Checklist

- [x] Cada item do spec mapeia para uma task (tabela → Task 2; script import → Task 3; função evolution → Task 4; toolbar compartilhada → Task 6; toggle/UI → Tasks 7, 8, 9).
- [x] Sem placeholders genéricos (todo código está escrito).
- [x] Tipos consistentes: `ProfitBreakdown` reusado em `PlayergroupEvolutionRow`; `BuyinClass` consistente em todos componentes; nomes de função/import casam (`getPlayergroupEvolutionData`, `EvolutionTab`, `Toolbar`).
- [x] Caminhos de arquivo absolutos no projeto; comandos de teste/verificação exatos.
