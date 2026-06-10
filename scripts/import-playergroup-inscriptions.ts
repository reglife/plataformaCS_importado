import { config } from "dotenv";
config();
import * as XLSX from "xlsx";
import { withRankingClient } from "../src/lib/ranking-db";

const SHEET_NAME = "COM | Inscrição Modo Carreira";

// Colunas (1-indexed na planilha; aqui usamos 0-indexed no array da linha):
// 0 = nome | 1 = email | 2 = playergroup | 12 = commitment | 20 = inscription_at
const COL_NAME = 0;
const COL_EMAIL = 1;
const COL_PLAYERGROUP = 2;
const COL_COMMITMENT = 12;
const COL_INSCRIPTION = 20;

function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  // Excel base date: 1899-12-30 (compensa o bug do ano 1900)
  const ms = (serial - 25569) * 86400 * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function asString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length === 0 ? null : s;
}

function asNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function main() {
  const path = process.argv[2] ?? process.env.INSCRIPTIONS_XLSX_PATH;
  if (!path) {
    console.error(
      "Uso: npx tsx scripts/import-playergroup-inscriptions.ts <caminho.xlsx>"
    );
    process.exit(2);
  }

  console.log(`Lendo: ${path}`);
  const wb = XLSX.readFile(path, { cellDates: false });
  const sheet = wb.Sheets[SHEET_NAME];
  if (!sheet) {
    console.error(`Aba "${SHEET_NAME}" não encontrada. Abas disponíveis:`);
    for (const name of wb.SheetNames) console.error(`  - ${name}`);
    process.exit(1);
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: null,
  });

  let read = 0;
  let skippedNoNickname = 0;
  let skippedNoDate = 0;
  let inserted = 0;
  let updated = 0;
  let keptEarlier = 0;

  await withRankingClient(async (client) => {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row)) continue;
      read++;
      const nickname = asString(row[COL_PLAYERGROUP]);
      if (!nickname) {
        skippedNoNickname++;
        continue;
      }
      const inscriptionSerial = asNumber(row[COL_INSCRIPTION]);
      const inscriptionISO = inscriptionSerial
        ? excelSerialToISO(inscriptionSerial)
        : null;
      if (!inscriptionISO) {
        skippedNoDate++;
        continue;
      }
      const name = asString(row[COL_NAME]);
      const email = asString(row[COL_EMAIL]);
      const commitment = asNumber(row[COL_COMMITMENT]);
      const rawRow = JSON.stringify(row);

      const res = await client.query<{ inserted: boolean }>(
        `INSERT INTO playergroup_inscriptions
           (nickname, name, inscription_at, email, commitment, raw_row, updated_at)
         VALUES ($1, $2, $3::timestamptz, $4, $5, $6::jsonb, now())
         ON CONFLICT (nickname) DO UPDATE
           SET name = EXCLUDED.name,
               inscription_at = EXCLUDED.inscription_at,
               email = EXCLUDED.email,
               commitment = EXCLUDED.commitment,
               raw_row = EXCLUDED.raw_row,
               updated_at = now()
           WHERE EXCLUDED.inscription_at < playergroup_inscriptions.inscription_at
         RETURNING (xmax = 0) AS inserted`,
        [nickname, name, inscriptionISO, email, commitment, rawRow]
      );
      if (res.rows.length === 0) keptEarlier++;
      else if (res.rows[0].inserted) inserted++;
      else updated++;
    }
  });

  console.log("\nResumo:");
  console.log(`  Linhas lidas:           ${read}`);
  console.log(`  Inseridas:              ${inserted}`);
  console.log(`  Atualizadas:            ${updated}`);
  console.log(`  Mantidas (data mais antiga prevaleceu): ${keptEarlier}`);
  console.log(`  Puladas (sem nickname): ${skippedNoNickname}`);
  console.log(`  Puladas (sem data):     ${skippedNoDate}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
