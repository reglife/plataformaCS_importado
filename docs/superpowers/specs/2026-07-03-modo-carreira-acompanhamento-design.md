# Acompanhamento Modo Carreira — Profit/Volume ao vivo (SharkScope)

**Status:** Design aprovado para implementação
**Data:** 2026-07-03
**Autor:** Fernando + Claude
**Página afetada:** `/gestao-profit` (nova aba)

## Problema

O time de CS precisa acompanhar **como está o volume e o profit de cada jogador do Modo Carreira desde o dia em que ele se inscreveu**, com atualização sob demanda.

Hoje `/gestao-profit` tem duas abas que dependem da tabela `rankings` (snapshots semestral/mensal sincronizados por um processo externo a este repositório):

- **Snapshot atual** — último snapshot de profit por buyin class.
- **Evolução desde inscrição** — soma dos snapshots mensais com `date >= inscription_at` (aproximação; depende de quais snapshots existem).

Nenhuma dessas faz uma consulta **exata e ao vivo** do range inscrição→hoje. É isso que esta feature entrega, **sem usar a tabela `rankings`**.

## Viabilidade confirmada (spike)

Spike real (`scripts/probe-shark-daterange.ts`) contra o SharkScope confirmou:

- Endpoint de estatística do playergroup:
  `GET https://www.sharkscope.com/api/iduy/networks/Player%20Group/players/{playergroup}?filter=Date:<unixFrom>~<unixTo>&Username=...&Password=...`
- O filtro de range de data **funciona** e altera os números:

  | Consulta (`nelson_ribeiro83-COM`) | Profit | Count (torneios) |
  |---|---|---|
  | Lifetime (sem filtro) | -3.330,98 | 22.259 |
  | Inscrição→hoje (2025-09-24 → 2026-07-03) | -247,38 | 708 |

- `filter=Date:<from>~<to>` usa **timestamps unix em segundos** (00:00 UTC de cada data).
- O JSON retorna dezenas de stats do agregado do grupo (consolida todos os nicks do aluno entre sites): `Profit`, `Count`, `Entries`, `Stake`, `Rake`, `AvROI`, `TotalROI`, `ITM`, `ProfitPerHour`, `ActiveDayCount`, `TournamentWins`, etc.
- **Custo:** SharkScope cobra por busca (playergroups não-consolidados custam ~1 busca por player retornado). Um refresh completo dos 1231 jogadores gasta ordem de ~1231 buscas.

## Escala

- `playergroup_inscriptions` tem **1231 playergroups** (inscrições de 2025-07-06 a 2026-06-09), chave `nickname`.
- Refresh completo sequencial ≈ 20–30 min e ~1231 buscas. Por isso o "atualizar todos" **não pode ser síncrono num único request**.

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Métricas exibidas | **Profit (USD)** e **Torneios (Count)** — inscrição→hoje |
| Range por jogador | `range_from = inscription_at`, `range_to = data do pull (hoje)` |
| Persistência | Grava o resultado do último pull; a aba lê do banco (instantâneo). `raw_stats` guardado inteiro |
| Refresh | **Lote em background (client-driven, com progresso) + por-linha**. Lote atua sobre o **conjunto filtrado atual** |
| Subconjunto no V1 | Sim — busca + filtro rápido "só nunca atualizados" definem o que o lote atualiza |
| Escopo de jogadores | Todos os 1231 |
| Fonte | SharkScope ao vivo. **Não usa `rankings`** |
| Local | Nova aba em `/gestao-profit` |

## Arquitetura

### 1. Armazenamento — nova tabela `career_stats`

No banco Supabase do Ranking (mesmo de `players`, `rankings`, `playergroup_inscriptions`). Uma linha por playergroup; refresh faz upsert (sobrescreve).

```sql
CREATE TABLE career_stats (
  nickname      text PRIMARY KEY,      -- ex: nelson_ribeiro83-COM
  profit        numeric,               -- Profit USD no range
  tournaments   integer,               -- Count no range
  range_from    date,                  -- = inscription_at usado no filtro
  range_to      date,                  -- data em que o pull rodou
  raw_stats     jsonb,                 -- resposta bruta do SharkScope (auditoria + métricas futuras)
  fetched_at    timestamptz,           -- quando atualizou
  fetch_status  text,                  -- 'ok' | 'error'
  fetch_error   text                   -- msg se falhou
);
CREATE INDEX ix_career_stats_fetched_at ON career_stats(fetched_at);
```

