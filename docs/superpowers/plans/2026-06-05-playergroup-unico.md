# Playergroup Único (`RegLife-COM`) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma página `/playergroup-unico` que recebe upload de CSV (mesmo formato da página `/atualiza-playergroups`) e adiciona **todos os nicks** num único playergroup hardcoded `RegLife-COM` na SharkScope, sem persistir nada no banco do Ranking.

**Architecture:** Reusa toda a infra de CSV (`parseCsv`/`generateCsv`/`SITE_MAPPING`), o cliente SharkScope (`addNickToPlayergroup`), e o `temp-store` (gera `sucessos.csv`/`erros.csv` baixáveis via endpoint existente). Adiciona uma função `processSinglePlayergroup` (que ignora `Jogador`/`Prefixo` e deduplica `site+nick`), uma rota POST nova e uma página com 3 fases (`idle` → `processing` → `done`). Sem `confirm-insert`, sem schema novo, sem migração.

**Tech Stack:** Next.js 16 (App Router) · React 19 · TailwindCSS 4 · lucide-react.

**Important — project quirks** (ler antes de codar):
- AGENTS.md avisa: "This is NOT the Next.js you know" — Next 16 tem APIs/convenções diferentes. Em dúvida, conferir `node_modules/next/dist/docs/`.
- Não há framework de testes instalado (`jest`/`vitest` ausentes). Verificação é via `npx tsc --noEmit`, `npm run lint`, scripts `npx tsx` ad-hoc e smoke test no navegador.
- Spec de referência: [docs/superpowers/specs/2026-06-05-playergroup-unico-design.md](../specs/2026-06-05-playergroup-unico-design.md).
- Página existente para comparação: [src/app/(dashboard)/atualiza-playergroups/page.tsx](../../../src/app/(dashboard)/atualiza-playergroups/page.tsx).

---

## File Structure

**Criar:**
- `src/app/api/playergroup-unico/upload/route.ts` — endpoint POST que recebe o CSV e chama o serviço
- `src/app/(dashboard)/playergroup-unico/page.tsx` — client component com 3 fases (idle/processing/done)
- `scripts/verify-single-playergroup.ts` — script ad-hoc pra validar `processSinglePlayergroup` sem chamar SharkScope (mock do fetch)

**Modificar:**
- `src/services/playergroups-csv.ts` — adicionar `processSinglePlayergroup` + tipos novos + constante `MAX_ROWS_SINGLE`
- `src/components/layout/sidebar.tsx` — adicionar item "PlayerGroup Único" no `mainNav`

**Reusa sem mexer:**
- `src/services/sharkscope.ts` (`addNickToPlayergroup`)
- `src/lib/temp-store.ts` (`saveTokenFiles`)
- `src/app/api/atualiza-playergroups/download/[type]/route.ts` (endpoint de download genérico, aceita qualquer token gerado por `saveTokenFiles`)

---

## Task 1: Adicionar `processSinglePlayergroup` em `playergroups-csv.ts`

**Files:**
- Modify: `src/services/playergroups-csv.ts` (adicionar tipos, constante e função no final do arquivo, **sem mexer** em `processPlayergroups` nem em `extractCandidatePlayergroups`)

- [ ] **Step 1: Adicionar tipos novos depois da interface `ProcessOptions`** (linha ~54)

Abrir [src/services/playergroups-csv.ts](../../../src/services/playergroups-csv.ts) e, logo após o bloco `export interface ProcessOptions { ... }`, inserir:

```ts
export interface SingleSuccessRow {
  grupo: string;
  site: string;
  nick: string;
}

export interface SingleErrorRow extends SingleSuccessRow {
  erro: string;
}

export interface SingleResult {
  sucessos: SingleSuccessRow[];
  erros: SingleErrorRow[];
  nicks_unicos: number;
  truncated: boolean;
}

const MAX_ROWS_SINGLE = 5000;
```

