# Disparos da IA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova página `/disparos-ia` que mostra, semana a semana, os resumos das conversas do EV com todos os alunos (1 linha por aluno, expansível pro detalhe diário), navegando semanas passadas como arquivo.

**Architecture:** Server Component lê `aluno_resumo_diario` (Supabase/ranking-db) por intervalo de semana; a agregação por aluno é feita em módulo puro (`src/lib/disparos.ts`); a matemática de semana em outro módulo puro (`src/lib/semana.ts`); a navegação entre semanas é via query param na URL; cada linha linka pra ficha individual via lookup em lote no Prisma (`curseduca_id → Student.id`). Só leitura, sem mudança de schema.

**Tech Stack:** Next.js 16 (App Router, server components), TypeScript, `pg` via `withRankingClient`, Prisma (só lookup), Tailwind + componentes `@/components/ui/*`, lucide-react.

> **Nota sobre verificação (importante):** este repo **não tem framework de testes** (só `dev/build/start/lint`). O padrão do repo é scripts de verificação em `scripts/verify-*.ts` rodados com `npx tsx`. Este plano segue esse padrão: lógica pura é verificada por script (falha→passa), e a UI/DB por `npx tsc --noEmit`, `npm run lint` e rodar o app. `import type` é apagado em runtime, então os scripts de verificação das funções puras não abrem conexão de banco.

---

## File Structure

- **Create** `src/lib/semana.ts` — matemática de semana (segunda→domingo, fuso America/São_Paulo). Funções puras + um helper de "hoje em SP". Sem I/O de banco.
- **Create** `src/lib/disparos.ts` — agregação pura: agrupa linhas diárias por aluno e calcula os totais da semana. Só `import type` de `aluno-db`.
- **Modify** `src/lib/aluno-db.ts` — novo tipo `ResumoDiarioComAluno` + função fina `getResumosDaSemana(inicio, fim)` (query + join, retorna linhas achatadas).
- **Create** `src/app/(dashboard)/disparos-ia/page.tsx` — Server Component: resolve semana, busca, agrega, lookup Prisma, renderiza cabeçalho + tabela.
- **Create** `src/app/(dashboard)/disparos-ia/DisparosRow.tsx` — Client Component: linha da tabela com expansão do detalhe diário.
- **Modify** `src/components/layout/sidebar.tsx` — item de menu "Disparos da IA".
- **Create** `scripts/verify-semana.ts` — verificação pura de `semana.ts`.
- **Create** `scripts/verify-disparos.ts` — verificação pura de `disparos.ts`.

---

## Task 1: Utilitário de semana (`src/lib/semana.ts`)

**Files:**
- Create: `src/lib/semana.ts`
- Verify: `scripts/verify-semana.ts`

- [ ] **Step 1: Escrever o script de verificação (faz o papel do teste)**

Create `scripts/verify-semana.ts`:

```ts
import assert from "node:assert/strict";
import {
  segundaDaSemana,
  resolverSemana,
  semanaAnterior,
  semanaSeguinte,
  rotuloSemana,
} from "../src/lib/semana";

// Qualquer dia da semana normaliza pra segunda (início). Jun/29 2026 é segunda-feira.
assert.equal(segundaDaSemana("2026-07-01"), "2026-06-29"); // quarta
assert.equal(segundaDaSemana("2026-07-05"), "2026-06-29"); // domingo (fim da mesma semana)
assert.equal(segundaDaSemana("2026-06-29"), "2026-06-29"); // a própria segunda

// resolverSemana devolve inicio (segunda) e fim (domingo)
assert.deepEqual(resolverSemana("2026-07-01"), {
  key: "2026-06-29",
  inicio: "2026-06-29",
  fim: "2026-07-05",
});

// Navegação, incluindo virada de mês e de ano
assert.equal(semanaAnterior("2026-06-29"), "2026-06-22");
assert.equal(semanaSeguinte("2026-06-29"), "2026-07-06");
assert.equal(semanaSeguinte("2025-12-29"), "2026-01-05"); // vira o ano

// Rótulo pt-BR, dia sem zero à esquerda
assert.equal(rotuloSemana("2026-06-29", "2026-07-05"), "29 jun – 5 jul");

console.log("verify-semana OK");
```

