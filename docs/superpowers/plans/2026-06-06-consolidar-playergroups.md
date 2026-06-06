# Consolidar PlayerGroups — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar uma página `/consolidar-playergroups` onde o usuário seleciona N playergroups do banco do Ranking (até 1000), e o sistema busca os membros de cada um na SharkScope via XML e adiciona todos no `RegLife-COM` (dedup global por `site|nick`).

**Architecture:** Novo módulo `sharkscope-playergroups.ts` faz GET XML por nome e parseia via regex. Novo módulo `consolidate-playergroups.ts` orquestra GET → dedup → PUT. Rota POST recebe lista de nomes, chama o orquestrador, gera CSVs de sucesso/erro e devolve URLs de download via endpoint genérico já existente. Página é server component que carrega a lista do DB e passa pra um `ConsolidatePicker` client.

**Tech Stack:** Next.js 16 (App Router) · React 19 · TailwindCSS 4 · pg (PostgreSQL) · lucide-react.

**Important — project quirks:**
- AGENTS.md: "This is NOT the Next.js you know" — Next 16, conferir docs internos se algo parecer estranho.
- Sem framework de testes. Verificação via `npx tsc --noEmit`, `npm run lint`, scripts `npx tsx` ad-hoc, smoke test no browser.
- Endpoint SharkScope confirmado experimentalmente em 2026-06-06: `GET https://www.sharkscope.com/api/iduy/playergroups/{nome}?Username=...&Password=...` retorna XML com `<Player name="..." network="..."/>`.
- Spec de referência: [docs/superpowers/specs/2026-06-06-consolidar-playergroups-design.md](../specs/2026-06-06-consolidar-playergroups-design.md).

---

## File Structure

**Criar:**
- `src/services/sharkscope-playergroups.ts` — fetch + parse XML
- `src/services/consolidate-playergroups.ts` — orquestração GET → dedup → PUT
- `src/app/api/consolidar-playergroups/run/route.ts` — endpoint POST
- `src/app/(dashboard)/consolidar-playergroups/page.tsx` — server component
- `src/app/(dashboard)/consolidar-playergroups/ConsolidatePicker.tsx` — client component
- `scripts/verify-fetch-members.ts` — verificação ad-hoc do parser XML (sem rede)
- `scripts/verify-consolidate.ts` — verificação ad-hoc da orquestração (fetch mocado)

**Modificar:**
- `src/lib/ranking-db.ts` — adicionar `listPlayergroupsForConsolidation`
- `src/components/layout/sidebar.tsx` — adicionar item "Consolidar PlayerGroups" + import do `GitMerge`

---

## Task 1: Criar `sharkscope-playergroups.ts` (fetch + parse XML)

**Files:**
- Create: `src/services/sharkscope-playergroups.ts`
- Create: `scripts/verify-fetch-members.ts`

- [ ] **Step 1: Criar `src/services/sharkscope-playergroups.ts`**

```ts
const BASE_URL = "https://www.sharkscope.com/api/iduy/playergroups";
const REQUEST_TIMEOUT_MS = 10_000;

export interface PlayergroupMember {
  site: string;
  nick: string;
}

export interface FetchMembersOk {
  ok: true;
  members: PlayergroupMember[];
}
export interface FetchMembersFail {
  ok: false;
  status: number;
  error: string;
}
export type FetchMembersResult = FetchMembersOk | FetchMembersFail;

function getCredentials() {
  return {
    username: process.env.SHARKSCOPE_USERNAME || "",
    password: process.env.SHARKSCOPE_PASSWORD || "",
  };
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/**
 * Extrai todos os <Player name="..." network="..."/> do XML.
 * Aceita atributos em qualquer ordem. Retorna array (pode ser vazio).
 */
export function parseMembersXml(xml: string): PlayergroupMember[] {
  const result: PlayergroupMember[] = [];
  // Casa qualquer tag <Player ...> (auto-fechada ou com filhos), captura o "header"
  const playerRe = /<Player\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = playerRe.exec(xml)) !== null) {
    const attrs = m[1];
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const networkMatch = attrs.match(/\bnetwork="([^"]*)"/);
    if (!nameMatch || !networkMatch) continue;
    const nick = decodeXmlEntities(nameMatch[1]).trim();
    const site = decodeXmlEntities(networkMatch[1]).trim();
    if (!nick || !site) continue;
    result.push({ site, nick });
  }
  return result;
}

export async function fetchPlayergroupMembers(
  name: string
): Promise<FetchMembersResult> {
  const { username, password } = getCredentials();
  if (!username || !password) {
    return { ok: false, status: 0, error: "Credenciais SharkScope ausentes" };
  }

  const url = new URL(`${BASE_URL}/${encodeURIComponent(name)}`);
  url.searchParams.set("Username", username);
  url.searchParams.set("Password", password);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        error: `HTTP ${res.status}: ${body.slice(0, 100)}`,
      };
    }
    const xml = await res.text();
    return { ok: true, members: parseMembersXml(xml) };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, status: 0, error: "Timeout" };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}
```

