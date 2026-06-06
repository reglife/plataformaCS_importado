# Consolidar PlayerGroups no `RegLife-COM` — Design

**Status:** approved
**Data:** 2026-06-06
**Autor:** Fernando + Claude

## Contexto

A página [`/playergroup-unico`](../../../src/app/(dashboard)/playergroup-unico/page.tsx) (criada em 2026-06-05) adiciona nicks ao playergroup mestre `RegLife-COM` a partir de um **CSV de jogadores**.

Agora a necessidade é a oposta: a partir de uma **lista de playergroups que já existem** na SharkScope (ex: `JS-COM`, `MS-COM`, ...), buscar os membros de cada um e **consolidá-los no `RegLife-COM`** automaticamente — sem precisar recriar os CSVs originais.

A descoberta-chave: a SharkScope tem um endpoint `GET /api/iduy/playergroups/{nome}?Username=...&Password=...` que retorna XML com todos os `<Player name="..." network="..."/>` do playergroup. Isso viabiliza o fluxo.

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Playergroup de destino | Hardcoded: `RegLife-COM` (igual `/playergroup-unico`) |
| Fonte dos nomes | Multi-select de checkboxes da tabela `players` do Ranking + "Selecionar todos" + busca por texto |
| Dedup entre origens | Automático por `${site}|${nick}` global |
| Erros por playergroup (404 / sem membros / timeout) | Pula e continua, registra em `erros.csv` |
| Limite por execução | 1000 playergroups de origem |
| Persistir no banco do Ranking | Não — só SharkScope |
| Parsing do XML | Regex (XML estável e simples, evita dependência nova) |

## Arquitetura

### Rota e navegação
- Arquivo: `src/app/(dashboard)/consolidar-playergroups/page.tsx` (server component que carrega a lista, com um client component embutido pra interação).
- Rota: `/consolidar-playergroups`.
- Item novo no sidebar (`src/components/layout/sidebar.tsx`) entre "PlayerGroup Unico" e "Criar PlayerGroups (lote)", label **"Consolidar PlayerGroups"**, ícone `GitMerge` do `lucide-react`.

### Camada de serviço

Adicionar em arquivo novo `src/services/sharkscope-playergroups.ts` (separar do CSV pra não inchar o `playergroups-csv.ts`):

```ts
export interface PlayergroupMember {
  site: string;   // já canonicalizado (vem do XML, ex: "GGNetwork")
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

/**
 * GET /api/iduy/playergroups/{nome} → parseia XML e retorna lista de membros.
 * Best-effort: erros HTTP/parse viram { ok: false }.
 */
export async function fetchPlayergroupMembers(
  name: string
): Promise<FetchMembersResult>;
```

**Parsing do XML:** regex global sobre o XML completo:
```
/<Player\s+[^>]*?name="([^"]+)"[^>]*?network="([^"]+)"[^>]*?\/>/g
```
Acomoda ordens diferentes de atributos:
```
/network="([^"]+)"[^>]*?name="([^"]+)"/  (fallback)
```
Robusto pro formato observado (atributos sempre quoted, sem `&quot;` em nicks reais; se aparecer, decodificar `&amp;`/`&quot;`/`&lt;`/`&gt;` manualmente).

### Consolidação

Adicionar `src/services/consolidate-playergroups.ts`:

```ts
export interface ConsolidateSuccessRow { playergroup_origem: string; site: string; nick: string }
export interface ConsolidateErrorRow extends ConsolidateSuccessRow { erro: string }
export interface ConsolidateSourceError { playergroup_origem: string; erro: string }

export interface ConsolidateResult {
  sucessos: ConsolidateSuccessRow[];
  erros: ConsolidateErrorRow[];
  source_errors: ConsolidateSourceError[]; // erros de fetch XML (404, timeout)
  total_playergroups: number;              // playergroups processados (todos os enviados)
  total_playergroups_ok: number;           // que conseguimos fetchar
  total_nicks_unicos: number;              // membros únicos após dedup global
}

export async function consolidatePlayergroups(
  sourceNames: string[],
  target: string
): Promise<ConsolidateResult>;
```

Lógica:
1. Para cada `name` em `sourceNames`: chama `fetchPlayergroupMembers(name)`.
2. Falhas → empilhar em `source_errors` e ir pro próximo.
3. Sucesso → coletar `(site, nick)` em um `Set<"site|nick">` global; só processa cada par único uma vez.
4. Para cada par novo: chama `addNickToPlayergroup(target, site, nick)`. Sucesso vai em `sucessos`, erro em `erros`. Preserva o `playergroup_origem` da primeira fonte que trouxe esse par (suficiente pra rastreamento).
5. Retorna o `ConsolidateResult`.

Sleep cadence: `await sleep(10)` a cada 10 chamadas (alinhado com `processPlayergroups` existente) — evita martelar a SharkScope.

### Camada de dados (Ranking DB)

Adicionar em `src/lib/ranking-db.ts`:

```ts
/**
 * Lista playergroups (network='PlayerGroup') ordenados pelo nome do jogador.
 * Filtra pra mostrar só os do batch (-COM ou network='PlayerGroup').
 */
export async function listPlayergroupsForConsolidation(): Promise<
  { nickname: string; name: string }[]
>;
```

Query: `SELECT nickname, name FROM players WHERE network='PlayerGroup' ORDER BY name`.

### API endpoint

`src/app/api/consolidar-playergroups/run/route.ts`:

- Método: `POST`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 300`.
- Body JSON: `{ playergroups: string[] }`.
- Valida:
  - Array existe e não vazio.
  - `playergroups.length <= 1000`.
  - Credenciais SharkScope presentes (`hasCredentials()`).
- Chama `consolidatePlayergroups(playergroups, "RegLife-COM")`.
- Gera `sucessos.csv` (colunas: `playergroup_origem, site, nick`) e `erros.csv` (colunas: `playergroup_origem, site, nick, erro`) via `generateCsv`.
- Grava via `saveTokenFiles` (mesmo helper, terceiro arg = `null`).
- Resposta JSON:
  ```ts
  {
    success: true,
    target: "RegLife-COM",
    total_playergroups: number,
    total_playergroups_ok: number,
    total_nicks_unicos: number,
    total_success: number,
    total_errors: number,
    total_source_errors: number,
    download_success_url: string,
    download_error_url: string,
    source_errors: { playergroup_origem: string; erro: string }[],
  }
  ```

### UI / fluxos

Página server component que:
1. Busca `listPlayergroupsForConsolidation()` (carrega ~3000 itens server-side; rápido — uma query).
2. Renderiza um client component `<ConsolidatePicker initial={...} />`.

`<ConsolidatePicker>`:
- Header: "Consolidar PlayerGroups em RegLife-COM"
- Subtítulo: "Selecione playergroups existentes. Os nicks de todos eles serão adicionados ao `RegLife-COM` na SharkScope. Esta página não altera o banco do Ranking."
- Input de busca (filtra a lista local por nome ou nickname; case-insensitive).
- Toolbar: "Selecionar todos (visíveis)" + "Limpar seleção" + contador "X de Y selecionados".
- Lista virtualizada (ou simples scroll com altura limitada — 3000 itens em `<div>` plana renderiza ok no React 19; só vai pesar se cada item tiver muito DOM).
- Cada item: checkbox + nickname + `(name)` ao lado em cor secundária.
- Botão grande: "Consolidar X playergroups em RegLife-COM" — desabilitado se 0 ou > 1000.
- Estado `processing` → spinner.
- Estado `done` → 4 KPI cards (`PlayerGroups OK`, `Nicks únicos`, `Sucessos`, `Erros`) + lista de `source_errors` (playergroups que falharam no fetch) + download `sucessos.csv` / `erros.csv` + botão "Consolidar outro lote".

### Tratamento de erros

| Cenário | Comportamento |
|---|---|
| 0 playergroups selecionados | Botão desabilitado |
| > 1000 selecionados | Botão muda pra "Limite de 1000 atingido (X selecionados)" desabilitado |
| Sem credenciais | 500 antes de processar |
| 1 playergroup retorna 404 / sem membros | Vai pra `source_errors`, processa os outros |
| 1 nick falha no PUT | Vai pra `erros.csv`, processa os outros |
| Timeout global | maxDuration=300 corta; cliente exibe erro genérico |

## O que NÃO está no escopo

- Adicionar playergroups manualmente (sem estar na DB). Se precisar, sobe pelo `/atualiza-playergroups` primeiro.
- Remover nicks do `RegLife-COM`. Operação manual via SharkScope.
- Job assíncrono / progresso em tempo real. Versão 1 é síncrona com cap em 1000.
- Mostrar quais nicks vieram de múltiplos playergroups origem. Dedup é silencioso.
- Editar / renomear playergroups de origem.

## Arquivos afetados

**Novos:**
- `src/services/sharkscope-playergroups.ts`
- `src/services/consolidate-playergroups.ts`
- `src/app/api/consolidar-playergroups/run/route.ts`
- `src/app/(dashboard)/consolidar-playergroups/page.tsx` (server component)
- `src/app/(dashboard)/consolidar-playergroups/ConsolidatePicker.tsx` (client component)

**Modificados:**
- `src/lib/ranking-db.ts` — adicionar `listPlayergroupsForConsolidation`.
- `src/components/layout/sidebar.tsx` — adicionar item "Consolidar PlayerGroups".

**Sem mudança:**
- `src/services/sharkscope.ts` — reusa `addNickToPlayergroup` e `hasCredentials`.
- `src/services/playergroups-csv.ts` — reusa `generateCsv`.
- `src/lib/temp-store.ts` — reusa `saveTokenFiles`.
- `src/app/api/atualiza-playergroups/download/[type]/route.ts` — reusa pra downloads.
