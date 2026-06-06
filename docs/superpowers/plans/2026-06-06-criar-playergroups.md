# Criar PlayerGroups em Lote — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma página `/criar-playergroups` que recebe upload de CSV onde cada linha já é um playergroup pronto (col 0 = nome final, demais cols = sites) e cria todos na SharkScope.

**Architecture:** Função nova `processBatchPlayergroups` no service existente (mesmo padrão de `processSinglePlayergroup`). Rota POST nova. Página client com 3 fases (idle → processing → done) copiando estrutura de `/playergroup-unico`. Reusa endpoint genérico de download.

**Tech Stack:** Next.js 16 · React 19 · TailwindCSS 4 · lucide-react.

**Important — project quirks:**
- AGENTS.md: "This is NOT the Next.js you know" — Next 16.
- Sem framework de testes. Verificação via `npx tsc --noEmit` + scripts `tsx` + smoke test.
- Spec: [docs/superpowers/specs/2026-06-06-criar-playergroups-design.md](../specs/2026-06-06-criar-playergroups-design.md).
- Página de referência (mesma estrutura, formato diferente): [src/app/(dashboard)/playergroup-unico/page.tsx](../../../src/app/(dashboard)/playergroup-unico/page.tsx).

---

## File Structure

**Criar:**
- `src/app/api/criar-playergroups/upload/route.ts`
- `src/app/(dashboard)/criar-playergroups/page.tsx`
- `scripts/verify-batch-playergroups.ts`

**Modificar:**
- `src/services/playergroups-csv.ts` — adicionar `processBatchPlayergroups` + tipos + `MAX_ROWS_BATCH`
- `src/components/layout/sidebar.tsx` — adicionar item "Criar PGs (lote)"

---

## Task 1: `processBatchPlayergroups` no service

**Files:**
- Modify: `src/services/playergroups-csv.ts` (adicionar tipos + constante + função no final, sem mexer nos outros)

- [ ] **Step 1: Adicionar tipos depois dos tipos de `SingleResult`** (~ linha 74)

```ts
export interface BatchSuccessRow {
  playergroup: string;
  site: string;
  nick: string;
}

export interface BatchErrorRow extends BatchSuccessRow {
  erro: string;
}

export interface BatchResult {
  sucessos: BatchSuccessRow[];
  erros: BatchErrorRow[];
  total_playergroups: number;
  total_nicks_unicos: number;
  truncated: boolean;
}

const MAX_ROWS_BATCH = 5000;
```

- [ ] **Step 2: Adicionar função no final do arquivo**

```ts
/**
 * Processa CSV onde cada linha eh um playergroup pronto:
 *   PlayerGroup, GGPoker, PokerStars, 888poker, Winamax, ...
 * Col 0 = nome final do playergroup. Demais = sites.
 *
 * Dedup por (playergroup, site, nick). Sem persistencia no banco do Ranking.
 */
export async function processBatchPlayergroups(
  csvText: string
): Promise<BatchResult> {
  const parsed = parseCsv(csvText);
  if (parsed.headers.length < 2) {
    throw new Error(
      "CSV invalido: precisa de pelo menos 2 colunas (PlayerGroup + ao menos 1 site)."
    );
  }

  const siteHeaders = parsed.headers.slice(1);
  let rows = parsed.rows;
  let truncated = false;
  if (rows.length > MAX_ROWS_BATCH) {
    rows = rows.slice(0, MAX_ROWS_BATCH);
    truncated = true;
  }

  const seen = new Set<string>();
  const playergroups = new Set<string>();
  const sucessos: BatchSuccessRow[] = [];
  const erros: BatchErrorRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    if (i % 10 === 0) await sleep(10);
    const row = rows[i];
    const playergroup = (row[0] ?? "").trim();
    if (isBlank(playergroup)) continue;

    let anyCell = false;
    for (let c = 0; c < siteHeaders.length; c += 1) {
      const siteOriginal = siteHeaders[c];
      const nick = (row[c + 1] ?? "").trim();
      if (isBlank(nick)) continue;
      anyCell = true;

      const siteMapped = SITE_MAPPING[siteOriginal] ?? siteOriginal;
      const key = `${playergroup}|${siteMapped}|${nick}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const result = await addNickToPlayergroup(playergroup, siteMapped, nick);
      if (result.success) {
        sucessos.push({ playergroup, site: siteMapped, nick });
      } else {
        erros.push({
          playergroup,
          site: siteMapped,
          nick,
          erro: result.message,
        });
      }
    }
    if (anyCell) playergroups.add(playergroup);
  }

  return {
    sucessos,
    erros,
    total_playergroups: playergroups.size,
    total_nicks_unicos: seen.size,
    truncated,
  };
}
```

- [ ] **Step 3: Criar `scripts/verify-batch-playergroups.ts`**

```ts
import { processBatchPlayergroups } from "../src/services/playergroups-csv";

