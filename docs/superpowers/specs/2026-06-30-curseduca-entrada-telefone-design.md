# Colunas + Data de 1ª Compra + Telefone — Design

**Data:** 2026-06-30
**Status:** Aprovado (design), pendente plano
**Base de branch:** `feat/curseduca-entrada-telefone` (off `main`).

## Contexto

A lista de Alunos (`/students`) mostra hoje: Aluno · Status · Segmento · Health · Progresso ·
CSM · Acesso · Ações. Segmento/Health/Progresso aparecem uniformes (baixo sinal) e falta o
telefone e a data de entrada do aluno.

Investigação da integração Curseduca (`src/services/curseduca.ts`, `src/app/api/sync/route.ts`):
- **Telefone JÁ é sincronizado**: `syncMember` faz `formatPhone(member.phone)` → `+55...`. O
  endpoint de LISTA `/members` retorna `phone: {countryCode, areaCode, number}` (confirmado ao vivo);
  o de detalhe `/members/email/:email` NÃO retorna phone. Se um aluno está sem telefone, é porque
  o membro não tem phone na Curseduca, foi criado manualmente ("Novo aluno"), ou falta rodar o sync.
- **Data de compra** = `enrollment.boughtAt` (matrícula). Hoje vira `Enrollment.enrolledAt`. Não há
  uma "1ª compra" consolidada por aluno. `Student.enrollmentDate` recebe `member.createdAt` (só na
  criação) — semanticamente "cadastro", não "compra".

## Decisões

1. **Data de entrada** = `min(enrollment.enrolledAt)` por aluno (o `boughtAt` mais antigo = 1ª compra).
2. **Alimenta a régua**: popular `aluno.data_compra` (Supabase) a partir dessa data, só quando vazio.
3. **Telefone**: na ficha (já ligado) **e** nova coluna na lista.
4. **Colunas (Balanceada)**: Aluno · Status · Entrada · Health · Progresso · Telefone · CSM · Acesso ·
   Ações. Sai Segmento.

## Arquitetura

### A. Sync — 1ª compra por aluno + feed da régua
- **Schema Prisma**: novo campo `Student.firstPurchaseAt DateTime? @map("first_purchase_at")`. Migração
  no Postgres local.
- **Sync (novo passo, após Step 2 enrollments)**: para cada aluno, `firstPurchaseAt = min(enrolledAt)`
  das suas matrículas. Implementar via uma query agregada (`prisma.enrollment.groupBy` por `studentId`
  com `_min: { enrolledAt }`) e `updateMany`/loop de update. Roda dentro de `/api/sync`.
- **Feed da régua (novo passo, cross-DB)**: consulta no Postgres os pares `(cursEducaId, firstPurchaseAt)`
  de alunos com `cursEducaId` não nulo e `firstPurchaseAt` não nulo; faz upsert em lote na Supabase
  (`insert into aluno (curseduca_id, data_compra) ... on conflict (curseduca_id) do update set
  data_compra = coalesce(aluno.data_compra, excluded.data_compra)`) — só preenche quando `data_compra`
  está vazio (não sobrescreve o que a Evê/n8n definiu). Usa `withRankingClient`, em batches (ex.: 500).
  Volume: ~milhares de linhas; é um passo pesado mas ocasional (roda no sync manual).

### B. Lista de Alunos — colunas
- **API** `src/app/api/students/route.ts`: incluir `firstPurchaseAt` no retorno (o `phone` já vem no
  objeto completo do `findMany`; garantir que a page o consome).
- **Página** `src/app/(dashboard)/students/page.tsx`: atualizar a `interface Student`, a `<thead>` e as
  linhas para o conjunto Balanceada. Nova coluna **Entrada** (`firstPurchaseAt`, dd/mm/aaaa via um
  formatador de data local ou `date-fns`); nova coluna **Telefone** (link `wa.me` a partir de `phone`).
  Remover a coluna **Segmento** (thead + célula + o `segmentMap` se ficar sem uso).

### C. Ficha — telefone/WhatsApp
- Já implementado: aba Cadastro tem campo Telefone (= `student.phone`), cabeçalho tem botão WhatsApp
  via `waLink(student.phone)`. Melhoria: exibir o telefone também na aba **Visão geral** (uma linha
  "Telefone" com clique-pra-WhatsApp), pra ficar à mão sem abrir Cadastro. `StudentCore` já tem `phone`.

## Componentes / isolamento
- Sync: os dois novos passos são funções isoladas em `route.ts` (`updateFirstPurchase()` e
  `backfillDataCompra()`), chamadas na sequência do POST, cada uma com try/catch que não derruba o sync.
- Lista: mudança contida em `students/page.tsx` + `students/route.ts`.
- Ficha: pequena adição na `VisaoGeralTab`.
- Formatação de data curta reaproveita/estende o padrão existente (a lista já tem `timeAgo`; adicionar
  um `fmtDateShort` local ou usar `date-fns` que já é dependência).

## Erros / edge cases
- Aluno sem matrícula → `firstPurchaseAt` nulo → coluna Entrada mostra "—"; sem feed da régua.
- Aluno sem `cursEducaId` → não entra no feed da régua (não dá pra costurar).
- `data_compra` já preenchido na Supabase → NÃO sobrescreve (coalesce).
- Telefone nulo → célula mostra "—", sem link WhatsApp.
- Sync parcial/erro num passo → try/catch isola, sync continua.

## Verificação
- Postgres local está fora neste ambiente (sem Docker), então migração + sync + colunas não rodam
  end-to-end aqui — validar por `tsc`/`build`. O passo de feed da régua (Supabase) é testável.
- Usuário valida local: `docker compose up -d db`, rodar sync, ver Entrada/Telefone na lista e a régua
  populada na ficha.

## Fora de escopo
- Alterar cálculo de health/segment.
- Coluna de fase na lista (evita join cross-DB em 3.000 linhas).
- Migração pra banco único.
- Popular telefone de alunos manuais (não têm na Curseduca).