Guardar `raw_stats` inteiro permite ativar Stake/ROI/ITM na UI depois **sem gastar busca**.

### 2. Serviço SharkScope — `src/services/sharkscope-career.ts`

```ts
export interface CareerStatsOk {
  ok: true;
  profit: number;       // Profit
  tournaments: number;  // Count
  raw: unknown;         // JSON bruto do PlayerGroup
}
export interface CareerStatsFail {
  ok: false;
  status: number;
  error: string;
}
export type CareerStatsResult = CareerStatsOk | CareerStatsFail;

export async function fetchCareerStats(
  playergroup: string,
  from: Date,
  to: Date
): Promise<CareerStatsResult>;
```

- Monta a URL do endpoint `networks/Player%20Group/players/{pg}` com `filter=Date:<unixFrom>~<unixTo>` e credenciais do `.env` (`SHARKSCOPE_USERNAME`/`SHARKSCOPE_PASSWORD`).
- `dToU(date)` = `Math.floor(Date.UTC(y, m-1, d) / 1000)`.
- Extrai `Profit` e `Count` de `Response.PlayerResponse.PlayerView.PlayerGroup.Statistics.Statistic[]` (elementos `{@id, $}`), com fallbacks numéricos.
- Segue o padrão dos serviços shark existentes: `AbortController` + timeout (~10s), tratamento de 404/429/timeout/credenciais ausentes.
- Playergroup ausente / sem stats → `ok:false` com mensagem.

### 3. Refresh — API route + orquestração no cliente

**`POST /api/career-stats/refresh`**, body `{ nicknames: string[] }`:

- Valida e limita o tamanho do lote (ex.: máx. 25 por request) para não estourar timeout de serverless.
- Para cada nickname: lê `inscription_at` (de `playergroup_inscriptions`), chama `fetchCareerStats(nick, inscription_at, hoje)` **sequencialmente com pequeno delay** (gentil com rate-limit), faz `INSERT ... ON CONFLICT (nickname) DO UPDATE` em `career_stats` (grava `ok` com valores, ou `error` com a msg — nunca lança).
- Retorna `{ results: Array<{ nickname, status, profit?, tournaments?, error? }> }`.

**Orquestração no cliente (`ProfitMonitor` / aba nova):**

- Botão de lote com rótulo dinâmico: **"Atualizar N jogadores"** (N = tamanho do conjunto filtrado atual).
- Ao clicar: **modal de confirmação** avisando o custo ("Isso vai consultar N jogadores no SharkScope e pode gastar créditos").
- Confirma → cliente pega os N nicknames e chama o endpoint **em lotes** (ex.: 20 por vez), sequencialmente, atualizando **barra de progresso** (`concluídos / N`, contadores ok/erro). Resiliente porque cada request é curto.
- Ao terminar cada lote, atualiza as linhas correspondentes na UI (revalida ou faz `router.refresh()`).
- **Refresh por-linha:** ícone ⟳ na linha chama o mesmo endpoint com `nicknames:[um]` — imediato.

O "conjunto filtrado atual" = jogadores que passam pela busca **e** pelo filtro rápido "só nunca atualizados" (quando ligado). É assim que o subconjunto do V1 funciona: filtra → "Atualizar N".

### 4. Leitura — `getCareerStats()` em `src/lib/ranking-db.ts`

```ts
export interface CareerStatsRow {
  nickname: string;
  name: string | null;
  inscription_at: string;      // ISO
  profit: number | null;       // null = nunca atualizado
  tournaments: number | null;
  range_from: string | null;
  range_to: string | null;
  fetched_at: string | null;
  fetch_status: "ok" | "error" | null;
  fetch_error: string | null;
}
export interface CareerStatsData {
  rows: CareerStatsRow[];
}
export async function getCareerStats(): Promise<CareerStatsData>;
```

- `playergroup_inscriptions i LEFT JOIN career_stats c ON c.nickname = i.nickname`.
- Retorna **todos** os 1231; quem nunca atualizou vem com métricas nulas.
- Ordenação/filtragem final acontece no cliente (payload ~1231 linhas leves ≈ trivial).

### 5. UI — nova aba na `/gestao-profit`

- `ProfitMonitor.tsx` ganha `view: 'snapshot' | 'evolution' | 'career'` e um terceiro botão no toggle: **"Modo Carreira (ao vivo)"**.
- A toolbar compartilhada de **buyin class não se aplica** a esta aba (o pull é o agregado do grupo) — a aba tem sua própria toolbar.