- [ ] **Step 2: Criar `scripts/verify-fetch-members.ts`** — valida o parser sem rede.

```ts
import { parseMembersXml } from "../src/services/sharkscope-playergroups";

const sample = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Response success="true">
  <PlayerGroupResponse>
    <PlayerGroup name="test-COM" memberCount="3">
      <Players>
        <Player country="BR" name="Denk401" network="GGNetwork"><Filter/></Player>
        <Player network="iPoker" name="Denk401" lastActivity="123"/>
        <Player name="Foguetentr" network="Chico"/>
      </Players>
    </PlayerGroup>
  </PlayerGroupResponse>
</Response>`;

const result = parseMembersXml(sample);
console.log("members:", result);

const ok =
  result.length === 3 &&
  result[0].nick === "Denk401" && result[0].site === "GGNetwork" &&
  result[1].nick === "Denk401" && result[1].site === "iPoker" &&
  result[2].nick === "Foguetentr" && result[2].site === "Chico";

if (!ok) {
  console.error("FAIL");
  process.exit(1);
}
console.log("PASS");
```

- [ ] **Step 3: Rodar verificação**

Run: `npx tsx scripts/verify-fetch-members.ts`
Expected: `PASS`

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: 0 erros nos arquivos novos.

- [ ] **Step 5: Commit**

```bash
git add src/services/sharkscope-playergroups.ts scripts/verify-fetch-members.ts
git commit -m "feat(consolidar): adiciona fetchPlayergroupMembers + parser XML"
```

---

## Task 2: Criar `consolidate-playergroups.ts` (orquestração)

**Files:**
- Create: `src/services/consolidate-playergroups.ts`
- Create: `scripts/verify-consolidate.ts`

- [ ] **Step 1: Criar `src/services/consolidate-playergroups.ts`**

```ts
import { addNickToPlayergroup } from "./sharkscope";
import { fetchPlayergroupMembers } from "./sharkscope-playergroups";

export interface ConsolidateSuccessRow {
  playergroup_origem: string;
  site: string;
  nick: string;
}

export interface ConsolidateErrorRow extends ConsolidateSuccessRow {
  erro: string;
}

export interface ConsolidateSourceError {
  playergroup_origem: string;
  erro: string;
  status: number;
}