- [ ] **Step 2: Rodar e confirmar que FALHA**

Run: `npx tsx scripts/verify-semana.ts`
Expected: FALHA — não resolve `../src/lib/semana` (módulo não existe ainda).

- [ ] **Step 3: Implementar `src/lib/semana.ts`**

Create `src/lib/semana.ts`:

```ts
// Matemática de semana: segunda (início) → domingo (fim), fuso America/São_Paulo.
// Datas circulam como "YYYY-MM-DD" (string), consistente com `dia::text` da tabela.
// A aritmética usa Date em espaço UTC só pra calcular dia-da-semana/offset — nunca
// depende do fuso do servidor, porque a data de calendário já vem como string.

const MESES_PT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function parseUTC(dia: string): Date {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Soma `n` dias (pode ser negativo) a uma data "YYYY-MM-DD". */
export function addDias(dia: string, n: number): string {
  const d = parseUTC(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return fmtUTC(d);
}

/** Data de hoje no fuso America/São_Paulo, como "YYYY-MM-DD". */
export function hojeEmSaoPaulo(): string {
  // en-CA formata como ISO (YYYY-MM-DD).
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Segunda-feira (início) da semana que contém `dia`. */
export function segundaDaSemana(dia: string): string {
  const d = parseUTC(dia);
  const dow = d.getUTCDay(); // 0=domingo, 1=segunda, ... 6=sábado
  const offset = dow === 0 ? -6 : 1 - dow; // domingo volta 6 dias; senão até a segunda
  return addDias(dia, offset);
}

/** Semana atual (key = segunda), baseada na data de São Paulo. */
export function semanaAtualKey(): string {
  return segundaDaSemana(hojeEmSaoPaulo());
}

/**
 * Resolve a semana a partir de um key (ou qualquer dia). Se `key` for undefined,
 * usa a semana atual. `inicio` = segunda, `fim` = domingo.
 */
export function resolverSemana(key?: string): {
  key: string;
  inicio: string;
  fim: string;
} {
  const inicio = key ? segundaDaSemana(key) : semanaAtualKey();
  return { key: inicio, inicio, fim: addDias(inicio, 6) };
}

export function semanaAnterior(key: string): string {
  return addDias(segundaDaSemana(key), -7);
}

export function semanaSeguinte(key: string): string {
  return addDias(segundaDaSemana(key), 7);
}

/** Rótulo pt-BR do intervalo, ex.: "29 jun – 5 jul". */
export function rotuloSemana(inicio: string, fim: string): string {
  const [, mi, di] = inicio.split("-").map(Number);
  const [, mf, df] = fim.split("-").map(Number);
  return `${di} ${MESES_PT[mi - 1]} – ${df} ${MESES_PT[mf - 1]}`;
}
```

- [ ] **Step 4: Rodar e confirmar que PASSA**

Run: `npx tsx scripts/verify-semana.ts`
Expected: imprime `verify-semana OK`, sai 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/semana.ts scripts/verify-semana.ts
git commit -m "feat(disparos): utilitario de semana (segunda-domingo, fuso SP)"
```

---

## Task 2: Agregação pura (`src/lib/disparos.ts`)

**Files:**
- Create: `src/lib/disparos.ts`
- Verify: `scripts/verify-disparos.ts`

- [ ] **Step 1: Escrever o script de verificação**

Create `scripts/verify-disparos.ts`:

```ts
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
assert.equal(ana.sentimentoPior, "risco");        // pior da semana
assert.equal(ana.diasAtivos, 2);
assert.equal(ana.totalMensagens, 5);
assert.deepEqual(ana.assuntos, ["spots", "acesso"]); // distintos, ordem preservada
assert.equal(ana.dias.length, 2);

assert.deepEqual(totaisSemana(linhas), {
  alunos: 2,
  mensagens: 6,
  risco: 1,
  atencao: 1,
});

console.log("verify-disparos OK");
```

- [ ] **Step 2: Rodar e confirmar que FALHA**

Run: `npx tsx scripts/verify-disparos.ts`
Expected: FALHA — não resolve `../src/lib/disparos`.

- [ ] **Step 3: Implementar `src/lib/disparos.ts`**

Create `src/lib/disparos.ts`:

```ts
// Agregação pura da semana. Não faz I/O — recebe as linhas diárias (já ordenadas
// por nome, dia asc) e agrupa por aluno. `import type` é apagado em runtime.
import type { ResumoDiarioComAluno } from "@/lib/aluno-db";

