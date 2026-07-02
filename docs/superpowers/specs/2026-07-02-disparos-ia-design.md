# Disparos da IA — página semanal agregada

**Data:** 2026-07-02
**Status:** Aprovado (design)

## Problema

Hoje o EV (assistente de WhatsApp no n8n) conversa com os alunos e grava um
**resumo diário** por aluno na `aluno_resumo_diario` (Supabase). Esse resumo já
aparece **por aluno** na ficha individual (`/students/[id]`, aba Histórico → seção
"Conversas com o EV").

Falta uma **visão de conjunto**: uma página onde a CS acompanha, semana a semana,
os disparos/conversas que a IA fez com **todos** os alunos — e navega o histórico
de semanas passadas (o "arquivo").

## Decisões de design

| Tema | Decisão |
|---|---|
| Tipo de página | **Nova, agregada** (todos os alunos), não a ficha individual (que já existe). |
| Nome / menu | **"Disparos da IA"** (evita confundir com a ficha individual em "Alunos"). |
| Rota | **`/disparos-ia`** (top-level). Nested em `/students/*` acenderia dois itens do menu, porque a sidebar marca ativo por `pathname.startsWith(href)`. |
| Fonte de dados | `aluno_resumo_diario` (Supabase/ranking DB), lida via `withRankingClient`. |
| Granularidade da linha | **1 linha por (aluno, semana)**, agregada. Expande pra ver o detalhe diário. |
| Navegação/arquivo | **Seletor de semana** (‹ semana ›) via query param na URL. Sem estado no banco. |
| Semana | **Segunda → domingo**, fuso **America/São_Paulo**. Default = semana atual. |
| Link p/ ficha | Cada linha **linka pra `/students/[id]`** (lookup em lote no Prisma por `curseduca_id`). |
| Padrão de fetch | **Server Component** lendo o ranking-db direto (mesmo padrão da ficha de detalhe). |

### Por que não as alternativas
- **Página client + API route** (como `/students`): traria filtro client-side ao vivo, mas a navegação por semana já é resolvida de graça pela URL num server component. Menos JS. Fica pra depois se precisar de busca ao vivo.
- **Agregar por (aluno, semana) só em SQL**: perderia o detalhe diário pra expansão. Buscar as linhas diárias da semana e agregar em JS dá o resumo **e** o detalhe numa passada só.
- **Ação de "arquivar" com estado no banco**: mais peças (tabela/coluna nova). Navegar pra qualquer semana passada já é o arquivo.

## Arquitetura

Dois bancos (contexto existente):
- **Supabase (ranking DB)**: `aluno`, `aluno_resumo_diario`. Lido via `@/lib/aluno-db` (`withRankingClient`).
- **Postgres local (Prisma)**: `Student`. Usado só pra resolver `curseduca_id → Student.id` e montar o link da ficha.

A `aluno_resumo_diario` **já existe** (tabela + índice + `getAlunoResumosDiarios`, do trabalho
anterior). Esta página **só lê**; não altera schema nem escreve nada.

Fluxo do server component (`/disparos-ia`):
1. Resolve a semana a partir de `searchParams.semana` (ou semana atual se ausente) → `[inicio, fim]`.
2. `getResumosDaSemana(inicio, fim)` → linhas diárias da semana, com `nome`/`curseduca_id` do aluno.
3. Agrega em JS por `aluno_id` → uma linha por aluno (sentimento pior, dias ativos, total msgs, assuntos, + linhas diárias).
4. Lookup em lote no Prisma (`curseduca_id in [...]`) → mapa `curseduca_id → student.id` pro link.
5. Renderiza cabeçalho (seletor + números-resumo) + tabela de alunos (linhas expansíveis).

## 1. Utilitário de semana — `src/lib/semana.ts` (novo)

Funções puras, testáveis, sem I/O. Fuso fixo America/São_Paulo.

```ts
// Chave de semana no formato "YYYY-MM-DD" = a segunda-feira (início) daquela semana.
export function semanaAtualKey(): string
// Dado um key (segunda) ou undefined, retorna { inicio: "YYYY-MM-DD", fim: "YYYY-MM-DD", key }.
// inicio = segunda, fim = domingo. Aceita qualquer data e "normaliza" pra segunda da semana.
export function resolverSemana(key?: string): { key: string; inicio: string; fim: string }
// Navegação: key da semana anterior / seguinte.
export function semanaAnterior(key: string): string
export function semanaSeguinte(key: string): string
// Rótulo pt-BR: "30 jun – 6 jul" (ou "30 jun – 6 jul 2026" quando útil).
export function rotuloSemana(inicio: string, fim: string): string
```

- Datas manipuladas como `YYYY-MM-DD` (string), consistente com `dia::text` da tabela.
- Segunda como início (convenção BR). "Normalizar pra segunda" evita depender de o key vir exato.
- **Cuidado de fuso:** derivar "semana atual" pela data local de São Paulo, não pela do servidor (que pode estar em UTC). Calcular via `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })` (formato ISO) e aritmética de dias sobre a string, sem passar por `Date` em UTC.

## 2. Leitura — `src/lib/aluno-db.ts`

Novo tipo + função. Reusa `AlunoResumoDiario` (já existe) pro detalhe diário.

```ts
export interface ResumoSemanaAluno {
  aluno_id: string;
  nome: string | null;
  curseduca_id: string | null;
  dias: AlunoResumoDiario[];          // linhas diárias da semana, dia asc
}

// Todas as linhas de aluno_resumo_diario no intervalo [inicio, fim], com nome/curseduca do aluno,
// agrupadas por aluno. inicio/fim = "YYYY-MM-DD" (inclusive).
export async function getResumosDaSemana(
  inicio: string,
  fim: string
): Promise<ResumoSemanaAluno[]>
```

