/**
 * Probe SharkScope para descobrir endpoint que lista membros de um playergroup.
 * Apenas requests GET. Tenta 3 caminhos comuns.
 *
 * Uso: npx tsx scripts/probe-sharkscope-members.ts <NOME-PLAYERGROUP-EXISTENTE>
 *
 * Exemplo: npx tsx scripts/probe-sharkscope-members.ts RegLife-COM
 */
import { config } from "dotenv";
config();

const BASE = "https://www.sharkscope.com/api/iduy/playergroups";
const username = process.env.SHARKSCOPE_USERNAME || "";
const password = process.env.SHARKSCOPE_PASSWORD || "";

if (!username || !password) {
  console.error("Defina SHARKSCOPE_USERNAME e SHARKSCOPE_PASSWORD no .env");
  process.exit(1);
}

const pg = process.argv[2];
if (!pg) {
  console.error("Uso: npx tsx scripts/probe-sharkscope-members.ts <playergroup>");
  process.exit(1);
}

const auth = `Username=${encodeURIComponent(username)}&Password=${encodeURIComponent(password)}`;
const pgEnc = encodeURIComponent(pg);

const candidates = [
  `${BASE}/${pgEnc}?${auth}`,
  `${BASE}/${pgEnc}/members?${auth}`,
  `${BASE}/${pgEnc}/Members?${auth}`,
];

async function probe(url: string) {
  console.log("\n---");
  console.log("GET", url.replace(/Password=[^&]+/, "Password=***"));
  try {
    const res = await fetch(url);
    const ct = res.headers.get("content-type") || "";
    console.log("  status:", res.status, res.statusText);
    console.log("  content-type:", ct);
    const text = await res.text();
    console.log("  body (first 800 chars):");
    console.log(text.slice(0, 800));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("  ERROR:", msg);
  }
}

async function main() {
  for (const url of candidates) {
    await probe(url);
  }
}

main();