export type Sentimento = "ok" | "atencao" | "risco";

export interface LinhaSemana {
  aluno_id: string;
  nome: string | null;
  curseduca_id: string | null;
  sentimentoPior: Sentimento;
  diasAtivos: number;
  totalMensagens: number;
  assuntos: string[];
  dias: ResumoDiarioComAluno[];
}

export interface TotaisSemana {
  alunos: number;
  mensagens: number;
  risco: number;
  atencao: number;
}

const SEVERIDADE: Record<Sentimento, number> = { ok: 0, atencao: 1, risco: 2 };

/**
 * Agrupa as linhas diárias por aluno. Preserva a ordem de entrada (as linhas já
 * chegam ordenadas por nome, dia asc), então `dias` fica em ordem cronológica.
 */
export function agregarSemana(rows: ResumoDiarioComAluno[]): LinhaSemana[] {
  const porAluno = new Map<string, LinhaSemana>();
  for (const r of rows) {
    let linha = porAluno.get(r.aluno_id);
    if (!linha) {
      linha = {
        aluno_id: r.aluno_id,
        nome: r.nome,
        curseduca_id: r.curseduca_id,
        sentimentoPior: "ok",
        diasAtivos: 0,
        totalMensagens: 0,
        assuntos: [],
        dias: [],
      };
      porAluno.set(r.aluno_id, linha);
    }
    linha.dias.push(r);
    linha.diasAtivos += 1;
    linha.totalMensagens += r.qtd_mensagens ?? 0;
    if (SEVERIDADE[r.sentimento] > SEVERIDADE[linha.sentimentoPior]) {
      linha.sentimentoPior = r.sentimento;
    }
    if (r.assunto && !linha.assuntos.includes(r.assunto)) {
      linha.assuntos.push(r.assunto);
    }
  }
  return Array.from(porAluno.values());
}

/** Números-resumo do topo da página. */
export function totaisSemana(linhas: LinhaSemana[]): TotaisSemana {
  return {
    alunos: linhas.length,
    mensagens: linhas.reduce((s, l) => s + l.totalMensagens, 0),
    risco: linhas.filter((l) => l.sentimentoPior === "risco").length,
    atencao: linhas.filter((l) => l.sentimentoPior === "atencao").length,
  };
}
```

> **Nota:** `ResumoDiarioComAluno` é criado na Task 3. `import type` não executa nada em runtime, então `verify-disparos.ts` roda mesmo antes da Task 3 existir? Não — o TS ainda precisa do tipo pra compilar o script. **Faça a Task 3 antes de rodar o Step 4 desta task**, OU rode as tasks na ordem 1 → 3 → 2. Para manter TDD limpo, a ordem recomendada é: Task 1, depois Task 3 (tipo + DB), depois Task 2 (esta). Se estiver seguindo em ordem numérica, apenas adie o Step 4 até a Task 3 estar pronta.

- [ ] **Step 4: Rodar e confirmar que PASSA** (após a Task 3 existir)

Run: `npx tsx scripts/verify-disparos.ts`
Expected: imprime `verify-disparos OK`, sai 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/disparos.ts scripts/verify-disparos.ts
git commit -m "feat(disparos): agregacao semanal por aluno (pura)"
```

---

## Task 3: Leitura no ranking-db (`getResumosDaSemana`)

**Files:**
- Modify: `src/lib/aluno-db.ts` (adicionar no fim do arquivo)

- [ ] **Step 1: Adicionar tipo + função em `src/lib/aluno-db.ts`**

Adicione ao FINAL de `src/lib/aluno-db.ts` (depois de `getAlunoResumosDiarios`):

