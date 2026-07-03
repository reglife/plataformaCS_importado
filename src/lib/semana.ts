// Matemática de semana ISO (segunda → domingo), fuso America/São_Paulo.
// A `ev_checkins.semana` é chave ISO no formato "YYYY-Www" (ex.: "2026-W27"), então a
// navegação da /disparos-ia usa essa mesma chave. Datas de calendário circulam como
// "YYYY-MM-DD" (string); a aritmética usa Date em espaço UTC só pra calcular offsets —
// nunca depende do fuso do servidor.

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

// ==================== Semana ISO ====================

/** Ano e número da semana ISO que contém `dia` ("YYYY-MM-DD"). */
function isoWeekParts(dia: string): { year: number; week: number } {
  const d = parseUTC(dia);
  // Move pra quinta-feira desta semana ISO: a quinta define o ano ISO.
  const dow = d.getUTCDay() || 7; // 1=segunda ... 7=domingo
  d.setUTCDate(d.getUTCDate() + 4 - dow);
  const year = d.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return { year, week };
}

/** Chave ISO ("YYYY-Www") da semana que contém `dia`. */
export function isoWeekKey(dia: string): string {
  const { year, week } = isoWeekParts(dia);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Semana ISO atual, baseada na data de São Paulo. */
export function semanaIsoAtual(): string {
  return isoWeekKey(hojeEmSaoPaulo());
}

function parseIsoWeekKey(key: string): { year: number; week: number } {
  const m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!m) return isoWeekParts(hojeEmSaoPaulo());
  return { year: Number(m[1]), week: Number(m[2]) };
}

/** Segunda-feira ("YYYY-MM-DD") de uma semana ISO. */
function isoWeekMonday(key: string): string {
  const { year, week } = parseIsoWeekKey(key);
  // A semana ISO 1 é a que contém 4 de janeiro.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Dow - 1));
  week1Monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  return fmtUTC(week1Monday);
}

/** Intervalo (segunda/domingo, "YYYY-MM-DD") de uma semana ISO. */
export function intervaloIsoWeek(key: string): { inicio: string; fim: string } {
  const inicio = isoWeekMonday(key);
  return { inicio, fim: addDias(inicio, 6) };
}

export function isoWeekAnterior(key: string): string {
  return isoWeekKey(addDias(isoWeekMonday(key), -7));
}

export function isoWeekSeguinte(key: string): string {
  return isoWeekKey(addDias(isoWeekMonday(key), 7));
}

/** Rótulo pt-BR do intervalo, ex.: "29 jun – 5 jul". */
export function rotuloSemana(inicio: string, fim: string): string {
  const [, mi, di] = inicio.split("-").map(Number);
  const [, mf, df] = fim.split("-").map(Number);
  return `${di} ${MESES_PT[mi - 1]} – ${df} ${MESES_PT[mf - 1]}`;
}

/** Rótulo pt-BR de uma semana ISO, ex.: "29 jun – 5 jul". */
export function rotuloIsoWeek(key: string): string {
  const { inicio, fim } = intervaloIsoWeek(key);
  return rotuloSemana(inicio, fim);
}
