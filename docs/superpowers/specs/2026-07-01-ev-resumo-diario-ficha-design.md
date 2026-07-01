# EV → Resumo diário na ficha do aluno

**Data:** 2026-07-01
**Status:** Aprovado (design)

## Problema

O EV (assistente de WhatsApp configurado no n8n) hoje dispara e responde mensagens
para os alunos, mas essas interações não deixam rastro na ficha do aluno
(`/students/[id]`). A CS não tem visibilidade do que o EV conversou com cada aluno.

Queremos que o EV gere um **resumo diário** por aluno e o grave na ficha, com sinais
estruturados (sentimento/risco + assunto) além do texto.

## Decisões de design

| Tema | Decisão |
|---|---|
| Onde armazenar | Tabela nova no **Supabase** (ranking DB, `SUPABASE_RANKING_DATABASE_URL`), onde o EV/n8n já escreve na `aluno` via conexão direta Postgres. |
| Granularidade | **1 linha por `(aluno_id, dia)`** — resumo diário rolante, sobrescrito conforme o dia avança. |
| Conteúdo | Texto do resumo + sinais estruturados: `sentimento` (`ok`/`atencao`/`risco`) e `assunto` principal. |
| Exibição | Nova seção **"Conversas com o EV"** na aba **Histórico** da ficha. |
| Quem escreve | O **EV/n8n** faz upsert direto no Supabase (não passa por API do app). |

### Por que não as alternativas
- **JSONB na própria `aluno`**: ruim de consultar/paginar, cresce sem limite numa linha só, risco de corrida em updates concorrentes.
- **Espelhar no `Touchpoint` (Prisma)**: exigiria sync cross-banco (EV escreve no Supabase → job copia pro Postgres local). Mais peças e lag, sem ganho.

## Arquitetura

Dois bancos (contexto existente):
- **Postgres local (Prisma)**: `Student`, `StudentNote`, `Touchpoint`, `Message`. A aba Histórico já lê `StudentNote` + `Touchpoint` daqui.
- **Supabase (ranking DB)**: `aluno`, `aluno_snapshot_quinzenal`, view `vw_aluno_estado`. A ficha já lê a `aluno` por `curseduca_id` e snapshots por `aluno.id`.

A ficha (`page.tsx`) já conversa com os dois bancos. A nova tabela vive no Supabase e é lida
pelo mesmo caminho dos snapshots (`aluno.id`).

## 1. Tabela `aluno_resumo_diario` (Supabase)

```sql
create table aluno_resumo_diario (
  id             uuid primary key default gen_random_uuid(),
  aluno_id       uuid not null references aluno(id) on delete cascade,
  dia            date not null,
  resumo         text not null,
  sentimento     text not null default 'ok' check (sentimento in ('ok','atencao','risco')),
  assunto        text,
  qtd_mensagens  int  default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (aluno_id, dia)
);
create index idx_aluno_resumo_diario_aluno on aluno_resumo_diario (aluno_id, dia desc);
```

- FK `aluno_id → aluno(id)` com `on delete cascade`.
- Unique `(aluno_id, dia)` é a chave do upsert.
- Criação via script em `scripts/` (o ranking DB **não** é gerenciado por Prisma), seguindo
  o padrão de `scripts/setup-playergroup-inscriptions-table.ts`. Nome:
  `scripts/setup-aluno-resumo-diario-table.ts` (idempotente: `create table if not exists` +
  `create index if not exists`).

## 2. Escrita pelo EV (n8n) — fora deste repo, documentado aqui

O EV já resolve o `aluno` (por `whatsapp`/`curseduca_id`) para atualizar a `aluno`. Reusa
esse `aluno_id`. Como é resumo diário rolante, regenera o resumo do dia inteiro e sobrescreve:

```sql
insert into aluno_resumo_diario (aluno_id, dia, resumo, sentimento, assunto, qtd_mensagens)
values ($1, current_date, $2, $3, $4, $5)
on conflict (aluno_id, dia) do update
  set resumo = excluded.resumo,
      sentimento = excluded.sentimento,
      assunto = excluded.assunto,
      qtd_mensagens = excluded.qtd_mensagens,
      updated_at = now();
```