```ts
export interface ResumoDiarioComAluno {
  id: string;
  aluno_id: string;
  nome: string | null;
  curseduca_id: string | null;
  dia: string; // date -> ::text
  resumo: string;
  sentimento: "ok" | "atencao" | "risco";
  assunto: string | null;
  qtd_mensagens: number | null;
}

/**
 * Todas as linhas de aluno_resumo_diario no intervalo [inicio, fim] (inclusive),
 * com nome/curseduca_id do aluno, achatadas e ordenadas por nome e dia asc.
 * inicio/fim = "YYYY-MM-DD". A agregação por aluno é feita fora (src/lib/disparos.ts).
 */
export async function getResumosDaSemana(
  inicio: string,
  fim: string
): Promise<ResumoDiarioComAluno[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<ResumoDiarioComAluno>(
      `select
         r.id,
         r.aluno_id,
         a.nome,
         a.curseduca_id,
         r.dia::text          as dia,
         r.resumo,
         r.sentimento,
         r.assunto,
         r.qtd_mensagens
       from aluno_resumo_diario r
       join aluno a on a.id = r.aluno_id
       where r.dia >= $1 and r.dia <= $2
       order by a.nome nulls last, r.dia asc`,
      [inicio, fim]
    );
    return res.rows;
  });
}
```

- [ ] **Step 2: Checar tipos (compila)**

Run: `npx tsc --noEmit`
Expected: sem erros novos referentes a `aluno-db.ts` / `getResumosDaSemana`.

- [ ] **Step 3: Rodar a verificação da Task 2 (agora o tipo existe)**

Run: `npx tsx scripts/verify-disparos.ts`
Expected: imprime `verify-disparos OK`.

- [ ] **Step 4: Commit**

```bash
git add src/lib/aluno-db.ts
git commit -m "feat(disparos): getResumosDaSemana (leitura por intervalo no ranking-db)"
```

---

## Task 4: Linha expansível (`DisparosRow.tsx`)

**Files:**
- Create: `src/app/(dashboard)/disparos-ia/DisparosRow.tsx`

- [ ] **Step 1: Criar o Client Component**

Create `src/app/(dashboard)/disparos-ia/DisparosRow.tsx`:

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { fmtDate, initials } from "@/lib/aluno-format";
import { ChevronRight, ChevronDown, Eye } from "lucide-react";
import type { LinhaSemana, Sentimento } from "@/lib/disparos";

const SENT_VARIANT: Record<Sentimento, "success" | "warning" | "danger"> = {
  ok: "success",
  atencao: "warning",
  risco: "danger",
};

const SENT_LABEL: Record<Sentimento, string> = {
  ok: "OK",
  atencao: "Atenção",
  risco: "Risco",
};

