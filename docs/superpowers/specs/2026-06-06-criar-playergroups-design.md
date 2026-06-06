# Criar PlayerGroups em Lote — Design

**Status:** approved
**Data:** 2026-06-06
**Autor:** Fernando + Claude

## Contexto

Já existem duas páginas pra mexer com playergroups:
- [`/atualiza-playergroups`](../../../src/app/(dashboard)/atualiza-playergroups/page.tsx): cria N playergroups a partir de um CSV onde cada linha é **1 jogador** (`Jogador, Prefixo, Sites...`) e o sistema concatena `Prefixo + sufixo` pra montar o nome.
- [`/playergroup-unico`](../../../src/app/(dashboard)/playergroup-unico/page.tsx): consolida todos os nicks num único `RegLife-COM`.

A necessidade nova: subir um CSV onde **cada linha já é o playergroup pronto** — sem precisar de coluna `Jogador` nem montar nome via prefixo+sufixo. Útil quando você tem uma lista exportada de outro sistema/planilha onde o nome do playergroup já está finalizado.

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Formato do CSV | `PlayerGroup, GGPoker, PokerStars, 888poker, Winamax, ...` (1ª coluna = nome final do playergroup) |
| Persistir no banco do Ranking | Não — só SharkScope |
| Limite por upload | 5000 linhas |
| Dedup | Por `${playergroup}|${site}|${nick}` global |
| Nome do playergroup ausente | Linha pulada silenciosamente |
| Playergroup já existente na SharkScope | Sem tratamento especial (endpoint é idempotente, re-adds são seguros) |

## Arquitetura

### Rota e navegação
- Arquivo: `src/app/(dashboard)/criar-playergroups/page.tsx` (client component).
- Rota: `/criar-playergroups`.
- Item novo no sidebar (`src/components/layout/sidebar.tsx`) **depois** de "Consolidar PlayerGroups", label **"Criar PlayerGroups (lote)"**, ícone `FilePlus2` do `lucide-react`.

### Formato CSV

```
PlayerGroup,GGPoker,PokerStars,888poker,Winamax
JS-COM,joao_gg,joaopstars,,
MS-COM,maria_gg,,maria888,maria_winax
```

Regras:
- Cabeçalho obrigatório. Aceita separador `,` ou `;` (igual o resto do projeto).
- Coluna 0 (`PlayerGroup`): nome **final** do playergroup. Linha com essa célula vazia é ignorada.
- Demais colunas: sites. Cada célula não-vazia vira 1 nick a adicionar nesse playergroup.
- Mesmo `SITE_MAPPING` da `/atualiza-playergroups` (ex: `GGPoker` → `GGNetwork`).
- Limite: 5000 linhas (constante `MAX_ROWS_BATCH = 5000` no service).

### Camada de serviço (em `src/services/playergroups-csv.ts`)

Adicionar uma função nova (sem mexer em `processPlayergroups`, `extractCandidatePlayergroups`, `processSinglePlayergroup`):

```ts
export interface BatchSuccessRow { playergroup: string; site: string; nick: string }
export interface BatchErrorRow extends BatchSuccessRow { erro: string }

export interface BatchResult {
  sucessos: BatchSuccessRow[];
  erros: BatchErrorRow[];
  total_playergroups: number;  // playergroups únicos com pelo menos 1 nick
  total_nicks_unicos: number;  // pares (pg,site,nick) únicos
  truncated: boolean;
}

export async function processBatchPlayergroups(csvText: string): Promise<BatchResult>;
```

Comportamento:
1. `parseCsv(csvText)` — reusa.
2. Valida `headers.length >= 2` (1 coluna PlayerGroup + pelo menos 1 site). Erro se menos.
3. `siteHeaders = headers.slice(1)`.
4. Trunca em `MAX_ROWS_BATCH = 5000` (constante nova).
5. Dedup: `Set<string>` com chave `"${playergroup}|${siteMapped}|${nick}"`.
6. Loop pelas linhas. Pra cada linha:
   - `playergroup = row[0].trim()`. Se `isBlank`, pula a linha inteira.
   - Pra cada site col, se nick não-blank, gera o `key`. Se já no Set, pula. Senão adiciona e chama `addNickToPlayergroup(playergroup, siteMapped, nick)`.
   - Push em `sucessos` ou `erros` (com `playergroup`).