const calls: { url: string }[] = [];
(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
  input: RequestInfo | URL
) => {
  calls.push({ url: input.toString() });
  return new Response("ok", { status: 200 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "u";
process.env.SHARKSCOPE_PASSWORD = "p";

async function main() {
  const csv = [
    "PlayerGroup,GGPoker,PokerStars,888poker",
    "JS-COM,joao_gg,joaopstars,",
    "MS-COM,maria_gg,,maria888",
    "JS-COM,joao_gg,,", // duplicado (JS-COM+GGPoker+joao_gg) -> deve ser deduplicado
    ",empty_pg_nick,,", // linha com PlayerGroup vazio -> ignorada
  ].join("\n");

  const r = await processBatchPlayergroups(csv);
  console.log(JSON.stringify(r, null, 2));
  console.log("calls:", calls.length);

  const expectKeys = r.sucessos
    .map((s) => `${s.playergroup}|${s.site}|${s.nick}`)
    .sort();
  const expected = [
    "JS-COM|GGNetwork|joao_gg",
    "JS-COM|PokerStars|joaopstars",
    "MS-COM|GGNetwork|maria_gg",
    "MS-COM|888Poker|maria888",
  ].sort();

  const ok =
    r.total_playergroups === 2 &&
    r.total_nicks_unicos === 4 &&
    r.sucessos.length === 4 &&
    r.erros.length === 0 &&
    r.truncated === false &&
    calls.length === 4 &&
    JSON.stringify(expectKeys) === JSON.stringify(expected);

  if (!ok) {
    console.error("FAIL");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 4: Rodar verificação**

Run: `npx tsx scripts/verify-batch-playergroups.ts`
Expected: `PASS`

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 erros nos arquivos novos.

- [ ] **Step 6: Commit**

```bash
git add src/services/playergroups-csv.ts scripts/verify-batch-playergroups.ts
git commit -m "feat(criar-pgs): adiciona processBatchPlayergroups"
```

---

## Task 2: Rota POST `/api/criar-playergroups/upload`

**Files:**
- Create: `src/app/api/criar-playergroups/upload/route.ts`

- [ ] **Step 1: Criar arquivo**

```ts
import { NextRequest, NextResponse } from "next/server";
import {
  processBatchPlayergroups,
  generateCsv,
  type BatchErrorRow,
  type BatchSuccessRow,
} from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";
import { hasCredentials } from "@/services/sharkscope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
    result = await processBatchPlayergroups(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar CSV";
    return NextResponse.json({ success: false, error: msg }, { status: 400 });
  }

  const successCsv = generateCsv<BatchSuccessRow>(result.sucessos, [
    "playergroup",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<BatchErrorRow>(result.erros, [
    "playergroup",
    "site",
    "nick",
    "erro",
  ]);

  const token = await saveTokenFiles(successCsv, errorCsv, null);

  return NextResponse.json({
    success: true,
    total_playergroups: result.total_playergroups,
    total_nicks_unicos: result.total_nicks_unicos,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    truncated: result.truncated,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/app/api/criar-playergroups/upload/route.ts
git commit -m "feat(criar-pgs): rota POST upload"
```

---

## Task 3: Página `/criar-playergroups`

**Files:**
- Create: `src/app/(dashboard)/criar-playergroups/page.tsx`

- [ ] **Step 1: Criar arquivo** (mesma estrutura de `/playergroup-unico`, ajustado pro fluxo batch)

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
  FilePlus2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface UploadResponse {
  success: boolean;
  error?: string;
  total_playergroups?: number;
  total_nicks_unicos?: number;
  total_success?: number;
  total_errors?: number;
  truncated?: boolean;
  download_success_url?: string;
  download_error_url?: string;
}

type Phase = "idle" | "file-selected" | "processing" | "done";

export default function CriarPlayergroupsPage() {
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
      const res = await fetch("/api/criar-playergroups/upload", {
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
      setErrorMsg(err instanceof Error ? err.message : "Erro de conexao");
      setPhase("file-selected");
    }
  };

  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Criar PlayerGroups em lote
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Suba um CSV onde cada linha eh um playergroup pronto. O sistema cria
          cada playergroup na SharkScope com os nicks dos sites preenchidos.
          Esta pagina nao insere nada no banco do Ranking.
        </p>
      </div>

      {errorMsg && (
        <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-destructive-500">{errorMsg}</div>
          </div>
        </Card>
      )}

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
              <FilePlus2 className="h-5 w-5 text-primary-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-neutral-300">
                Cada linha do CSV vira <strong>1 playergroup</strong>. A coluna{" "}
                <code>PlayerGroup</code> deve conter o nome final (com sufixo).
                Linhas com PlayerGroup em branco sao ignoradas.
              </div>
            </div>
          </Card>

          <div className="mt-5 border-t border-neutral-800/60 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 mb-2">
              Formato esperado
            </p>
            <pre className="text-[11px] text-neutral-400 bg-neutral-900/60 border border-neutral-800/60 rounded-lg p-3 overflow-x-auto">
{`PlayerGroup,GGPoker,PokerStars,888poker,Winamax
JS-COM,joao_gg,joaopstars,,
MS-COM,maria_gg,,maria888,maria_winax`}
            </pre>
            <p className="text-[11px] text-neutral-500 mt-2">
              Cabecalho obrigatorio. Primeira coluna = nome final do playergroup,
              demais = sites. Aceita separador <code>,</code> ou <code>;</code>.
              Maximo de 5000 linhas por upload.
            </p>
          </div>
        </Card>
      )}

      {phase === "processing" && (
        <Card className="p-10">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm text-neutral-300">
              Criando playergroups na SharkScope...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos para arquivos grandes.
            </p>
          </div>
        </Card>
      )}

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
                    PlayerGroups
                  </p>
                  <p className="text-2xl font-bold text-primary-500 mt-1">
                    {result.total_playergroups ?? 0}
                  </p>
                </div>
                <FilePlus2 className="h-5 w-5 text-primary-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Nicks unicos
                  </p>
                  <p className="text-2xl font-bold text-neutral-100 mt-1">
                    {result.total_nicks_unicos ?? 0}
                  </p>
                </div>
                <Users2 className="h-5 w-5 text-neutral-400" />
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
          </div>

          <Card className="p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400 mb-3">
              Baixar relatorios
            </h3>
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

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add "src/app/(dashboard)/criar-playergroups/page.tsx"
git commit -m "feat(criar-pgs): pagina client com upload + KPIs"
```

---

## Task 4: Sidebar — item "Criar PGs (lote)"

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Adicionar import `FilePlus2`** no bloco do `lucide-react`.

- [ ] **Step 2: Adicionar entrada no `mainNav`** logo depois de "Consolidar PGs":

```tsx
  { href: "/criar-playergroups", label: "Criar PGs (lote)", icon: FilePlus2 },
```

- [ ] **Step 3: Typecheck + lint**

```bash
npx tsc --noEmit && npm run lint
```

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(criar-pgs): adiciona item no sidebar"
```

---

## Task 5: Smoke test

- [ ] **Step 1: `npm run dev`**

- [ ] **Step 2: Acessar `/criar-playergroups`**, validar header + drag-drop + callout.

- [ ] **Step 3: Subir CSV pequeno (`PlayerGroup,GGPoker\nTESTE-COM,nick_teste`) e validar fluxo idle → processing → done.**

- [ ] **Step 4: Validar caso de erro** (arquivo `.txt` → mensagem em vermelho).

- [ ] **Step 5: Validar CSV inválido** (1 coluna só → 400 com mensagem).

- [ ] **Step 6: Confirmar que `/atualiza-playergroups`, `/playergroup-unico`, `/consolidar-playergroups` continuam funcionando.**