export function DisparosRow({
  linha,
  studentId,
}: {
  linha: LinhaSemana;
  studentId: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr
        className="group cursor-pointer border-b border-neutral-800/40 transition-colors hover:bg-neutral-800/20"
        onClick={() => setOpen((o) => !o)}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-3">
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 text-neutral-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-neutral-600" />
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-300 ring-1 ring-neutral-700/50">
              {initials(linha.nome ?? "?")}
            </div>
            <span className="text-sm font-medium text-neutral-100">
              {linha.nome ?? "Sem nome"}
            </span>
          </div>
        </td>
        <td className="px-4 py-3">
          <Badge variant={SENT_VARIANT[linha.sentimentoPior]} dot>
            {SENT_LABEL[linha.sentimentoPior]}
          </Badge>
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {linha.diasAtivos}
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {linha.totalMensagens}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {linha.assuntos.slice(0, 3).map((a) => (
              <span
                key={a}
                className="rounded bg-neutral-800/60 px-1.5 py-0.5 text-[10px] text-neutral-300"
              >
                {a}
              </span>
            ))}
            {linha.assuntos.length > 3 && (
              <span className="text-[10px] text-neutral-500">
                +{linha.assuntos.length - 3}
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-right">
          {studentId && (
            <Link
              href={`/students/${studentId}`}
              title="Ver ficha"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            >
              <Eye className="h-3.5 w-3.5" />
            </Link>
          )}
        </td>
      </tr>

      {open && (
        <tr className="border-b border-neutral-800/40 bg-neutral-900/40">
          <td colSpan={6} className="px-4 py-3">
            <ul className="space-y-3 pl-10">
              {linha.dias.map((d) => (
                <li key={d.id} className="text-xs">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-neutral-500">
                      {fmtDate(d.dia)}
                    </span>
                    <Badge variant={SENT_VARIANT[d.sentimento]} dot>
                      {SENT_LABEL[d.sentimento]}
                    </Badge>
                    {d.assunto && (
                      <span className="text-[11px] font-medium text-neutral-300">
                        {d.assunto}
                      </span>
                    )}
                  </div>
                  <p className="text-neutral-300">{d.resumo}</p>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
```

> **Verificar antes:** `initials` e `fmtDate` existem em `@/lib/aluno-format` (usados por `HistoricoTab.tsx` e `students/[id]/page.tsx`). Se `initials` não existir lá, use `(linha.nome ?? "?").split(" ").map(n => n[0]).join("").slice(0,2).toUpperCase()` inline.

- [ ] **Step 2: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erros em `DisparosRow.tsx`.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/disparos-ia/DisparosRow.tsx"
git commit -m "feat(disparos): linha da tabela expansivel (client)"
```

---

## Task 5: Página (`disparos-ia/page.tsx`)

**Files:**
- Create: `src/app/(dashboard)/disparos-ia/page.tsx`

- [ ] **Step 1: Criar o Server Component**

Create `src/app/(dashboard)/disparos-ia/page.tsx`:

```tsx
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getResumosDaSemana } from "@/lib/aluno-db";
import { agregarSemana, totaisSemana } from "@/lib/disparos";
import {
  resolverSemana,
  semanaAtualKey,
  semanaAnterior,
  semanaSeguinte,
  rotuloSemana,
} from "@/lib/semana";
import { Card } from "@/components/ui/card";
import { DisparosRow } from "./DisparosRow";
import { ChevronLeft, ChevronRight, Bot } from "lucide-react";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function DisparosIaPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>;
}) {
  const { semana } = await searchParams;
  const { key, inicio, fim } = resolverSemana(semana);

  const rows = await getResumosDaSemana(inicio, fim).catch(() => []);
  const linhas = agregarSemana(rows);
  const totais = totaisSemana(linhas);

  // Lookup em lote curseduca_id -> Student.id (banco Prisma pode estar fora no dev).
  const cursIds = linhas
    .map((l) => l.curseduca_id)
    .filter((x): x is string => Boolean(x));
  const students = cursIds.length
    ? await prisma.student
        .findMany({
          where: { cursEducaId: { in: cursIds } },
          select: { id: true, cursEducaId: true },
        })
        .catch(() => [] as { id: string; cursEducaId: string | null }[])
    : [];
  const studentByCurseduca = new Map(
    students.map((s) => [s.cursEducaId, s.id])
  );

  const atual = semanaAtualKey();
  const ehSemanaAtual = key >= atual; // não navega pro futuro
  const hrefAnterior = `/disparos-ia?semana=${semanaAnterior(key)}`;
  const hrefSeguinte = `/disparos-ia?semana=${semanaSeguinte(key)}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-neutral-50">
            <Bot className="h-5 w-5 text-primary-500" /> Disparos da IA
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            Resumos das conversas do EV com os alunos, por semana
          </p>
        </div>

        {/* Seletor de semana */}
        <div className="flex items-center gap-1">
          <Link
            href={hrefAnterior}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            title="Semana anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-[140px] text-center text-sm font-medium text-neutral-200">
            {rotuloSemana(inicio, fim)}
          </span>
          {ehSemanaAtual ? (
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-700"
              title="Semana atual"
            >
              <ChevronRight className="h-4 w-4" />
            </span>
          ) : (
            <Link
              href={hrefSeguinte}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
              title="Próxima semana"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Números-resumo */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Alunos contatados
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            {totais.alunos}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Mensagens
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            {totais.mensagens}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Em risco / atenção
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            <span className="text-danger-500">{totais.risco}</span>
            <span className="text-neutral-600"> / </span>
            <span className="text-warning-500">{totais.atencao}</span>
          </p>
        </Card>
      </div>

      {/* Tabela */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Aluno
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Sentimento
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Dias
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Msgs
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Assuntos
                </th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Ficha
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Bot className="h-10 w-10 text-neutral-700" />
                      <p className="text-sm text-neutral-400">
                        Nenhuma conversa do EV nesta semana.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                linhas.map((linha) => (
                  <DisparosRow
                    key={linha.aluno_id}
                    linha={linha}
                    studentId={
                      linha.curseduca_id
                        ? studentByCurseduca.get(linha.curseduca_id) ?? null
                        : null
                    }
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
```

> **Verificar antes:** classes de cor `text-danger-500` / `text-warning-500` existem no tema? A `Badge` usa variantes `danger`/`warning`, então provavelmente sim. Se `tsc`/build não reclamar (Tailwind não gera erro de compile por classe inexistente, só não estiliza), confirme visualmente no Step 3; se a cor não aparecer, troque por `text-red-500` / `text-amber-500` ou a cor equivalente já usada no projeto.

- [ ] **Step 2: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/disparos-ia/page.tsx"
git commit -m "feat(disparos): pagina semanal /disparos-ia (server component)"
```

---

## Task 6: Item de menu na sidebar

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Importar o ícone `Bot`**

Em `src/components/layout/sidebar.tsx`, no bloco de import de `lucide-react`, adicione `Bot` à lista (ex.: junto de `Target`):

```ts
  Target,
  Bot,
```

- [ ] **Step 2: Adicionar o item ao `mainNav`, logo após "Alunos"**

Troque a linha do item "Alunos" por ela + a nova entrada:

```ts
  { href: "/students", label: "Alunos", icon: Users },
  { href: "/disparos-ia", label: "Disparos da IA", icon: Bot },
```

- [ ] **Step 3: Checar tipos + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: sem erros novos.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(disparos): item de menu Disparos da IA na sidebar"
```

---

## Task 7: Verificação final (build + app)

**Files:** nenhum (só verificação)

- [ ] **Step 1: Build de produção**

Run: `npm run build`
Expected: build conclui sem erro; a rota `/disparos-ia` aparece na lista de rotas.

- [ ] **Step 2: Lint**

Run: `npm run lint`
Expected: sem erros.

- [ ] **Step 3: Rodar o app e checar visualmente**

Run: `npm run dev` e abrir `http://localhost:3000/disparos-ia` (requer `SUPABASE_RANKING_DATABASE_URL` no `.env`).
Confirmar:
- Menu mostra "Disparos da IA" (e só ele fica ativo, não "Alunos").
- Cabeçalho com seletor de semana; `›` desabilitado na semana atual; `‹` navega e a URL vira `?semana=YYYY-MM-DD`.
- Números-resumo batem com as linhas.
- Cada linha expande mostrando os resumos diários.
- Ícone da ficha aparece quando há Student correspondente e leva a `/students/[id]`. (Sem Postgres local, o lookup vira `[]` e o ícone some — comportamento esperado.)
- Semana sem atividade mostra o estado vazio.

- [ ] **Step 4: (Opcional) Rodar as verificações puras de novo**

Run: `npx tsx scripts/verify-semana.ts && npx tsx scripts/verify-disparos.ts`
Expected: `verify-semana OK` e `verify-disparos OK`.

---

## Self-Review (feito ao escrever o plano)

- **Cobertura do spec:** rota top-level `/disparos-ia` (Task 5/6) ✓; leitura de `aluno_resumo_diario` por intervalo (Task 3) ✓; 1 linha por (aluno, semana) agregada + expansão diária (Tasks 2/4) ✓; seletor de semana na URL, segunda→domingo, fuso SP, `›` travado na semana atual (Tasks 1/5) ✓; link pra ficha via lookup Prisma (Task 5) ✓; números-resumo (Tasks 2/5) ✓; sem mudança de schema ✓; estado vazio ✓. Refinamento em relação ao spec: a agregação saiu "na página" pra um módulo puro `src/lib/disparos.ts` (melhor testabilidade) — sem mudança de comportamento.
- **Placeholders:** nenhum TODO/TBD; todo passo com código completo.
- **Consistência de tipos:** `ResumoDiarioComAluno` (Task 3) usado por `agregarSemana` (Task 2) e `getResumosDaSemana` (Task 3); `LinhaSemana`/`Sentimento` (Task 2) usados por `DisparosRow` (Task 4) e a página (Task 5); nomes de funções de semana idênticos entre `semana.ts`, o script de verificação e a página. **Ordem de execução:** 1 → 3 → 2 → 4 → 5 → 6 → 7 (a Task 2 depende do tipo da Task 3; anotado na Task 2).