7. `total_playergroups` = `new Set(sucessos.map(r => r.playergroup).concat(erros.map(r => r.playergroup))).size`.
8. `total_nicks_unicos` = `seen.size`.
9. Cadência: `await sleep(10)` a cada 10 linhas (alinhado com sibling functions).
10. Retorna `BatchResult`.

### API endpoint

`src/app/api/criar-playergroups/upload/route.ts`:

- Método: `POST`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 300`.
- Recebe `multipart/form-data` com campo `file` (CSV). Sem outros parâmetros.
- Valida: `hasCredentials()`, extensão `.csv`.
- Chama `processBatchPlayergroups(text)`.
- Gera `sucessos.csv` (cols: `playergroup, site, nick`) e `erros.csv` (cols: `playergroup, site, nick, erro`) via `generateCsv`.
- Grava via `saveTokenFiles(..., null)`.
- Retorna:
  ```ts
  {
    success: true,
    total_playergroups: number,
    total_nicks_unicos: number,
    total_success: number,
    total_errors: number,
    truncated: boolean,
    download_success_url: string,
    download_error_url: string,
  }
  ```

### UI / fluxos

Página client component com 3 fases (`idle`/`file-selected` → `processing` → `done`), copiando a estrutura de `/playergroup-unico`:

- **idle/file-selected:** drag-drop + botão Processar + exemplo de formato (com o cabeçalho exato `PlayerGroup,GGPoker,...`).
- **processing:** spinner "Criando playergroups na SharkScope...".
- **done:** 4 KPI cards: `PlayerGroups`, `Nicks únicos`, `Sucessos`, `Erros`. Aviso amarelo de truncamento se aplicável. Downloads de `sucessos.csv` / `erros.csv`. Botão "Processar outro arquivo".

Callout em destaque na idle: *"Cada linha do CSV vira 1 playergroup. A coluna `PlayerGroup` deve conter o nome final (com sufixo). Esta página não insere nada no banco do Ranking."*

### Tratamento de erros

| Cenário | Comportamento |
|---|---|
| Arquivo não-CSV | Validação client + server, mensagem em vermelho |
| CSV com < 2 colunas | Server retorna `{success:false, error:"CSV invalido: ..."}` |
| Credenciais ausentes | 500 antes de processar |
| Nick específico falha | Vai pra `erros.csv` e continua |
| Mesmo `playergroup|site|nick` repetido | Dedup silencioso |
| Linha com `PlayerGroup` em branco | Linha pulada silenciosamente |
| > 5000 linhas | Trunca pra 5000 e seta `truncated: true` |

## O que NÃO está no escopo

- Persistir no banco do Ranking (`players`).
- Validar formato do nome do playergroup (não força `-COM`, não força nada).
- Excluir/alterar playergroups existentes.
- Detectar conflitos com playergroups já criados.
- Limite por playergroup (ex: máximo N nicks por linha) — sem limite além das colunas existentes.

## Arquivos afetados

**Novos:**
- `src/app/api/criar-playergroups/upload/route.ts`
- `src/app/(dashboard)/criar-playergroups/page.tsx`
- `scripts/verify-batch-playergroups.ts` — verificação ad-hoc da `processBatchPlayergroups` (mock do fetch).

**Modificados:**
- `src/services/playergroups-csv.ts` — adicionar `processBatchPlayergroups` + tipos + constante.
- `src/components/layout/sidebar.tsx` — adicionar item "Criar PlayerGroups (lote)".

**Sem mudança:**
- `src/services/sharkscope.ts`.
- `src/lib/temp-store.ts`.
- `src/lib/ranking-db.ts`.
- `src/app/api/atualiza-playergroups/download/[type]/route.ts`.
