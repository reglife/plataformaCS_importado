# Evolução de Profit e Volume desde a Inscrição

**Data:** 2026-06-10
**Página afetada:** `/gestao-profit`
**Status:** Design aprovado para implementação

## Problema

A página `/gestao-profit` hoje mostra apenas o snapshot mais recente (`MAX(date)`) de profit semestral/mensal por jogador. Não permite analisar a **evolução** de cada playergroup do Modo Carreira **a partir da data em que ele se inscreveu** no programa.

As datas de inscrição vivem fora do banco do Ranking — estão na planilha `Modo Carreira | Dados Shark.xlsx`, aba `COM | Inscrição Modo Carreira`, coluna 21.

## Objetivo

Permitir ver, para cada playergroup:

- Profit acumulado desde a data de inscrição
- Volume (torneios jogados) acumulado desde a data de inscrição
- Evolução mês a mês (série temporal)

Filtrável por buyin class (LOW/MEDIUM/HIGH), com transparência sobre a cobertura dos dados (snapshots disponíveis vs esperados).

## Decisões de design

| Decisão | Escolha | Alternativas descartadas |
|---|---|---|
| Métrica "desde inscrição" | Soma dos profits dos snapshots mensais com `date >= inscription_at` | Delta semestral atual-vs-inscrição; lista bruta |
| Fonte das inscrições no app | Script CLI faz import do `.xlsx` para tabela Supabase | Upload pela UI; sync com Google Sheets |
| Encaixe na UI | Toggle de duas abas dentro de `/gestao-profit` | Página separada; coluna extra nas watchlists |
| Métrica de volume | `Count` (torneios) extraído do mesmo JSON | Total apostado; ambos |
| Snapshots ausentes | Mostra mas sinaliza cobertura `X/Y` por badge | Excluir jogadores; silenciar |

## Arquitetura

### 1. Camada de dados

**Nova tabela** no banco Supabase do Ranking (mesmo onde vivem `players` e `rankings`):

```sql
CREATE TABLE playergroup_inscriptions (
  nickname        text PRIMARY KEY,          -- ex: nelson_ribeiro83-COM
  name            text,
  inscription_at  timestamptz NOT NULL,
  email           text,
  commitment      smallint,                  -- col 13 "comprometimento 0-10"
  raw_row         jsonb,                     -- linha bruta da planilha (auditoria)
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_pg_insc_inscription_at ON playergroup_inscriptions(inscription_at);
```

O `nickname` já tem o sufixo `-COM` e bate direto com `players.nickname WHERE network='PlayerGroup'` — sem normalização extra.

### 2. Script de import

`scripts/import-playergroup-inscriptions.ts`:

- Aceita caminho do `.xlsx` via argv ou `INSCRIPTIONS_XLSX_PATH`.
- Lê **apenas a aba** `COM | Inscrição Modo Carreira` (a planilha tem 7 abas; as outras são ignoradas).
- Para cada linha a partir da 2:
  - `nickname` ← col 3 (Playergroup)
  - `name` ← col 1
  - `email` ← col 2
  - `commitment` ← col 13
  - `inscription_at` ← col 21 (serial Excel convertido para ISO)
- Pula linhas sem `nickname` ou sem `inscription_at` (com contagem do motivo).
- `INSERT ... ON CONFLICT (nickname) DO UPDATE` — idempotente.
- No final imprime: linhas lidas / inseridas / atualizadas / puladas (por motivo).

Uso:
```
npx tsx scripts/import-playergroup-inscriptions.ts "<caminho>/Modo Carreira _ Dados Shark.xlsx"
```

### 3. Função `getPlayergroupEvolutionData()`

Nova função em `src/lib/ranking-db.ts`:

```ts
export interface PlayergroupEvolutionRow {
  player_id: number;
  name: string;
  nickname: string;
  inscription_at: string;             // ISO
  profit_since: ProfitBreakdown;      // { LOW, MEDIUM, HIGH }
  entries_since: ProfitBreakdown;     // mesma estrutura, usada pra Count
  last_month_profit: ProfitBreakdown; // snapshot mensal mais recente
  months_covered: number;             // snapshots distintos contados
  months_expected: number;            // meses entre inscrição e último sync mensal
  first_snapshot_after_inscription: string | null;  // detecta caso 1 (gap inicial)
  monthly_series: Array<{
    date: string;
    profit: ProfitBreakdown;
    entries: ProfitBreakdown;
  }>;
}

export interface PlayergroupEvolutionData {
  rows: PlayergroupEvolutionRow[];
  last_sync_mensal: string | null;
}

export async function getPlayergroupEvolutionData(): Promise<PlayergroupEvolutionData>;
```

Lógica:

1. `JOIN playergroup_inscriptions i ON i.nickname = p.nickname`.
2. Pega **todos** os snapshots de `rankings` com `ranking_type='mensal'` e `date >= i.inscription_at::date`.
3. Para cada snapshot, extrai do `raw_stats`:
   - `Profit` (já feito hoje no `getProfitMonitorData`)
   - `Count` (mesmo padrão: `s->>'@id' = 'Count'`)