**Layout da aba:**

3 cards no topo (sobre o conjunto filtrado):

| Card | Valor |
|---|---|
| Jogadores com dados | nº com `fetch_status='ok'` |
| Profit somado | Σ `profit` |
| Torneios somados | Σ `tournaments` |

Toolbar:
- Input de busca (nome/nickname).
- Checkbox "só nunca atualizados".
- Botão **"Atualizar N jogadores"** + barra de progresso (aparece durante o lote).

Tabela:

| Aluno | Inscrito em | Profit (período) | Torneios | Atualizado em | ⟳ |
|---|---|---|---|---|---|
| Nelson Schuartz<br>`nelson_ribeiro83-COM` | 24/09/2025 | −$247 | 708 | há 2 min | ⟳ |

- Sort clicável em qualquer coluna; default **Profit desc** (nulos por último).
- Profit colorido (verde ≥ 0, vermelho < 0).
- `fetched_at` como "há X" ; badge cinza **"nunca atualizado"** quando nulo; badge vermelho **"erro"** com tooltip da msg quando `fetch_status='error'`.

### 6. Wiring na page

`src/app/(dashboard)/gestao-profit/page.tsx`:
- Adiciona `getCareerStats()` ao `Promise.allSettled` já existente (junto com snapshot e evolução), com erro independente.
- Passa `careerData` / `careerError` para `<ProfitMonitor>`.

## Tratamento de erros

- Playergroup não encontrado no SharkScope (404/vazio) → `fetch_status='error'`, linha mostra "não encontrado no SharkScope".
- Timeout / 429 (rate-limit) / créditos esgotados → `error` com a msg do SharkScope; jogador continua retriável (não trava o lote; o lote conta como "erro" e segue).
- Credenciais ausentes no `.env` → o serviço retorna erro claro; a aba mostra aviso.
- `playergroup_inscriptions` vazia → estado vazio com instrução de rodar `scripts/import-playergroup-inscriptions.ts`.
- Falha em `getCareerStats()` (DB) → só a aba "Modo Carreira" mostra erro inline; as outras abas seguem funcionando (`Promise.allSettled`).

## Testes

- **Serviço `fetchCareerStats`:** smoke test (reusar/estender `scripts/probe-shark-daterange.ts`) — 1 playergroup, conferir Profit/Count e um caso de erro (nickname inexistente).
- **Route `/api/career-stats/refresh`:** rodar com lote de 2–3 nicknames, verificar upsert em `career_stats` (linha `ok` + linha `error`) e idempotência.
- **`getCareerStats`:** probe que imprime 5 linhas (com e sem dados).
- **UI:** `npm run dev`, abrir `/gestao-profit`, alternar para a aba, filtrar, atualizar por-linha, atualizar lote pequeno (confirmar modal + progresso), conferir sort/cores/badges.

## Fora de escopo (V1 / YAGNI)

- Quebra por buyin class (LOW/MEDIUM/HIGH) no pull ao vivo.
- Métricas além de Profit/Torneios na tela (ficam em `raw_stats`, ativáveis depois sem re-pull).
- Agendamento automático (cron) — apenas refresh manual.
- Histórico/série temporal do pull ao vivo (guardamos só o último snapshot por jogador).
- Retry automático de erros / fila persistente de job.
- Link direto pro WhatsApp / ações sobre o jogador.

## Arquivos afetados

**Novos:**
- Migration/DDL da tabela `career_stats` (no banco do Ranking).
- `src/services/sharkscope-career.ts`
- `src/app/api/career-stats/refresh/route.ts`
- (opcional) componente da aba, ex. `src/app/(dashboard)/gestao-profit/CareerTab.tsx`

**Modificados:**
- `src/lib/ranking-db.ts` — `getCareerStats()` + tipos.
- `src/app/(dashboard)/gestao-profit/page.tsx` — carregar e passar `careerData`.
- `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx` — terceira view + toggle.

**Sem mudança:**
- Tabela `rankings` (não usada nesta feature).
- `playergroup_inscriptions` (só leitura; import já existe).

## Nota de implementação

Este projeto usa uma versão do Next.js com convenções próprias (ver `AGENTS.md`). **Antes de escrever código**, ler os guias relevantes em `node_modules/next/dist/docs/` (route handlers, server/client components, revalidação) — não assumir APIs do conhecimento prévio.