export interface ConsolidateResult {
  sucessos: ConsolidateSuccessRow[];
  erros: ConsolidateErrorRow[];
  source_errors: ConsolidateSourceError[];
  total_playergroups: number;
  total_playergroups_ok: number;
  total_nicks_unicos: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function consolidatePlayergroups(
  sourceNames: string[],
  target: string
): Promise<ConsolidateResult> {
  const sucessos: ConsolidateSuccessRow[] = [];
  const erros: ConsolidateErrorRow[] = [];
  const source_errors: ConsolidateSourceError[] = [];
  const seen = new Set<string>();
  let total_playergroups_ok = 0;

  // Coleta dedupada: chave "site|nick" -> { site, nick, playergroup_origem }
  const toAdd = new Map<
    string,
    { site: string; nick: string; playergroup_origem: string }
  >();

  for (let i = 0; i < sourceNames.length; i += 1) {
    if (i % 5 === 0) await sleep(10);
    const name = sourceNames[i];
    const fetchRes = await fetchPlayergroupMembers(name);
    if (!fetchRes.ok) {
      source_errors.push({
        playergroup_origem: name,
        erro: fetchRes.error,
        status: fetchRes.status,
      });
      continue;
    }
    total_playergroups_ok += 1;
    for (const m of fetchRes.members) {
      const key = `${m.site}|${m.nick}`;
      if (seen.has(key)) continue;
      seen.add(key);
      toAdd.set(key, { site: m.site, nick: m.nick, playergroup_origem: name });
    }
  }

  let idx = 0;
  for (const entry of toAdd.values()) {
    if (idx % 10 === 0) await sleep(10);
    idx += 1;
    const result = await addNickToPlayergroup(target, entry.site, entry.nick);
    if (result.success) {
      sucessos.push({
        playergroup_origem: entry.playergroup_origem,
        site: entry.site,
        nick: entry.nick,
      });
    } else {
      erros.push({
        playergroup_origem: entry.playergroup_origem,
        site: entry.site,
        nick: entry.nick,
        erro: result.message,
      });
    }
  }

  return {
    sucessos,
    erros,
    source_errors,
    total_playergroups: sourceNames.length,
    total_playergroups_ok,
    total_nicks_unicos: seen.size,
  };
}
```

- [ ] **Step 2: Criar `scripts/verify-consolidate.ts`**

```ts
import { consolidatePlayergroups } from "../src/services/consolidate-playergroups";

// Mock fetch: respostas baseadas na URL.
const calls: string[] = [];
const FAKE_XML = (members: { name: string; network: string }[]) =>
  `<Response><PlayerGroupResponse><PlayerGroup><Players>${members
    .map((p) => `<Player name="${p.name}" network="${p.network}"/>`)
    .join("")}</Players></PlayerGroup></PlayerGroupResponse></Response>`;

(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
  input: RequestInfo | URL
) => {
  const url = input.toString();
  calls.push(url);
  // GET XML de playergroups/<nome>
  if (url.includes("/playergroups/PG-A?")) {
    return new Response(
      FAKE_XML([
        { name: "alice", network: "GGNetwork" },
        { name: "bob", network: "PokerStars" },
      ]),
      { status: 200 }
    );
  }
  if (url.includes("/playergroups/PG-B?")) {
    return new Response(
      FAKE_XML([
        { name: "alice", network: "GGNetwork" }, // duplicado -> dedup
        { name: "carol", network: "iPoker" },
      ]),
      { status: 200 }
    );
  }
  if (url.includes("/playergroups/PG-FAIL?")) {
    return new Response("not found", { status: 404 });
  }
  // PUTs de members (qualquer URL com /members/) -> 200
  if (url.includes("/members/")) {
    return new Response("ok", { status: 200 });
  }
  return new Response("not handled", { status: 500 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "u";
process.env.SHARKSCOPE_PASSWORD = "p";

async function main() {
  const res = await consolidatePlayergroups(
    ["PG-A", "PG-B", "PG-FAIL"],
    "RegLife-COM"
  );
  console.log(JSON.stringify(res, null, 2));

  const okCount = res.sucessos.length === 3; // alice/bob/carol
  const dedup = res.total_nicks_unicos === 3;
  const fail = res.source_errors.length === 1 && res.source_errors[0].playergroup_origem === "PG-FAIL";
  const okPg = res.total_playergroups === 3 && res.total_playergroups_ok === 2;
  const targets = res.sucessos.every(
    (s) => ["alice", "bob", "carol"].includes(s.nick)
  );

  if (!(okCount && dedup && fail && okPg && targets)) {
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

- [ ] **Step 3: Rodar verificação**

Run: `npx tsx scripts/verify-consolidate.ts`
Expected: `PASS`

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 5: Commit**

```bash
git add src/services/consolidate-playergroups.ts scripts/verify-consolidate.ts
git commit -m "feat(consolidar): adiciona orquestrador consolidatePlayergroups"
```

---

## Task 3: Adicionar `listPlayergroupsForConsolidation` em `ranking-db.ts`

**Files:**
- Modify: `src/lib/ranking-db.ts` (adicionar função no final)

- [ ] **Step 1: Adicionar função**

Adicionar no final de `src/lib/ranking-db.ts`:

```ts
/**
 * Lista playergroups disponíveis pra consolidação (todos com network='PlayerGroup'),
 * ordenados pelo nome do jogador. Retorna nickname + name.
 */
export async function listPlayergroupsForConsolidation(): Promise<
  { nickname: string; name: string }[]
> {
  return withRankingClient(async (client) => {
    const res = await client.query<{ nickname: string; name: string }>(
      "SELECT nickname, name FROM players WHERE network = 'PlayerGroup' ORDER BY name"
    );
    return res.rows;
  });
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/lib/ranking-db.ts
git commit -m "feat(consolidar): adiciona listPlayergroupsForConsolidation"
```

---

## Task 4: Criar rota POST `/api/consolidar-playergroups/run`

**Files:**
- Create: `src/app/api/consolidar-playergroups/run/route.ts`

- [ ] **Step 1: Criar arquivo**

```ts
import { NextRequest, NextResponse } from "next/server";
import { consolidatePlayergroups } from "@/services/consolidate-playergroups";
import { generateCsv } from "@/services/playergroups-csv";
import { saveTokenFiles } from "@/lib/temp-store";
import { hasCredentials } from "@/services/sharkscope";
import type {
  ConsolidateSuccessRow,
  ConsolidateErrorRow,
} from "@/services/consolidate-playergroups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TARGET = "RegLife-COM";
const MAX_SOURCES = 1000;

interface Body {
  playergroups?: unknown;
}

export async function POST(req: NextRequest) {
  if (!hasCredentials()) {
    return NextResponse.json(
      { success: false, error: "Credenciais do SharkScope nao configuradas no .env" },
      { status: 500 }
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json(
      { success: false, error: "Body invalido (JSON esperado)" },
      { status: 400 }
    );
  }

  const list = body.playergroups;
  if (!Array.isArray(list) || list.length === 0) {
    return NextResponse.json(
      { success: false, error: "Envie um array nao vazio em playergroups" },
      { status: 400 }
    );
  }
  if (list.length > MAX_SOURCES) {
    return NextResponse.json(
      {
        success: false,
        error: `Limite de ${MAX_SOURCES} playergroups por execucao. Recebi ${list.length}.`,
      },
      { status: 400 }
    );
  }
  const sourceNames = list
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter((s) => s.length > 0);
  if (sourceNames.length === 0) {
    return NextResponse.json(
      { success: false, error: "Nenhum playergroup valido na lista" },
      { status: 400 }
    );
  }

  const result = await consolidatePlayergroups(sourceNames, TARGET);

  const successCsv = generateCsv<ConsolidateSuccessRow>(result.sucessos, [
    "playergroup_origem",
    "site",
    "nick",
  ]);
  const errorCsv = generateCsv<ConsolidateErrorRow>(result.erros, [
    "playergroup_origem",
    "site",
    "nick",
    "erro",
  ]);

  const token = await saveTokenFiles(successCsv, errorCsv, null);

  return NextResponse.json({
    success: true,
    target: TARGET,
    total_playergroups: result.total_playergroups,
    total_playergroups_ok: result.total_playergroups_ok,
    total_nicks_unicos: result.total_nicks_unicos,
    total_success: result.sucessos.length,
    total_errors: result.erros.length,
    total_source_errors: result.source_errors.length,
    source_errors: result.source_errors,
    download_success_url: `/api/atualiza-playergroups/download/success?token=${token}`,
    download_error_url: `/api/atualiza-playergroups/download/error?token=${token}`,
  });
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/app/api/consolidar-playergroups/run/route.ts
git commit -m "feat(consolidar): rota POST run com validacao e CSVs"
```

---

## Task 5: Criar página + ConsolidatePicker

**Files:**
- Create: `src/app/(dashboard)/consolidar-playergroups/page.tsx` (server)
- Create: `src/app/(dashboard)/consolidar-playergroups/ConsolidatePicker.tsx` (client)

- [ ] **Step 1: Server component**

`src/app/(dashboard)/consolidar-playergroups/page.tsx`:

```tsx
import { listPlayergroupsForConsolidation } from "@/lib/ranking-db";
import { ConsolidatePicker } from "./ConsolidatePicker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function ConsolidarPlayergroupsPage() {
  let initial: { nickname: string; name: string }[] = [];
  let loadError: string | null = null;
  try {
    initial = await listPlayergroupsForConsolidation();
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }
  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Consolidar PlayerGroups em RegLife-COM
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Selecione playergroups existentes no banco do Ranking. O sistema busca
          os membros de cada um na SharkScope e adiciona todos ao{" "}
          <code className="text-neutral-300">RegLife-COM</code>. Esta pagina nao
          altera o banco do Ranking.
        </p>
      </div>
      <ConsolidatePicker initial={initial} loadError={loadError} />
    </div>
  );
}
```

- [ ] **Step 2: Client component**

`src/app/(dashboard)/consolidar-playergroups/ConsolidatePicker.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import {
  Search,
  CheckSquare,
  Square,
  Loader2,
  CheckCircle2,
  XCircle,
  Users2,
  Download,
  AlertTriangle,
  GitMerge,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const TARGET = "RegLife-COM";
const MAX_SOURCES = 1000;

interface Row { nickname: string; name: string }

interface SourceError { playergroup_origem: string; erro: string; status: number }

interface RunResponse {
  success: boolean;
  error?: string;
  target?: string;
  total_playergroups?: number;
  total_playergroups_ok?: number;
  total_nicks_unicos?: number;
  total_success?: number;
  total_errors?: number;
  total_source_errors?: number;
  source_errors?: SourceError[];
  download_success_url?: string;
  download_error_url?: string;
}

type Phase = "idle" | "processing" | "done";

export function ConsolidatePicker({
  initial,
  loadError,
}: {
  initial: Row[];
  loadError: string | null;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RunResponse | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initial;
    return initial.filter(
      (r) =>
        r.nickname.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
    );
  }, [initial, search]);

  const toggle = (nickname: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(nickname)) next.delete(nickname);
      else next.add(nickname);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of filtered) next.add(r.nickname);
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const canRun =
    selected.size > 0 && selected.size <= MAX_SOURCES && phase === "idle";

  const run = async () => {
    setErrorMsg(null);
    setResult(null);
    setPhase("processing");
    try {
      const res = await fetch("/api/consolidar-playergroups/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playergroups: Array.from(selected) }),
      });
      const data: RunResponse = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || "Erro ao consolidar");
        setPhase("idle");
        return;
      }
      setResult(data);
      setPhase("done");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro de conexao");
      setPhase("idle");
    }
  };

  if (loadError) {
    return (
      <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-destructive-500">
            Erro ao carregar lista do banco: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      {errorMsg && (
        <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-destructive-500">{errorMsg}</div>
          </div>
        </Card>
      )}

      {phase !== "done" && (
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Search className="h-4 w-4 text-neutral-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou nickname..."
              className="h-9"
            />
          </div>

          <div className="flex items-center justify-between mb-3">
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={selectAllVisible}
                disabled={phase === "processing"}
              >
                <CheckSquare className="h-4 w-4" />
                Selecionar visiveis ({filtered.length})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                disabled={selected.size === 0 || phase === "processing"}
              >
                Limpar selecao
              </Button>
            </div>
            <Badge variant={selected.size > MAX_SOURCES ? "destructive" : "secondary"}>
              {selected.size} selecionado{selected.size === 1 ? "" : "s"} (max {MAX_SOURCES})
            </Badge>
          </div>

          <div className="max-h-[480px] overflow-y-auto border border-neutral-800/60 rounded-lg divide-y divide-neutral-800/60">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-neutral-500">
                Nenhum playergroup encontrado.
              </div>
            ) : (
              filtered.map((r) => {
                const checked = selected.has(r.nickname);
                return (
                  <label
                    key={r.nickname}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-neutral-900/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(r.nickname)}
                      className="h-4 w-4 accent-primary-500"
                      disabled={phase === "processing"}
                    />
                    <span className="text-sm text-neutral-100 truncate">
                      {r.nickname}
                    </span>
                    <span className="text-xs text-neutral-500 truncate ml-auto">
                      {r.name}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <p className="text-[11px] text-neutral-500">
              Os nicks serao adicionados ao playergroup{" "}
              <code className="text-primary-500">{TARGET}</code> na SharkScope.
            </p>
            <Button onClick={run} disabled={!canRun} className="h-9 px-5">
              {phase === "processing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Consolidando...
                </>
              ) : (
                <>
                  <GitMerge className="h-4 w-4" />
                  Consolidar {selected.size} em {TARGET}
                </>
              )}
            </Button>
          </div>

          {selected.size > MAX_SOURCES && (
            <Card className="p-3 mt-3 border-warning-500/40 bg-warning-500/10">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-warning-500">
                  Limite de {MAX_SOURCES} playergroups por execucao excedido.
                  Desmarque {selected.size - MAX_SOURCES} pra continuar.
                </div>
              </div>
            </Card>
          )}
        </Card>
      )}

      {phase === "processing" && (
        <Card className="p-10">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm text-neutral-300">
              Buscando membros e adicionando em{" "}
              <code className="text-primary-500">{TARGET}</code>...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos.
            </p>
          </div>
        </Card>
      )}

      {phase === "done" && result && (
        <>
          <div className="grid grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    PlayerGroups OK
                  </p>
                  <p className="text-2xl font-bold text-primary-500 mt-1">
                    {result.total_playergroups_ok ?? 0} / {result.total_playergroups ?? 0}
                  </p>
                </div>
                <GitMerge className="h-5 w-5 text-primary-500" />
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

          {(result.source_errors?.length ?? 0) > 0 && (
            <Card className="p-4 border-warning-500/40 bg-warning-500/10">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-warning-500 mb-2">
                Playergroups com erro de fetch ({result.source_errors?.length})
              </h3>
              <div className="max-h-[200px] overflow-y-auto space-y-1">
                {result.source_errors?.map((e) => (
                  <div
                    key={e.playergroup_origem}
                    className="text-xs text-neutral-300 flex items-center justify-between"
                  >
                    <span className="truncate">{e.playergroup_origem}</span>
                    <span className="text-neutral-500 ml-2">{e.erro}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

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
            <Button
              variant="secondary"
              onClick={() => {
                setPhase("idle");
                setResult(null);
                setSelected(new Set());
              }}
            >
              Consolidar outro lote
            </Button>
          </div>
        </>
      )}
    </>
  );
}
```

- [ ] **Step 3: Verificar que `Badge`, `Input` e os ícones existem**

Run: `npx tsc --noEmit`
Expected: 0 erros no novo código.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(dashboard)/consolidar-playergroups"
git commit -m "feat(consolidar): pagina + ConsolidatePicker"
```

---

## Task 6: Sidebar — item "Consolidar PlayerGroups"

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Adicionar import `GitMerge`** no bloco de imports do `lucide-react`.

- [ ] **Step 2: Adicionar entrada no `mainNav`** logo depois do item `/playergroup-unico`:

```tsx
  { href: "/consolidar-playergroups", label: "Consolidar PGs", icon: GitMerge },
```

- [ ] **Step 3: Typecheck + lint**

```bash
npx tsc --noEmit && npm run lint
```

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(consolidar): adiciona item no sidebar"
```

---

## Task 7: Smoke test

- [ ] **Step 1: Subir dev server**

`npm run dev`

- [ ] **Step 2: Validar página**

- Acessar `/consolidar-playergroups`.
- Verificar que a lista carregou (centenas/milhares de itens).
- Buscar por um nome conhecido → filtra.
- "Selecionar visiveis" marca todos os filtrados.
- Selecionar 2-3 itens reais → clicar "Consolidar".
- Aguardar `done`.
- Validar que `RegLife-COM` na SharkScope agora tem os membros (pode ser checado via página /atualiza-playergroups download ou diretamente no site da SharkScope).

- [ ] **Step 3: Validar caso de erro**

- Selecionar 1001+ → botão deve mostrar limite e desabilitar.
- Tentar com array vazio → botão desabilitado.

- [ ] **Step 4: Validar que páginas antigas continuam funcionando**

- `/atualiza-playergroups`, `/playergroup-unico` continuam sem regressão.
