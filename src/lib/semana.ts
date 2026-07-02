// Matemática de semana: segunda (início) → domingo (fim), fuso America/São_Paulo.
// Datas circulam como "YYYY-MM-DD" (string), consistente com `dia::text` da tabela.
// A aritmética usa Date em espaço UTC só pra calcular dia-da-semana/offset — nunca
// depende do fuso do servidor, porque a data de calendário já vem como string.

const MESES_PT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function parseUTC(dia: string): Date {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Soma `n` dias (pode ser negativo) a uma data "YYYY-MM-DD". */
export function addDias(dia: string, n: number): string {
  const d = parseUTC(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return fmtUTC(d);
}

/** Data de hoje no fuso America/São_Paulo, como "YYYY-MM-DD". */
export function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Segunda-feira (início) da semana que contém `dia`. */
export function segundaDaSemana(dia: string): string {
  const d = parseUTC(dia);
  const dow = d.getUTCDay(); // 0=domingo, 1=segunda, ... 6=sábado
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDias(dia, offset);
}

/** Semana atual (key = segunda), baseada na data de São Paulo. */
export function semanaAtualKey(): string {
  return segundaDaSemana(hojeEmSaoPaulo());
}

/**
 * Resolve a semana a partir de um key (ou qualquer dia). Se `key` for undefined,
 * usa a semana atual. `inicio` = segunda, `fim` = domingo.
 */
export function resolverSemana(key?: string): {
  key: string;
  inicio: string;
  fim: string;
} {
  const inicio = key ? segundaDaSemana(key) : semanaAtualKey();
  return { key: inicio, inicio, fim: addDias(inicio, 6) };
}

export function semanaAnterior(key: string): string {
  return addDias(segundaDaSemana(key), -7);
}

export function semanaSeguinte(key: string): string {
  return addDias(segundaDaSemana(key), 7);
}

/** Rótulo pt-BR do intervalo, ex.: "29 jun – 5 jul". */
export function rotuloSemana(inicio: string, fim: string): string {
  const [, mi, di] = inicio.split("-").map(Number);
  const [, mf, df] = fim.split("-").map(Number);
  return `${di} ${MESES_PT[mi - 1]} – ${df} ${MESES_PT[mf - 1]}`;
}
