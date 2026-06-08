import { addNickToPlayergroup } from "@/services/sharkscope";

export const SITE_MAPPING: Record<string, string> = {
  GGPoker: "GGNetwork",
  "Chico Network": "Chico",
  Winamax: "Winamax.fr",
  "PokerStars ES": "PokerStars(FR-ES-PT)",
  "888poker": "888Poker",
  PokerStars: "PokerStars",
  PartyPoker: "PartyPoker",
  iPoker: "iPoker",
  WPN: "WPN",
};

const MAX_ROWS = 1000;

export interface SuccessRow {
  grupo: string;
  site: string;
  nick: string;
}

export interface ErrorRow extends SuccessRow {
  nome_jogador: string;
  erro: string;
}

export interface PlayerGroup {
  nome_jogador: string;
  playergroup: string;
  nicks: { site: string; nick: string }[];
}

export interface SkippedGroup {
  playergroup: string;
  nome_jogador: string;
}

export interface ProcessResult {
  sucessos: SuccessRow[];
  erros: ErrorRow[];
  playergroups: PlayerGroup[];
  skipped: SkippedGroup[];
  truncated: boolean;
}

export interface ProcessOptions {
  /**
   * Conjunto de nicknames de playergroups que ja existem no banco.
   * Linhas cujo playergroup esta neste set sao puladas (nao chamam SharkScope
   * e nao entram em `playergroups`) e adicionadas em `skipped`.
   */
  existingPlayergroups?: Set<string>;
}

export interface SingleSuccessRow {
  grupo: string;
  site: string;
  nick: string;
}

export interface SingleErrorRow extends SingleSuccessRow {
  erro: string;
}

export interface SingleResult {
  sucessos: SingleSuccessRow[];
  erros: SingleErrorRow[];
  nicks_unicos: number;
  truncated: boolean;
}

const MAX_ROWS_SINGLE = 5000;

export interface BatchSuccessRow {
  playergroup: string;
  site: string;
  nick: string;
}

export interface BatchErrorRow extends BatchSuccessRow {
  erro: string;
}

export interface BatchResult {
  sucessos: BatchSuccessRow[];
  erros: BatchErrorRow[];
  total_playergroups: number;
  total_nicks_unicos: number;
  truncated: boolean;
}

const MAX_ROWS_BATCH = 5000;

interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