**Prompt do EV** deve produzir um objeto com:
- `resumo`: parágrafo curto do que rolou no dia com o aluno.
- `sentimento`: um de `ok` | `atencao` | `risco`.
- `assunto`: tema principal (ex.: "dúvida sobre spots", "reclamação de acesso").
- `qtd_mensagens`: nº de mensagens trocadas no dia (opcional).

**Fuso horário:** `current_date` no node Postgres deve refletir America/São_Paulo. Se o
Postgres do Supabase estiver em UTC, calcular o dia no n8n (`{{ $now.setZone('America/Sao_Paulo').toFormat('yyyy-MM-dd') }}`)
e passar como parâmetro em vez de usar `current_date`.

## 3. Leitura na ficha (deste repo)

### 3.1 `src/lib/aluno-db.ts`
- Novo tipo `AlunoResumoDiario`:
  ```ts
  export interface AlunoResumoDiario {
    id: string;
    dia: string;            // date -> ::text
    resumo: string;
    sentimento: "ok" | "atencao" | "risco";
    assunto: string | null;
    qtd_mensagens: number | null;
    created_at: string;
    updated_at: string;
  }
  ```
- Nova função:
  ```ts
  export async function getAlunoResumosDiarios(alunoId: string): Promise<AlunoResumoDiario[]>
  ```
  `select ... from aluno_resumo_diario where aluno_id = $1 order by dia desc limit 30`
  (datas/timestamps com `::text`).

### 3.2 `src/app/(dashboard)/students/[id]/page.tsx`
- Após carregar `aluno`:
  ```ts
  const resumos = aluno ? await getAlunoResumosDiarios(aluno.id).catch(() => []) : [];
  ```
- Passar `resumos` para `HistoricoTab`.

### 3.3 `src/app/(dashboard)/students/[id]/types.ts`
- Adicionar view type `ResumoDiarioView` (ou reusar `AlunoResumoDiario`) para a prop da aba.

### 3.4 `src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx`
- Nova prop `resumos: AlunoResumoDiario[]`.
- Seção **"Conversas com o EV"** em largura cheia, **acima** do grid Notas/Touchpoints.
- Por item: data (`fmtDate`), badge de `sentimento` (ok = neutro/verde, atencao = amarelo,
  risco = vermelho), `assunto` em destaque, e o `resumo`.
- Estado vazio: "Sem conversas com o EV ainda."

## 4. Sinal de risco

O `sentimento` fica salvo por dia e aparece como badge na seção. Um `risco` no resumo do dia
mais recente **pode** subir um alerta discreto no topo da ficha (fase futura).

**Ponto a verificar na implementação:** `aluno.flag_risco` — o `AlunoEstado` expõe `flag_risco`,
mas ele parece ser derivado na `vw_aluno_estado` (não está em `ALUNO_EDITABLE`). Se for coluna
real e gravável, o EV pode alimentá-la quando `sentimento = 'risco'`. Se for derivada, o design
não depende disso: o badge/alerta na ficha já cobre a visibilidade. **Não bloqueia o núcleo.**

## Escopo

**Neste repo:**
1. `scripts/setup-aluno-resumo-diario-table.ts` — cria tabela + índice (idempotente).
2. `src/lib/aluno-db.ts` — tipo + `getAlunoResumosDiarios`.
3. `src/app/(dashboard)/students/[id]/page.tsx` — carregar e passar `resumos`.
4. `src/app/(dashboard)/students/[id]/types.ts` — tipo da prop (se necessário).
5. `src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx` — seção "Conversas com o EV".

**No n8n (usuário configura):** node de upsert com o SQL da seção 2 + ajuste do prompt do EV.

## Fora de escopo (YAGNI)
- Transcrição integral das conversas (só resumo + sinais).
- Alerta/notificação automática pra CS quando `risco` (fase futura).
- Escrita em `aluno.flag_risco` (condicional à verificação; fase futura).
- Paginação além dos 30 dias mais recentes.

## Testes / verificação
- Script de criação: rodar e confirmar tabela + índice + constraint unique (idempotência: rodar 2x sem erro).
- `getAlunoResumosDiarios`: inserir linhas de teste (em transação com rollback, como no diagnóstico do backfill) e conferir ordenação/tipos.
- UI: ficha de um aluno com resumos mostra a seção; ficha sem resumos mostra o estado vazio.
- Upsert do EV: rodar o SQL 2x no mesmo `(aluno_id, dia)` e confirmar que sobrescreve (não duplica).