- [ ] **Step 2: Adicionar a função `processSinglePlayergroup` no final do arquivo**

Adicionar depois da função `generateCsv` (última do arquivo):

```ts
/**
 * Adiciona em UM ÚNICO playergroup todos os nicks de todas as linhas do CSV.
 * Ignora as colunas 0 (Jogador) e 1 (Prefixo). Dedup interno: o mesmo par
 * `site|nick` aparecendo várias vezes só gera uma chamada à SharkScope.
 *
 * Não consulta nem persiste no banco do Ranking — toca apenas a SharkScope.
 */
export async function processSinglePlayergroup(
  csvText: string,
  playergroupName: string
): Promise<SingleResult> {
  const parsed = parseCsv(csvText);

  if (parsed.headers.length < 3) {
    throw new Error(
      "CSV invalido: precisa de pelo menos 3 colunas (Jogador, Prefixo, e ao menos 1 site)."
    );
  }

  const siteHeaders = parsed.headers.slice(2);
  let rows = parsed.rows;
  let truncated = false;
  if (rows.length > MAX_ROWS_SINGLE) {
    rows = rows.slice(0, MAX_ROWS_SINGLE);
    truncated = true;
  }

  const seen = new Set<string>();
  const sucessos: SingleSuccessRow[] = [];
  const erros: SingleErrorRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    if (i % 10 === 0) await sleep(10);

    const row = rows[i];
    for (let c = 0; c < siteHeaders.length; c += 1) {
      const siteOriginal = siteHeaders[c];
      const nick = (row[c + 2] ?? "").trim();
      if (isBlank(nick)) continue;

      const siteMapped = SITE_MAPPING[siteOriginal] ?? siteOriginal;
      const key = `${siteMapped}|${nick}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const result = await addNickToPlayergroup(playergroupName, siteMapped, nick);

      if (result.success) {
        sucessos.push({ grupo: playergroupName, site: siteMapped, nick });
      } else {
        erros.push({
          grupo: playergroupName,
          site: siteMapped,
          nick,
          erro: result.message,
        });
      }
    }
  }

  return {
    sucessos,
    erros,
    nicks_unicos: seen.size,
    truncated,
  };
}
```

- [ ] **Step 3: Verificar typecheck**

Run: `npx tsc --noEmit`
Expected: 0 erros (referenciamos `parseCsv`, `isBlank`, `sleep`, `SITE_MAPPING`, `addNickToPlayergroup` — todos já estão no arquivo).

- [ ] **Step 4: Criar `scripts/verify-single-playergroup.ts`**

Criar `scripts/verify-single-playergroup.ts` com:

```ts
/**
 * Verificação manual de `processSinglePlayergroup`.
 * Faz mock do fetch (não chama SharkScope de verdade) e valida:
 *  - dedup de site+nick
 *  - colunas 0/1 ignoradas
 *  - células em branco puladas
 *  - SITE_MAPPING aplicado
 *
 * Rodar com: npx tsx scripts/verify-single-playergroup.ts
 */
import { processSinglePlayergroup } from "../src/services/playergroups-csv";

