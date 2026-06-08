# Gestão de Profit — Design

**Status:** approved
**Data:** 2026-06-08
**Autor:** Fernando + Claude

## Contexto

O time de CS precisa rastrear jogadores próximos de bater milestones de profit (USD 1k e USD 10k) na SharkScope. Esses são momentos importantes pra parabenizar, gerar caso de sucesso e reforçar engajamento.

A boa notícia descoberta na fase de brainstorm: **os dados já existem** no banco do Ranking, dentro de `rankings.raw_stats`. Cada linha tem o profit do jogador num `(ranking_type, buyin_class)` específico embaixo de:

```
raw_stats.Response.PlayerResponse.PlayerView.PlayerGroup.Statistics.Statistic[]
  → item com {@id: "Profit", $: "232.04"}
```

Currency: USD (declarado em `@displayCurrency`).

Snapshot atual (2026-06-05, somando LOW + MEDIUM + HIGH no `ranking_type='semestral'`):
- 34 jogadores entre USD 500 e 1000 (perto de 1k)
- 26 jogadores entre USD 7000 e 10000 (perto de 10k)
- 124 jogadores ≥ USD 10000

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Períodos exibidos | Semestral (foco) **e** Mensal (coluna secundária) |
| Threshold "próximo de bater" | Configurável na UI (inputs numéricos com defaults 500–1000 e 7000–10000) |
| Buyin classes | Soma das classes selecionadas (multi-select LOW/MEDIUM/HIGH; default todas) |
| Layout | 2 watchlists lado a lado (Próximos de 1k / Próximos de 10k) |
| Ações | Apenas visualização (V1) |
| Atualização | Live no pageload (server component faz a query). Cliente recalcula somas localmente quando filtro muda |

## Arquitetura

### Rota
- Arquivo: `src/app/(dashboard)/gestao-profit/page.tsx` (server component)
- Arquivo: `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx` (client component)
- Rota: `/gestao-profit`

### Sidebar
- Item novo no `mainNav` depois de "Criar PGs (lote)"
- Label: **"Gestão de Profit"**
- Ícone: `Target` do `lucide-react`

### Camada de dados (em `src/lib/ranking-db.ts`)

Adicionar uma função nova:

```ts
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
  last_sync_semestral: string | null; // ISO date
  last_sync_mensal: string | null;
}

export async function getProfitMonitorData(): Promise<ProfitMonitorData>;
```

A função:
1. Descobre `MAX(date) AS d_sem` para `ranking_type='semestral'` e `MAX(date) AS d_men` para `ranking_type='mensal'`.
2. Pra cada combinação (player_id, ranking_type, buyin_class) na data mais recente, extrai o `Profit` do JSON.
3. Agrega num só objeto por player_id com 6 valores numéricos (semestral.LOW, .MEDIUM, .HIGH, mensal.LOW, .MEDIUM, .HIGH).
4. JOIN com `players` pra trazer `name` e `nickname`.
5. Retorna a lista (todos os jogadores que aparecem em pelo menos um dos rankings) + as duas datas de sync.

**Extração do profit em SQL** (subquery pra cada row):

```sql
COALESCE(
  (SELECT (s->>'$')::numeric
   FROM jsonb_array_elements(
     (raw_stats::jsonb)->'Response'->'PlayerResponse'->'PlayerView'->'PlayerGroup'->'Statistics'->'Statistic'
   ) s
   WHERE s->>'@id' = 'Profit'
   LIMIT 1),
  0
)
```

Casos edge:
- `raw_stats` ausente / `Statistic` array com `Profit` ausente / valor não-numérico → vira `0`.
- Jogador que tem só semestral, sem mensal (ou vice-versa) → entra na lista; o lado faltante vira `{LOW:0, MEDIUM:0, HIGH:0}`.

### Client component (`ProfitMonitor.tsx`)

Estado:
- `classes: Set<"LOW"|"MEDIUM"|"HIGH">` — default = `{LOW, MEDIUM, HIGH}` (todas marcadas).
- `low1k: number` (default 500), `high1k: number` (default 1000).
- `low10k: number` (default 7000), `high10k: number` (default 10000).
- `search: string`.

Render:
- Header com título, subtítulo e datas de sync.
- Toolbar com:
  - Input de busca (filtra por `name` ou `nickname`).
  - Multi-select de classes (3 checkboxes inline).
  - 4 inputs numéricos: "1k: de [500] a [1000]", "10k: de [7000] a [10000]".
- 3 KPI cards no topo (resumo da lista filtrada):
  - "Em alcance de 1k"
  - "Em alcance de 10k"
  - "Acima de 10k"
- Grid 2 colunas (`md:grid-cols-2`) com:
  - **Coluna esquerda: "Próximos de USD 1k"** — tabela com `name, nickname, profit_semestral, profit_mensal, faltam_para_1k`. Ordenação default: `faltam_para_1k ASC`.
  - **Coluna direita: "Próximos de USD 10k"** — tabela com `name, nickname, profit_semestral, profit_mensal, faltam_para_10k`. Default: `faltam_para_10k ASC`.

Lógica de cálculo:
- `profit_semestral(row) = sum(row.semestral[c] for c in classes_ativas)`
- `profit_mensal(row) = sum(row.mensal[c] for c in classes_ativas)`
- "Próximo de 1k" se `low1k <= profit_semestral <= high1k`.
- "Próximo de 10k" se `low10k <= profit_semestral <= high10k`.
- `faltam_para_1k = 1000 - profit_semestral` (mostrar com prefixo USD; max 0).
- `faltam_para_10k = 10000 - profit_semestral`.

Aplica também o filtro de busca por `name`/`nickname`.

### Performance
- Payload: 591 jogadores × ~8 fields ≈ 30-50 KB JSON. Trivial.
- Recálculo client-side quando filtro muda: O(N) sobre 591 itens — instantâneo.
- Query SQL roda uma vez no pageload, deve completar em <1s (provado no probe).

## Tratamento de erros
- DB inacessível → server component captura erro e renderiza um Card vermelho ("Erro ao carregar dados do Ranking").
- Sem dados (nenhum ranking sincronizado) → estado vazio com mensagem "Nenhum sync de rankings encontrado".
- Jogador sem nome/nickname → fallback "Sem nome".

## O que NÃO está no escopo (V1)

- Marcar jogadores como "atendido" / "parabenizado" (write back).
- Notas/comentários por jogador.
- Link direto pro WhatsApp (já existe `/messages`, mas não wireado aqui).
- Histórico de evolução de profit (gráfico, sparkline).
- Outras milestones além de 1k/10k (5k, 25k, 100k).
- Filtro por turma, idade, plano.
- Exportar CSV.
- Notificações automáticas quando alguém bate milestone.

## Arquivos afetados

**Novos:**
- `src/app/(dashboard)/gestao-profit/page.tsx` (server component)
- `src/app/(dashboard)/gestao-profit/ProfitMonitor.tsx` (client component)

**Modificados:**
- `src/lib/ranking-db.ts` — adicionar `getProfitMonitorData` + tipos.
- `src/components/layout/sidebar.tsx` — adicionar item "Gestão de Profit".

**Sem mudança:**
- Banco do Ranking (só leitura).
- Tabela `rankings` (consumida).
- Tabela `players` (JOIN).