function detectSeparator(firstLine: string): string {
  const semis = (firstLine.match(/;/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  return semis > commas ? ";" : ",";
}

function parseCsvLine(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

export function parseCsv(text: string): ParsedCsv {
  // strip BOM
  const normalized = text.replace(/^﻿/, "");
  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l)
    .filter((l, idx, arr) => !(idx === arr.length - 1 && l.trim() === ""));

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const sep = detectSeparator(lines[0]);
  const headers = parseCsvLine(lines[0], sep);
  const rows = lines.slice(1).map((l) => parseCsvLine(l, sep));
  return { headers, rows };
}

function isBlank(v: string | undefined): boolean {
  if (v === undefined) return true;
  const s = v.trim().toLowerCase();
  return s === "" || s === "0" || s === "nan";
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Faz parsing do CSV e retorna apenas os nomes dos playergroups (`<Prefixo><suffix>`)
 * que apareceriam no resultado. Usado para consulta de duplicatas no banco antes
 * de chamar SharkScope. Nao chama nada externo.
 */
export function extractCandidatePlayergroups(
  csvText: string,
  suffix: string
): string[] {
  const parsed = parseCsv(csvText);
  if (parsed.headers.length < 3) return [];

  let rows = parsed.rows;
  if (rows.length > MAX_ROWS) rows = rows.slice(0, MAX_ROWS);

  const set = new Set<string>();
  for (const row of rows) {
    const prefixo = (row[1] ?? "").trim();
    if (isBlank(prefixo)) continue;
    set.add(`${prefixo}${suffix}`);
  }
  return Array.from(set);
}

export async function processPlayergroups(
  csvText: string,
  suffix: string,
  options: ProcessOptions = {}
): Promise<ProcessResult> {
  const parsed = parseCsv(csvText);

  if (parsed.headers.length < 3) {
    throw new Error(
      "CSV invalido: precisa de pelo menos 3 colunas (Jogador, Prefixo, e ao menos 1 site)."
    );
  }

  const siteHeaders = parsed.headers.slice(2);
  let rows = parsed.rows;
  let truncated = false;
  if (rows.length > MAX_ROWS) {
    rows = rows.slice(0, MAX_ROWS);
    truncated = true;
  }

  const existing = options.existingPlayergroups ?? new Set<string>();
  const sucessos: SuccessRow[] = [];
  const erros: ErrorRow[] = [];
  const groups = new Map<string, PlayerGroup>();
  const skippedMap = new Map<string, SkippedGroup>();

  for (let i = 0; i < rows.length; i += 1) {
    if (i % 10 === 0) await sleep(10);

    const row = rows[i];
    const nome = (row[0] ?? "").trim();
    const prefixo = (row[1] ?? "").trim();

    if (isBlank(prefixo)) continue;

    const playergroup = `${prefixo}${suffix}`;

    if (existing.has(playergroup)) {
      if (!skippedMap.has(playergroup)) {
        skippedMap.set(playergroup, { playergroup, nome_jogador: nome });
      }
      continue;
    }

    if (!groups.has(playergroup)) {
      groups.set(playergroup, {
        nome_jogador: nome,
        playergroup,
        nicks: [],
      });
    }
    const group = groups.get(playergroup)!;

    for (let c = 0; c < siteHeaders.length; c += 1) {
      const siteOriginal = siteHeaders[c];
      const nick = (row[c + 2] ?? "").trim();
      if (isBlank(nick)) continue;

      const siteMapped = SITE_MAPPING[siteOriginal] ?? siteOriginal;
      const result = await addNickToPlayergroup(playergroup, siteMapped, nick);

      if (result.success) {
        sucessos.push({ grupo: playergroup, site: siteMapped, nick });
        group.nicks.push({ site: siteMapped, nick });
      } else {
        erros.push({
          grupo: playergroup,
          site: siteMapped,
          nick,
          nome_jogador: nome,
          erro: result.message,
        });
      }
    }
  }

  return {
    sucessos,
    erros,
    playergroups: Array.from(groups.values()),
    skipped: Array.from(skippedMap.values()),
    truncated,
  };
}

export function generateCsv<T extends object>(
  rows: T[],
  columns: (keyof T)[]
): string {
  const escape = (val: string) => {
    if (val == null) return "";
    const needsQuote = /[",\n\r;]/.test(val);
    const escaped = val.replace(/"/g, '""');
    return needsQuote ? `"${escaped}"` : escaped;
  };

  const header = columns.map((c) => escape(String(c))).join(",");
  const body = rows
    .map((r) =>
      columns
        .map((c) => escape(String(r[c] ?? "")))
        .join(",")
    )
    .join("\n");

  return body ? `${header}\n${body}\n` : `${header}\n`;
}

/**
 * Adiciona em UM ÚNICO playergroup todos os nicks de todas as linhas do CSV.
 * Ignora as colunas 0 (Jogador) e 1 (Prefixo). Dedup interno: o mesmo par
 * `site|nick` aparecendo várias vezes só gera uma chamada à SharkScope.
 *
 * Não consulta nem persiste no banco do Ranking — toca apenas a SharkScope.
 */
export async function processSinglePlayergroup(
  csvText: string,
  playergroupName: string
): Promise<SingleResult> {
  const parsed = parseCsv(csvText);

  if (parsed.headers.length < 3) {
    throw new Error(
      "CSV invalido: precisa de pelo menos 3 colunas (Jogador, Prefixo, e ao menos 1 site)."
    );
  }

  const siteHeaders = parsed.headers.slice(2);
  let rows = parsed.rows;
  let truncated = false;
  if (rows.length > MAX_ROWS_SINGLE) {
    rows = rows.slice(0, MAX_ROWS_SINGLE);
    truncated = true;
  }

  const seen = new Set<string>();
  const sucessos: SingleSuccessRow[] = [];
  const erros: SingleErrorRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    if (i % 10 === 0) await sleep(10);

    const row = rows[i];
    for (let c = 0; c < siteHeaders.length; c += 1) {
      const siteOriginal = siteHeaders[c];
      const nick = (row[c + 2] ?? "").trim();
      if (isBlank(nick)) continue;

      const siteMapped = SITE_MAPPING[siteOriginal] ?? siteOriginal;
      const key = `${siteMapped}|${nick}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const result = await addNickToPlayergroup(playergroupName, siteMapped, nick);

      if (result.success) {
        sucessos.push({ grupo: playergroupName, site: siteMapped, nick });
      } else {
        erros.push({
          grupo: playergroupName,
          site: siteMapped,
          nick,
          erro: result.message,
        });
      }
    }
  }

  return {
    sucessos,
    erros,
    nicks_unicos: seen.size,
    truncated,
  };
}

/**
 * Processa CSV onde cada linha eh um playergroup pronto:
 *   PlayerGroup, GGPoker, PokerStars, 888poker, Winamax, ...
 * Col 0 = nome final do playergroup. Demais = sites.
 *
 * Dedup por (playergroup, site, nick). Sem persistencia no banco do Ranking.
 */
export async function processBatchPlayergroups(
  csvText: string
): Promise<BatchResult> {
  const parsed = parseCsv(csvText);
  if (parsed.headers.length < 2) {
    throw new Error(
      "CSV invalido: precisa de pelo menos 2 colunas (PlayerGroup + ao menos 1 site)."
    );
  }

  const siteHeaders = parsed.headers.slice(1);
  let rows = parsed.rows;
  let truncated = false;
  if (rows.length > MAX_ROWS_BATCH) {
    rows = rows.slice(0, MAX_ROWS_BATCH);
    truncated = true;
  }

  const seen = new Set<string>();
  const playergroups = new Set<string>();
  const sucessos: BatchSuccessRow[] = [];
  const erros: BatchErrorRow[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    if (i % 10 === 0) await sleep(10);
    const row = rows[i];
    const playergroup = (row[0] ?? "").trim();
    if (isBlank(playergroup)) continue;

    let anyCell = false;
    for (let c = 0; c < siteHeaders.length; c += 1) {
      const siteOriginal = siteHeaders[c];
      const nick = (row[c + 1] ?? "").trim();
      if (isBlank(nick)) continue;
      anyCell = true;

      const siteMapped = SITE_MAPPING[siteOriginal] ?? siteOriginal;
      const key = `${playergroup}|${siteMapped}|${nick}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const result = await addNickToPlayergroup(playergroup, siteMapped, nick);
      if (result.success) {
        sucessos.push({ playergroup, site: siteMapped, nick });
      } else {
        erros.push({
          playergroup,
          site: siteMapped,
          nick,
          erro: result.message,
        });
      }
    }
    if (anyCell) playergroups.add(playergroup);
  }

  return {
    sucessos,
    erros,
    total_playergroups: playergroups.size,
    total_nicks_unicos: seen.size,
    truncated,
  };
}