// Mock fetch global pra simular sucesso da SharkScope
const calls: { url: string }[] = [];
(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: RequestInfo | URL) => {
  calls.push({ url: input.toString() });
  return new Response("ok", { status: 200 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "test";
process.env.SHARKSCOPE_PASSWORD = "test";

async function main() {
  const csv = [
    "Jogador,Prefixo,GGPoker,PokerStars,888poker",
    "Joao Silva,JS,joao_gg,joaopstars,",
    "Maria Souza,MS,maria_gg,,maria888",
    "Repetido,XX,joao_gg,,", // joao_gg duplicado -> deve ser deduplicado
    ",,,,",                  // linha vazia -> ignorada
  ].join("\n");

  const result = await processSinglePlayergroup(csv, "RegLife-COM");

  console.log("nicks_unicos:", result.nicks_unicos);
  console.log("sucessos:", result.sucessos);
  console.log("erros:", result.erros);
  console.log("truncated:", result.truncated);
  console.log("calls:", calls.length);

  const expectSites = result.sucessos.map((s) => `${s.site}|${s.nick}`).sort();
  const expected = [
    "GGNetwork|joao_gg",
    "PokerStars|joaopstars",
    "GGNetwork|maria_gg",
    "888Poker|maria888",
  ].sort();

  const ok =
    result.nicks_unicos === 4 &&
    result.sucessos.length === 4 &&
    result.erros.length === 0 &&
    result.truncated === false &&
    calls.length === 4 &&
    JSON.stringify(expectSites) === JSON.stringify(expected) &&
    result.sucessos.every((s) => s.grupo === "RegLife-COM");

  if (!ok) {
    console.error("FAIL");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 5: Rodar o script**

Run: `npx tsx scripts/verify-single-playergroup.ts`
Expected: imprime `nicks_unicos: 4`, `sucessos.length === 4`, `calls.length === 4`, termina com `PASS`.

- [ ] **Step 6: Commit**

```bash
git add src/services/playergroups-csv.ts scripts/verify-single-playergroup.ts
git commit -m "feat(playergroup-unico): adiciona processSinglePlayergroup no servico de CSV"
```

---

## Task 2: Criar API route `POST /api/playergroup-unico/upload`

**Files:**
- Create: `src/app/api/playergroup-unico/upload/route.ts`

- [ ] **Step 1: Criar o arquivo**

Criar `src/app/api/playergroup-unico/upload/route.ts` com:

```ts
import { NextRequest, NextResponse } from "next/server";
import {
  processSinglePlayergroup,
  generateCsv,
  type SingleErrorRow,
  type SingleSuccessRow,
} from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";
import { hasCredentials } from "@/services/sharkscope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PLAYERGROUP_NAME = "RegLife-COM";

export async function POST(req: NextRequest) {
  if (!hasCredentials()) {
    return NextResponse.json(
      { success: false, error: "Credenciais do SharkScope nao configuradas no .env" },
      { status: 500 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: "Falha ao ler o formulario" },
      { status: 400 }
    );
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json(
      { success: false, error: "Nenhum arquivo enviado" },
      { status: 400 }
    );
  }

  const filename = (file as File).name || "";
  if (!filename.toLowerCase().endsWith(".csv")) {
    return NextResponse.json(
      { success: false, error: "Tipo de arquivo invalido. Use apenas .csv" },
      { status: 400 }
    );
  }

  const text = await (file as File).text();

  let result;
  try {
    result = await processSinglePlayergroup(text, PLAYERGROUP_NAME);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar CSV";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }

  const successCsv = generateCsv<SingleSuccessRow>(result.sucessos, [
    "grupo",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<SingleErrorRow>(result.erros, [
    "grupo",
    "site",
    "nick",
    "erro",
  ]);

  // Terceiro arg de saveTokenFiles eh "playergroups" (usado pelo confirm-insert
  // do fluxo atual). Aqui nao temos confirm-insert, entao gravamos null.
  const token = await saveTokenFiles(successCsv, errorCsv, null);

  return NextResponse.json({
    success: true,
    playergroup: PLAYERGROUP_NAME,
    total_nicks: result.nicks_unicos,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    truncated: result.truncated,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
```

- [ ] **Step 2: Verificar typecheck**

Run: `npx tsc --noEmit`
Expected: 0 erros. Os imports `processSinglePlayergroup`, `SingleSuccessRow`, `SingleErrorRow` vêm do Task 1.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/playergroup-unico/upload/route.ts
git commit -m "feat(playergroup-unico): adiciona rota POST de upload"
```

---

## Task 3: Criar página `/playergroup-unico`

**Files:**
- Create: `src/app/(dashboard)/playergroup-unico/page.tsx`

- [ ] **Step 1: Criar o arquivo**

Criar `src/app/(dashboard)/playergroup-unico/page.tsx` com:

```tsx
"use client";

import { useCallback, useRef, useState } from "react";
import {
  Upload,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  XCircle,
  Users2,
  Download,
  AlertTriangle,
  Layers,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const PLAYERGROUP_NAME = "RegLife-COM";

interface UploadResponse {
  success: boolean;
  error?: string;
  playergroup?: string;
  total_nicks?: number;
  total_success?: number;
  total_errors?: number;
  truncated?: boolean;
  download_success_url?: string;
  download_error_url?: string;
}

type Phase = "idle" | "file-selected" | "processing" | "done";

export default function PlayergroupUnicoPage() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPhase("idle");
    setFile(null);
    setResult(null);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSelectFile = (f: File | null) => {
    setErrorMsg(null);
    if (!f) {
      setFile(null);
      setPhase("idle");
      return;
    }
    if (!f.name.toLowerCase().endsWith(".csv")) {
      setErrorMsg("Arquivo invalido. Selecione um .csv");
      setFile(null);
      setPhase("idle");
      return;
    }
    setFile(f);
    setPhase("file-selected");
  };

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0] ?? null;
    onSelectFile(f);
  }, []);

  const process = async () => {
    if (!file) return;
    setPhase("processing");
    setErrorMsg(null);

    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch("/api/playergroup-unico/upload", {
        method: "POST",
        body: form,
      });
      const data: UploadResponse = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || "Erro ao processar arquivo");
        setPhase("file-selected");
        return;
      }
      setResult(data);
      setPhase("done");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro de conexao";
      setErrorMsg(msg);
      setPhase("file-selected");
    }
  };

  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Criar PlayerGroup Unico
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Suba um CSV com jogadores e nicks. Todos os nicks serao adicionados ao
          playergroup <code className="text-neutral-300">{PLAYERGROUP_NAME}</code>
          {" "}na SharkScope. Esta pagina nao insere nada no banco do Ranking.
        </p>
      </div>

      {/* Alerts */}
      {errorMsg && (
        <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-destructive-500">{errorMsg}</div>
          </div>
        </Card>
      )}

      {/* Upload */}
      {(phase === "idle" || phase === "file-selected") && (
        <Card className="p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={`relative rounded-xl border-2 border-dashed transition-all px-6 py-10 text-center ${
              isDragging
                ? "border-primary-500 bg-primary-500/5"
                : "border-neutral-700/60 hover:border-neutral-600"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex flex-col items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-primary-500/10 flex items-center justify-center">
                <Upload className="h-6 w-6 text-primary-500" />
              </div>
              {file ? (
                <div className="flex items-center gap-2 text-sm text-neutral-200">
                  <FileSpreadsheet className="h-4 w-4 text-primary-500" />
                  {file.name}
                  <span className="text-xs text-neutral-500">
                    ({Math.ceil(file.size / 1024)} KB)
                  </span>
                </div>
              ) : (
                <p className="text-sm text-neutral-400">
                  Arraste um CSV ou clique para selecionar
                </p>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                {file ? "Trocar arquivo" : "Selecionar arquivo"}
              </Button>
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <Button onClick={process} disabled={!file} className="h-9 px-5">
              Processar arquivo
            </Button>
          </div>

          <Card className="p-4 mt-5 border-primary-500/40 bg-primary-500/5">
            <div className="flex items-start gap-3">
              <Layers className="h-5 w-5 text-primary-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-neutral-300">
                Todos os nicks do arquivo serao adicionados ao playergroup{" "}
                <code className="text-primary-500 font-semibold">
                  {PLAYERGROUP_NAME}
                </code>
                . As colunas <code>Jogador</code> e <code>Prefixo</code> sao
                ignoradas. Re-uploads sao seguros: nicks ja presentes nao geram
                erro.
              </div>
            </div>
          </Card>

          <div className="mt-5 border-t border-neutral-800/60 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 mb-2">
              Formato esperado
            </p>
            <pre className="text-[11px] text-neutral-400 bg-neutral-900/60 border border-neutral-800/60 rounded-lg p-3 overflow-x-auto">
{`Jogador,Prefixo,GGPoker,PokerStars,888poker,Winamax
Joao Silva,JS,joao_gg,joaopstars,,
Maria Souza,MS,maria_gg,,maria888,maria_winax`}
            </pre>
            <p className="text-[11px] text-neutral-500 mt-2">
              Cabecalho obrigatorio. Primeira coluna = nome do jogador (ignorada),
              segunda = prefixo (ignorada), demais = sites. Aceita separador{" "}
              <code>,</code> ou <code>;</code>. Maximo de 5000 linhas por upload.
            </p>
          </div>
        </Card>
      )}

      {/* Processing */}
      {phase === "processing" && (
        <Card className="p-10">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm text-neutral-300">
              Adicionando nicks ao playergroup{" "}
              <code className="text-primary-500">{PLAYERGROUP_NAME}</code>...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos para arquivos grandes.
            </p>
          </div>
        </Card>
      )}

      {/* Done */}
      {phase === "done" && result && (
        <>
          {result.truncated && (
            <Card className="p-3 border-warning-500/40 bg-warning-500/10">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-warning-500">
                  Arquivo grande: foram processadas apenas as primeiras 5000 linhas.
                </div>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Nicks unicos
                  </p>
                  <p className="text-2xl font-bold text-primary-500 mt-1">
                    {result.total_nicks ?? 0}
                  </p>
                </div>
                <Users2 className="h-5 w-5 text-primary-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Sucessos
                  </p>
                  <p className="text-2xl font-bold text-success-500 mt-1">
                    {result.total_success ?? 0}
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-success-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Erros
                  </p>
                  <p className="text-2xl font-bold text-destructive-500 mt-1">
                    {result.total_errors ?? 0}
                  </p>
                </div>
                <XCircle className="h-5 w-5 text-destructive-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    PlayerGroup
                  </p>
                  <p className="text-sm font-bold text-neutral-100 mt-1 truncate">
                    {result.playergroup ?? PLAYERGROUP_NAME}
                  </p>
                </div>
                <Layers className="h-5 w-5 text-neutral-400" />
              </div>
            </Card>
          </div>

          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">
                Baixar relatorios
              </h3>
            </div>
            <div className="flex gap-2 flex-wrap">
              <a
                href={result.download_success_url}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-success-500/40 bg-success-500/10 text-success-500 text-sm font-medium hover:bg-success-500/20"
              >
                <Download className="h-4 w-4" />
                Sucessos.csv
              </a>
              <a
                href={result.download_error_url}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-destructive-500/40 bg-destructive-500/10 text-destructive-500 text-sm font-medium hover:bg-destructive-500/20"
              >
                <Download className="h-4 w-4" />
                Erros.csv
              </a>
            </div>
          </Card>

          <div>
            <Button variant="secondary" onClick={reset}>
              Processar outro arquivo
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verificar que os componentes UI usados existem**

Run: `npx tsc --noEmit`
Expected: 0 erros. A página usa `@/components/ui/card` e `@/components/ui/button` (mesmos da página `/atualiza-playergroups`).

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/playergroup-unico/page.tsx"
git commit -m "feat(playergroup-unico): pagina client com upload + KPIs"
```

---

## Task 4: Adicionar item no sidebar

**Files:**
- Modify: `src/components/layout/sidebar.tsx` (array `mainNav`, ~linha 23)

- [ ] **Step 1: Importar ícone `Layers`**

No bloco de imports de `lucide-react` (linhas 6–21), **adicionar** `Layers` à lista. Substituir:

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

Por:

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
  Layers,
} from "lucide-react";
```

- [ ] **Step 2: Adicionar a entrada no `mainNav`**

Substituir a linha existente:

```tsx
  { href: "/atualiza-playergroups", label: "PlayerGroups", icon: Users2 },
```

Por:

```tsx
  { href: "/atualiza-playergroups", label: "PlayerGroups", icon: Users2 },
  { href: "/playergroup-unico", label: "PlayerGroup Unico", icon: Layers },
```

- [ ] **Step 3: Verificar typecheck e lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: 0 erros, 0 warnings.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(playergroup-unico): adiciona item no sidebar"
```

---

## Task 5: Smoke test no navegador

**Files:** nenhum (verificação manual).

- [ ] **Step 1: Subir o dev server**

Run: `npm run dev`
Expected: Next.js sobe em `http://localhost:3000` sem erros de compilação.

- [ ] **Step 2: Verificar item no sidebar e navegação**

Abrir `http://localhost:3000` no navegador. Esperado:
- Sidebar mostra item "PlayerGroup Unico" abaixo de "PlayerGroups".
- Clicar nele leva pra `/playergroup-unico`.
- Header da página mostra "Criar PlayerGroup Unico" e cita `RegLife-COM`.

- [ ] **Step 3: Validar fluxo idle → processing → done com CSV pequeno**

Preparar um CSV de teste local `test-pg.csv`:

```csv
Jogador,Prefixo,GGPoker,PokerStars
Teste 1,T1,nick_test_a,nick_test_b
Teste 2,T2,nick_test_c,
```

- Selecionar via drag-drop ou botão; clicar **Processar arquivo**.
- Estado `processing` aparece com spinner.
- Após resposta, estado `done` mostra 4 cards:
  - `Nicks unicos: 3`
  - `Sucessos`: número (depende se a SharkScope aceitou os nicks fake — pode dar 0 e 3 erros, e tudo bem)
  - `PlayerGroup: RegLife-COM`
- Botões de download abrem `sucessos.csv` e `erros.csv` válidos.

- [ ] **Step 4: Validar caso de erro (arquivo não-CSV)**

Tentar selecionar um arquivo `.txt` qualquer. Esperado:
- Mensagem em vermelho "Arquivo invalido. Selecione um .csv" e o estado volta pra `idle`.

- [ ] **Step 5: Validar caso de CSV inválido (1 coluna)**

CSV com apenas `Jogador\nfoo`. Esperado:
- Server retorna erro 400 com mensagem "CSV invalido: precisa de pelo menos 3 colunas...".
- Página exibe a mensagem em vermelho e volta pra `file-selected`.

- [ ] **Step 6: Confirmar que a página atual `/atualiza-playergroups` continua funcionando**

Acessar `/atualiza-playergroups` e confirmar que o fluxo existente (upload + confirm-insert) **não foi quebrado** (mesmo CSV usado antes deve produzir o mesmo resultado).

- [ ] **Step 7: Commit final (se houver ajustes do smoke test)**

Se algum ajuste de UI foi feito durante o smoke test:

```bash
git add -A
git commit -m "fix(playergroup-unico): ajustes do smoke test"
```

Caso contrário, nenhum commit adicional.

---

## Notas finais

- **Sem persistência no banco do Ranking.** Confirmado na spec. Se no futuro decidir persistir, criar uma nova story, **não** mexer nesse fluxo.
- **Dedup é global por arquivo** (`Set<"site|nick">`). Se você subir o mesmo CSV de novo, vai re-deduplicar dentro do arquivo, mas pode acabar chamando a SharkScope de novo pros mesmos nicks. Como a SharkScope é idempotente (HTTP 200 mesmo se já existe), tá ok.
- **Limite de 5000 linhas** é per-upload. Para CSV maior, dividir manualmente.
- **Re-uploads são seguros** desde que a SharkScope retorne 200 para nicks já adicionados. Se em algum momento começar a retornar 4xx pra "duplicate member", o relatório de erros vai mostrar — mas o fluxo continua.
