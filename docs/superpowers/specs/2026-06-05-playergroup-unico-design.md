# Playergroup Único (`RegLife-COM`) — Design

**Status:** approved
**Data:** 2026-06-05
**Autor:** Fernando + Claude

## Contexto

Hoje a página [`/atualiza-playergroups`](../../../src/app/(dashboard)/atualiza-playergroups/page.tsx) cria **N playergroups** na SharkScope a partir de um CSV — um por jogador, cada um contendo os nicks dele em vários sites de poker.

A necessidade nova é o **inverso**: a partir do mesmo CSV mestre, criar/atualizar **um único playergroup agregado** chamado `RegLife-COM` que reúne **todos** os nicks de todos os alunos. Esse grupo serve para análise consolidada na SharkScope (stats da comunidade inteira como se fosse um só jogador).

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Nome do playergroup | Hardcoded: `RegLife-COM` |
| Fonte dos nicks | Upload de CSV (mesmo formato da página atual) |
| Persistir no banco do Ranking (`players`) | **Não** — só SharkScope |
| Limite por upload | 5000 linhas |
| Página | Nova, separada (`/playergroup-unico`) |

## Arquitetura

### Rota e navegação
- Arquivo: `src/app/(dashboard)/playergroup-unico/page.tsx`.
- Rota: `/playergroup-unico`.
- Item no sidebar (`src/components/layout/sidebar.tsx`) abaixo de **Atualiza PlayerGroups**, label **PlayerGroup Único**, ícone `Users` ou `Layers` do `lucide-react`.

### Camada de serviço
Adicionar em `src/services/playergroups-csv.ts` uma função nova, sem mexer em `processPlayergroups`:

```ts
export interface SingleSuccessRow { site: string; nick: string }
export interface SingleErrorRow extends SingleSuccessRow { erro: string }
export interface SingleResult {
  sucessos: SingleSuccessRow[];
  erros: SingleErrorRow[];
  nicks_unicos: number;
  truncated: boolean;
}

export async function processSinglePlayergroup(
  csvText: string,
  playergroupName: string
): Promise<SingleResult>
```

Comportamento:
1. `parseCsv(csvText)` — reusa a função existente.
2. Valida `headers.length >= 3` (mesma regra atual). Lança erro descritivo caso contrário.
3. `siteHeaders = headers.slice(2)` — colunas 0 (Jogador) e 1 (Prefixo) ignoradas.
4. Trunca em **5000 linhas** (constante nova `MAX_ROWS_SINGLE = 5000`; `MAX_ROWS` antigo continua valendo para o fluxo atual).
5. Dedup interno: `Set<string>` com chave `"<siteMapped>|<nick>"`. Mesma combinação aparecendo várias vezes no CSV gera 1 só chamada à SharkScope.
6. Para cada combinação única, chama `addNickToPlayergroup(playergroupName, siteMapped, nick)` (mesmo serviço, mesmo `SITE_MAPPING`).
7. Acumula sucessos/erros e retorna.

`nicks_unicos` = `sucessos.length + erros.length` (tamanho do Set após filtrar células em branco).

### API endpoint
`src/app/api/playergroup-unico/upload/route.ts`:

- Método: `POST`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 300`.
- Recebe `multipart/form-data` com campo `file` (CSV). **Sem** parâmetro de sufixo nem nome (o playergroup é fixo).
- Lê o arquivo como texto, valida extensão `.csv`.
- Chama `processSinglePlayergroup(text, "RegLife-COM")`.
- Gera `sucessos.csv` (colunas `grupo,site,nick` onde `grupo = "RegLife-COM"`) e `erros.csv` (colunas `grupo,site,nick,erro`) via `generateCsv`.
- Grava os arquivos via `temp-store` (mesmo helper já usado pelo fluxo atual) e devolve URLs de download.

**Não existe** rota `/confirm-insert` para esse fluxo — não há persistência no banco do Ranking.

Resposta JSON:
```ts
{
  success: true,
  total_nicks: number,
  total_success: number,
  total_errors: number,
  truncated: boolean,
  playergroup: "RegLife-COM",
  download_success_url: string,
  download_error_url: string,
}
```

Em caso de erro de validação ou de credenciais:
```ts
{ success: false, error: string }
```

### UI / fluxos
Página client component com três fases:

- **`idle` / `file-selected`** — drag-drop área aceitando `.csv`, exemplo do formato esperado (igual à página atual), e um **callout em destaque** dizendo:
  > Os nicks serão adicionados ao playergroup `RegLife-COM` na SharkScope. Esta página não insere nada no banco do Ranking.
- **`processing`** — spinner com texto "Adicionando nicks ao playergroup `RegLife-COM`…" e nota sobre tempo (até 5min em arquivos grandes).
- **`done`** — 4 cards de KPI:
  - **Nicks únicos** (azul, ícone `Users`)
  - **Sucessos** (verde, `CheckCircle2`)
  - **Erros** (vermelho, `XCircle`)
  - **Truncado?** "Sim/Não" (amarelo, `AlertTriangle`) — se truncado, mostra alerta amarelo igual à página atual.

  Card "Baixar relatórios" com links pra `sucessos.csv` e `erros.csv`.

  Botão "Processar outro arquivo" volta ao estado `idle`.

Sem aba "Inserir no banco" — esse fluxo termina no upload.

### Tratamento de erros
| Cenário | Comportamento |
|---|---|
| Arquivo não-CSV | Validação client + server, mensagem em vermelho |
| CSV com < 3 colunas / sem cabeçalho | Server retorna `{success:false, error:"CSV inválido: ..."}` |
| `SHARKSCOPE_USERNAME/PASSWORD` ausentes | Server retorna erro de credenciais antes de processar |
| Nick específico falha | Vai pra `erros.csv` e continua o loop |
| Mesmo `site+nick` repetido | Dedup silencioso, só 1 chamada |
| Mais de 5000 linhas | Trunca pra 5000 e seta `truncated: true` |
| SharkScope idempotência | Re-uploads são seguros (endpoint retorna 200 mesmo se já existe) |

## O que NÃO está no escopo

- Listar/editar o conteúdo do playergroup `RegLife-COM` (só adiciona; remoção/audit é manual via SharkScope).
- Modo "puxar do banco" (descartado — banco não guarda nicks individuais).
- Suporte a múltiplos playergroups únicos com nomes diferentes (se precisar, vira outra história).
- Persistir histórico de uploads (cada upload é independente).

## Arquivos afetados

**Novos:**
- `src/app/(dashboard)/playergroup-unico/page.tsx`
- `src/app/api/playergroup-unico/upload/route.ts`

**Modificados:**
- `src/services/playergroups-csv.ts` — adicionar `processSinglePlayergroup` + tipos `SingleResult`, `SingleSuccessRow`, `SingleErrorRow` + constante `MAX_ROWS_SINGLE`.
- `src/components/layout/sidebar.tsx` — adicionar item de menu.

**Sem mudança:**
- `src/services/sharkscope.ts` (reusa `addNickToPlayergroup` como está).
- `src/lib/temp-store.ts` (reusa helpers de upload/download).
- `src/lib/ranking-db.ts` (não toca — sem persistência).