4. Agrega no Node por jogador:
   - Soma profit e count por `buyin_class` para o total acumulado.
   - Guarda a série mensal ordenada para `monthly_series`.
   - Identifica o snapshot mais recente para `last_month_profit`.
5. Calcula cobertura:
   - `months_covered` = count distinct `date`s presentes.
   - `months_expected` = nº de meses entre `inscription_at` e `last_sync_mensal` (último `MAX(date)` global de mensal).
   - `first_snapshot_after_inscription` = menor `date` ≥ inscrição (`null` se nenhum).

**Nota de aproximação:** o primeiro snapshot mensal após a inscrição cobre os ~30 dias anteriores à sua `date` — pode incluir alguns dias pré-inscrição. É aceitável; a coluna de cobertura sinaliza ao usuário.

### 4. UI

Toggle no topo de `/gestao-profit`:

```
[ Snapshot atual ]  [ Evolução desde inscrição ]
```

- **Tab "Snapshot atual"** = página atual sem mudanças.
- **Tab "Evolução desde inscrição"** = nova interface.

A toolbar (busca, buyin classes) é **compartilhada** — quando o usuário troca a class no toggle, ambas as views respeitam. Os campos de threshold 1k/10k aparecem **só** na tab "Snapshot atual" (não fazem sentido na evolução acumulada).

**Layout da nova tab:**

3 cards no topo:

| Card | Valor |
|---|---|
| Inscritos com dados | nº de playergroups com inscrição cadastrada |
| Profit acumulado | soma de `profit_since` (respeitando classes) |
| Torneios totais | soma de `entries_since` (respeitando classes) |

Tabela única abaixo:

| Aluno | Inscrito em | Profit desde | Torneios | Último mês | Cobertura |
|---|---|---|---|---|---|
| rafael rosa<br>`rosar6431-COM` | 12/03/2025 | $2,840 | 412 | $310 | 8/9 ⚠ |

- Sort clicável por qualquer coluna; default = Profit desde (desc).
- Coluna **Cobertura** mostra `months_covered / months_expected`:
  - badge ⚠ amarelo quando `covered < expected`
  - badge ⚠⚠ vermelho quando `first_snapshot_after_inscription` é > 1 mês depois de `inscription_at` (caso 1: jogador inscrito antes do banco ter dados)
  - tooltip explica
- **Linha clicável** expande inline mostrando:
  - Mini gráfico de linha SVG inline do profit mês a mês (sem lib externa).
  - Tabelinha `mês | profit | torneios`.

### 5. Page-level wiring

`src/app/(dashboard)/gestao-profit/page.tsx`:

- Carrega **ambos** os datasets em paralelo (`Promise.all`):
  - `getProfitMonitorData()` (já existe)
  - `getPlayergroupEvolutionData()` (novo)
- Passa os dois para `<ProfitMonitor>`, junto com erros independentes (cada um pode falhar sem derrubar o outro).

`ProfitMonitor.tsx`:

- Recebe `evolution: PlayergroupEvolutionData | null` e `evolutionError: string | null`.
- Estado `view: 'snapshot' | 'evolution'`.
- Renderiza o toggle e o conteúdo da view ativa.
- Toolbar (busca + buyin classes) extraída para componente filho compartilhado, pra ambas as views consumirem o mesmo estado.

## Tratamento de erros

- Se `playergroup_inscriptions` estiver vazia (script ainda não rodou), a tab "Evolução" exibe estado vazio com instrução: "Rode `scripts/import-playergroup-inscriptions.ts` para popular os dados de inscrição".
- Se a query de evolução falhar (DB ou JSON malformado), a tab "Snapshot atual" continua funcionando; "Evolução" mostra erro inline (mesmo padrão do `loadError` atual).
- Jogadores em `playergroup_inscriptions` que não existem em `players` (`-COM` que ainda não foi consolidado) são simplesmente omitidos da tabela (não causa erro).

## Testes

- **Script import:** rodar contra a planilha real, verificar contagem (deve bater com `SELECT COUNT(*) FROM playergroup_inscriptions`) e idempotência (rodar 2x, contagem igual).
- **Função `getPlayergroupEvolutionData`:** smoke test num script (`scripts/probe-evolution.ts` no padrão dos outros `probe-*`) que imprime 5 jogadores com profit/cobertura.
- **UI:** rodar `npm run dev`, abrir `/gestao-profit`, alternar abas, conferir que toolbar é compartilhada, que sort funciona, que cobertura badge aparece, que linha expandida mostra o gráfico.

## Não incluído (YAGNI)

- Filtros de threshold 1k/10k na tab de evolução — não fazem sentido na lógica acumulada.
- Upload da planilha pela UI — opção descartada na brainstorming (CLI escolhido).
- Métricas adicionais (ROI, AvgStake, etc.) — fora de escopo; adicionar quando solicitado.
- Comparação semestral atual vs semestral na data de inscrição — opção descartada.
- Watchlists "próximos de X" na evolução — semântica diferente, não encaixa.