SQL:
```sql
select
  r.id, r.aluno_id,
  r.dia::text as dia, r.resumo, r.sentimento, r.assunto, r.qtd_mensagens,
  r.created_at::text as created_at, r.updated_at::text as updated_at,
  a.nome, a.curseduca_id
from aluno_resumo_diario r
join aluno a on a.id = r.aluno_id
where r.dia >= $1 and r.dia <= $2
order by a.nome nulls last, r.dia asc
```
Agrupa por `aluno_id` em JS (mantém `nome`/`curseduca_id` do primeiro; empurra cada linha em `dias`).

## 3. Agregação (na página, JS puro)

Por aluno, a partir de `dias`:
- `sentimentoPior`: máximo por severidade `risco (2) > atencao (1) > ok (0)`.
- `diasAtivos`: `dias.length`.
- `totalMensagens`: soma de `qtd_mensagens ?? 0`.
- `assuntos`: distintos e não-nulos, preservando ordem.

Números-resumo da semana (topo): nº de alunos (linhas), soma de `totalMensagens`,
contagem de alunos com `sentimentoPior === 'risco'` e `=== 'atencao'`.

## 4. Página — `src/app/(dashboard)/disparos-ia/page.tsx` (novo, Server Component)

```ts
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function DisparosIaPage({
  searchParams,
}: { searchParams: Promise<{ semana?: string }> }) { ... }
```
- `const { semana } = await searchParams;` → `resolverSemana(semana)`.
- `getResumosDaSemana(inicio, fim)` → agrega.
- `prisma.student.findMany({ where: { cursEducaId: { in: cursIds } }, select: { id: true, cursEducaId: true } })` → `Map<curseduca_id, studentId>`. Envolver em `.catch(() => [])` (Prisma pode estar fora no dev sem Docker).
- Passa `semana` (key/inicio/fim/rótulo + keys anterior/seguinte) e as linhas pro componente de UI.

**Cabeçalho:**
- Título "Disparos da IA" + subtítulo curto ("Resumos das conversas do EV com os alunos, por semana").
- Seletor: `‹` (Link `?semana=<anterior>`) · rótulo da semana · `›` (Link `?semana=<seguinte>`). O `›` fica desabilitado (sem link) quando a semana é a atual (não navega pro futuro).
- 3 mini-cards: Alunos contatados · Mensagens · Em risco / atenção.

**Tabela (1 linha por aluno):**
- Colunas: Aluno (avatar iniciais + nome) · Sentimento (badge, reusa variantes `success/warning/danger`) · Dias ativos · Mensagens · Assuntos (chips, com "+N" se muitos) · ação (ícone → ficha).
- Linha clicável **expande** os resumos diários (data + badge + assunto + texto), reusando o visual da seção "Conversas com o EV".
- Nome/ícone linka pra `/students/[id]` quando houver `studentId` no mapa; senão, sem link.
- Estado vazio: "Nenhuma conversa do EV nesta semana."

**Expansão:** componente client pequeno (`DisparosRow.tsx`, `"use client"`) com `useState` de aberto/fechado — o resto da página continua server component. Alternativa aceitável: `<details>/<summary>` nativo (sem JS), se o estilo permitir.

## 5. Navegação — `src/components/layout/sidebar.tsx`

Adicionar ao `mainNav`, logo após "Alunos":
```ts
{ href: "/disparos-ia", label: "Disparos da IA", icon: Bot },
```
(`Bot` de `lucide-react`, mesmo ícone da seção "Conversas com o EV".)

## Escopo

**Arquivos:**
1. `src/lib/semana.ts` — utilitário de semana (novo).
2. `src/lib/aluno-db.ts` — `ResumoSemanaAluno` + `getResumosDaSemana`.
3. `src/app/(dashboard)/disparos-ia/page.tsx` — página (server component).
4. `src/app/(dashboard)/disparos-ia/DisparosRow.tsx` — linha expansível (client).
5. `src/components/layout/sidebar.tsx` — item de menu.

**Sem mudança de schema.** A tabela e o índice já existem.

## Fora de escopo (YAGNI)
- Ação de "arquivar" com estado no banco (navegar pra semana passada já é o arquivo).
- Filtro/busca client-side ao vivo (por CSM, por sentimento). Dá pra somar depois.
- Exportar CSV da semana.
- Agregação por CSM/responsável.
- Paginação (a semana já limita naturalmente o volume; só alunos com atividade aparecem).

## Testes / verificação
- `semana.ts`: testes puros — `resolverSemana` normaliza qualquer dia pra segunda; anterior/seguinte cruzam virada de mês/ano; rótulo pt-BR; "semana atual" respeita America/São_Paulo (não vira o dia em UTC).
- `getResumosDaSemana`: inserir linhas de teste em transação com rollback (padrão do repo) cobrindo 2 alunos × vários dias; conferir agrupamento, ordenação (nome, dia asc) e filtro de intervalo (borda inclusiva em `inicio`/`fim`).
- UI: semana com atividade mostra linhas + números-resumo corretos; expandir mostra o detalhe diário; sentimento pior correto (aluno com um dia `risco` fica `risco`); semana vazia mostra estado vazio; `›` desabilitado na semana atual; link da ficha aparece quando há Student e some quando não há.
