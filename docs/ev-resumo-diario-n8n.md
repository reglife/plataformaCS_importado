# EV → resumo diário: configuração no n8n

Após o EV gerar o resumo do dia, gravar na tabela `aluno_resumo_diario` (Supabase,
mesma conexão Postgres que já atualiza a `aluno`). Resumo diário rolante: sobrescreve
a linha do dia.

## Resolver o aluno_id
O EV já identifica o aluno (por whatsapp/curseduca_id) pra atualizar a `aluno`. Reusar
esse `aluno.id` (uuid). Se não existir linha em `aluno`, não gravar resumo.

## Fuso horário
O `dia` deve ser o dia em America/São_Paulo. Se o Postgres estiver em UTC, calcular no
n8n e passar como parâmetro em vez de `current_date`:
`{{ $now.setZone('America/Sao_Paulo').toFormat('yyyy-MM-dd') }}`

## SQL (node Postgres)
```sql
insert into aluno_resumo_diario (aluno_id, dia, resumo, sentimento, assunto, qtd_mensagens)
values ($1, $2, $3, $4, $5, $6)
on conflict (aluno_id, dia) do update
  set resumo = excluded.resumo,
      sentimento = excluded.sentimento,
      assunto = excluded.assunto,
      qtd_mensagens = excluded.qtd_mensagens,
      updated_at = now();
```
Parâmetros: `$1` aluno_id (uuid), `$2` dia (date), `$3` resumo (text),
`$4` sentimento (`ok`|`atencao`|`risco`), `$5` assunto (text), `$6` qtd_mensagens (int).

## Prompt do EV (saída esperada)
O EV deve produzir um JSON:
- `resumo`: parágrafo curto do que rolou no dia.
- `sentimento`: `ok` | `atencao` | `risco`.
- `assunto`: tema principal (ex.: "dúvida sobre spots").
- `qtd_mensagens`: nº de mensagens do dia (opcional).

## Como aparece na ficha
A ficha do aluno (`/students/[id]`, aba **Histórico**) lê essa tabela e mostra a seção
**"Conversas com o EV"**: por dia, a data, um badge de sentimento (OK / Atenção / Risco)
e o assunto + resumo. Mais recente no topo, até 30 dias.
