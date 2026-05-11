# Atualiza PlayerGroups — Design

Port da ferramenta Flask `playergroups-reglife` para uma página dentro do RegLife CS (Next.js 16). Permite subir um CSV com jogadores + nicks por site, criar playergroups na SharkScope via API e, opcionalmente, inserir os registros na tabela `players` do Supabase do Ranking.

## Decisões

- **Persistência**: usa o mesmo Supabase do Ranking (separado do banco deste app). Conexão via `pg.Pool` próprio.
- **Credenciais**: via `.env` (`SUPABASE_RANKING_DATABASE_URL`, `SHARKSCOPE_USERNAME`, `SHARKSCOPE_PASSWORD`).
- **Upload**: CSV (UTF-8, separador `,` ou `;` autodetectado). Mesmo layout do Excel original.
- **Navegação**: item top-level no sidebar (`/atualiza-playergroups`, label "PlayerGroups").
- **Visual**: tema dark/neutral do app, não o amarelo do original.
- **Testes**: manuais; lógica pura (formatação de nome, mapeamento de site) pode ganhar testes depois.

## Fluxo

```
[Browser]                    [Next.js API]                [Externos]
   │── POST /upload (csv) ───────▶│                           │
   │                              │── GET SharkScope /api... ─▶ [SharkScope]
   │◀── token + summary + list ───│                           │
   │── GET /download/success ────▶│ (lê /tmp/{token}_*.csv)   │
   │── POST /confirm-insert ─────▶│                           │
   │                              │── INSERT players ─────────▶ [Supabase Ranking]
   │◀── inserted + errors ────────│                           │
```

## Componentes

### UI
- `src/app/(dashboard)/atualiza-playergroups/page.tsx` — client component. Upload area (drag&drop + clique), input de sufixo (default `-COM`), botão processar, painel de loading, cards de stats, lista de playergroups, links de download dos CSVs, painel de confirmação de insert.

### API Routes
- `POST /api/atualiza-playergroups/upload` — multipart `file` + `suffix`. Faz parsing, chama SharkScope, escreve `{token}_sucessos.csv`, `{token}_erros.csv`, `{token}_playergroups.json` em `os.tmpdir()`. Retorna `{ token, total_success, total_errors, playergroups, download_success_url, download_error_url }`.
- `GET /api/atualiza-playergroups/download/[type]?token=...` — serve CSV de `success` ou `error`.
- `POST /api/atualiza-playergroups/confirm-insert?token=...` — abre transação no Supabase Ranking, faz `LOCK TABLE players IN SHARE ROW EXCLUSIVE MODE`, calcula `next_id = MAX(id)+1`, insere, retorna `{ inserted, errors, data }`. Apaga os arquivos do `/tmp`.

### Serviços (server-only)
- `src/services/sharkscope.ts` — `callSharkScopeApi(playergroup, site, nick)`. Timeout 5s. Lê credenciais de `process.env`.
- `src/services/playergroups-csv.ts` — `parseCsv(buffer)`, `processPlayergroups(rows, suffix)`. Aplica `SITE_MAPPING`. Limita a 1000 linhas. Throttling `await sleep(10)` a cada 10 linhas.
- `src/lib/ranking-db.ts` — `pg.Pool` apontando para `SUPABASE_RANKING_DATABASE_URL`. Helpers `getExistingPlayerNames(client)`, `formatPlayerName(fullName, existing)`.
- `src/lib/temp-store.ts` — `saveTokenFiles`, `loadPlayergroupsJson`, `removeTokenFiles` usando `os.tmpdir()` + `crypto.randomUUID()`.

### Sidebar
- Adicionar `{ href: "/atualiza-playergroups", label: "PlayerGroups", icon: Users2 }` (ou similar do lucide) ao `mainNav` em `src/components/layout/sidebar.tsx`.

### Env
Adicionar em `.env` e `.env.example`:
```
SUPABASE_RANKING_DATABASE_URL="postgresql://..."
SHARKSCOPE_USERNAME=""
SHARKSCOPE_PASSWORD=""
```

## Comportamentos idênticos ao original

- Sufixo padrão `-COM`, editável.
- Site mapping:
  - `GGPoker → GGNetwork`
  - `Chico Network → Chico`
  - `Winamax → Winamax.fr`
  - `PokerStars ES → PokerStars(FR-ES-PT)`
  - `888poker → 888Poker`
  - demais: passthrough
- Pula prefixo vazio ou `0`.
- Pula nick vazio, `0` ou `nan`.
- Limite 1000 linhas (corta as excedentes).
- Throttling 10ms a cada 10 linhas.
- `format_player_name`: primeiro + último; se duplicado e tem nome do meio → adiciona inicial; senão → adiciona contador numérico.
- Insert com `LOCK TABLE players IN SHARE ROW EXCLUSIVE MODE`, IDs sequenciais a partir de `MAX(id)+1`.
- Best-effort: erros individuais vão para `errors[]`, não abortam o batch.

## Formato do CSV de entrada

```
Jogador,Prefixo,GGPoker,PokerStars,888poker,Winamax
João Silva,JS,joao_gg,joaopstars,,
Maria Souza,MS,maria_gg,,maria888,maria_winax
```

- Header obrigatório. Primeira coluna = jogador, segunda = prefixo, demais = sites.
- Encoding UTF-8.
- Separador `,` ou `;` autodetectado pela primeira linha.

## Tratamento de erros

- Sem arquivo / extensão != `.csv` → 400.
- CSV malformado (< 3 colunas) → 400 "CSV inválido: faltam colunas obrigatórias".
- SharkScope timeout 5s → linha para `erros[]` com `"Timeout na requisição"`; continua.
- SharkScope HTTP != 200 → linha para `erros[]` com código + 100 chars do body.
- Falha de conexão com Supabase Ranking no confirm-insert → 500.
- Playergroup já existe → pula, vai para `errors[]` da resposta.
- Erro de insert pontual → captura, continua para a próxima linha.
- Token inexistente / arquivo de `/tmp` ausente → 400 "Sessão expirada, refaça o upload".

## Estados da UI

- `idle` — área de upload, botão desabilitado.
- `file-selected` — mostra nome do arquivo, botão habilitado.
- `processing` — spinner.
- `results` — stats + downloads + lista + confirmação.
- `confirming` — botão "Inserindo..." desabilitado.
- `done` — banner de sucesso + erros (se houver).

## Plano de testes (manuais)

1. CSV vazio → 400.
2. CSV com 1 linha válida → 1 playergroup, confirm grava 1 player.
3. Linha com prefixo `0` → ignorada.
4. Nicks vazios → playergroup sem chamadas para esses sites.
5. Nome duplicado no banco → fallback para `<Primeiro> <Inicial>. <Último>` ou `<Nome> 2`.
6. Rodar 2x o mesmo CSV → segunda execução marca todos como "já existe".
7. SharkScope offline → todos vão para erros, processamento não trava.
8. Botões de download → CSVs baixam corretamente.
