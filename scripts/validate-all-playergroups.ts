/**
 * Valida todos os playergroups do banco do Ranking contra a SharkScope
 * e categoriza em 4 grupos:
 *
 *  - OK             : status 200 + success=true + tem PlayerGroup com pelo menos 1 Player,
 *                     E nenhum Player com optedin="false" (= profit acessivel)
 *  - NOT_FOUND      : Error id=105001 (exemplo: acaciojose1976-COM)
 *  - OPT_OUT        : tem PlayerGroup com Players mas pelo menos 1 com optedin="false"
 *                     (exemplo: vivaldoribeiro-COM - "Optar participar" no profit)
 *  - EMPTY          : tem PlayerGroup mas memberCount=0 (sem nicks)
 *  - OTHER          : HTTP != 200, body unparseable, etc.
 *
 * Gera ./validate-report.csv com a categoria de cada playergroup.
 *
 * Uso: npx tsx scripts/validate-all-playergroups.ts
 */
import { config } from "dotenv";
config();
import { writeFile } from "fs/promises";
import { withRankingClient } from "../src/lib/ranking-db";

const BASE = "https://www.sharkscope.com/api/iduy/playergroups";
const CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 15_000;

type Category = "OK" | "NOT_FOUND" | "OPT_OUT" | "EMPTY" | "OTHER";

interface Result {
  nickname: string;
  name: string;
  category: Category;
  member_count: number;
  optouts: number;
  http_status: number;
  detail: string;
}

const username = process.env.SHARKSCOPE_USERNAME || "";
const password = process.env.SHARKSCOPE_PASSWORD || "";

if (!username || !password) {
  console.error("Falta SHARKSCOPE_USERNAME / SHARKSCOPE_PASSWORD no .env");
  process.exit(1);
}

async function fetchOne(nickname: string): Promise<Omit<Result, "name">> {
  const url = new URL(`${BASE}/${encodeURIComponent(nickname)}`);
  url.searchParams.set("Username", username);
  url.searchParams.set("Password", password);

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    const body = await res.text();
    if (res.status !== 200) {
      return {
        nickname,
        category: "OTHER",
        member_count: 0,
        optouts: 0,
        http_status: res.status,
        detail: `HTTP ${res.status}`,
      };
    }
    if (/<Error\s+id="105001"/i.test(body)) {
      return {
        nickname,
        category: "NOT_FOUND",
        member_count: 0,
        optouts: 0,
        http_status: 200,
        detail: "Player group not found",
      };
    }
    if (/success="false"/i.test(body)) {
      const errMatch = body.match(/<Error[^>]*>([^<]+)<\/Error>/i);
      return {
        nickname,
        category: "OTHER",
        member_count: 0,
        optouts: 0,
        http_status: 200,
        detail: errMatch ? errMatch[1] : "success=false",
      };
    }
    const pgMatch = body.match(/<PlayerGroup\b[^>]*memberCount="(\d+)"/);
    if (!pgMatch) {
      return {
        nickname,
        category: "OTHER",
        member_count: 0,
        optouts: 0,
        http_status: 200,
        detail: "no PlayerGroup tag",
      };
    }
    const memberCount = Number(pgMatch[1]);

    // Conta quantos Players tem optedin="false"
    const playerRe = /<Player\b([^>]*?)\/?>/g;
    let m: RegExpExecArray | null;
    let totalPlayers = 0;
    let optouts = 0;
    while ((m = playerRe.exec(body)) !== null) {
      totalPlayers += 1;
      if (/\boptedin="false"/i.test(m[1])) optouts += 1;
    }

    if (memberCount === 0 || totalPlayers === 0) {
      return {
        nickname,
        category: "EMPTY",
        member_count: memberCount,
        optouts: 0,
        http_status: 200,
        detail: "PlayerGroup sem Players",
      };
    }

    if (optouts > 0) {
      return {
        nickname,
        category: "OPT_OUT",
        member_count: memberCount,
        optouts,
        http_status: 200,
        detail: `${optouts}/${totalPlayers} players com optedin=false`,
      };
    }

    return {
      nickname,
      category: "OK",
      member_count: memberCount,
      optouts: 0,
      http_status: 200,
      detail: `${totalPlayers} players, todos opted-in`,
    };
  } catch (err) {
    return {
      nickname,
      category: "OTHER",
      member_count: 0,
      optouts: 0,
      http_status: 0,
      detail:
        err instanceof Error && err.name === "AbortError"
          ? "Timeout"
          : err instanceof Error
            ? err.message
            : String(err),
    };
  } finally {
    clearTimeout(t);
  }
}

function escapeCsv(s: string): string {
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function main() {
  const playergroups = await withRankingClient(async (c) => {
    const r = await c.query<{ nickname: string; name: string }>(
      "SELECT nickname, name FROM players WHERE network = 'PlayerGroup' ORDER BY name"
    );
    return r.rows;
  });
  console.log(`Total playergroups no banco: ${playergroups.length}`);

  const results: Result[] = [];
  const startedAt = Date.now();
  let done = 0;
  for (let i = 0; i < playergroups.length; i += CONCURRENCY) {
    const batch = playergroups.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(async (pg) => {
        const r = await fetchOne(pg.nickname);
        return { ...r, name: pg.name };
      })
    );
    results.push(...batchResults);
    done += batchResults.length;
    if (done % 160 === 0 || done === playergroups.length) {
      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0);
      console.log(`  progresso: ${done}/${playergroups.length} - ${elapsed}s`);
    }
  }

  const counts = { OK: 0, NOT_FOUND: 0, OPT_OUT: 0, EMPTY: 0, OTHER: 0 };
  for (const r of results) counts[r.category] += 1;

  console.log("\n========== RESUMO ==========");
  console.log(`Total processados: ${results.length}`);
  console.log(`OK (todos os players opted-in): ${counts.OK}`);
  console.log(`OPT_OUT (>=1 player com optedin=false, como vivaldoribeiro): ${counts.OPT_OUT}`);
  console.log(`NOT_FOUND (Error 105001, como acaciojose1976): ${counts.NOT_FOUND}`);
  console.log(`EMPTY (PlayerGroup sem nicks): ${counts.EMPTY}`);
  console.log(`OTHER (erros diversos): ${counts.OTHER}`);
  console.log("=============================");

  const okPct = ((counts.OK / results.length) * 100).toFixed(1);
  console.log(`\nProporcao "OK" (sem problema): ${okPct}%`);

  const optoutSample = results.filter((r) => r.category === "OPT_OUT").slice(0, 5);
  if (optoutSample.length > 0) {
    console.log("\nAmostra OPT_OUT (5):");
    for (const o of optoutSample) console.log(`  - ${o.nickname} (${o.name}): ${o.detail}`);
  }

  const notFoundSample = results.filter((r) => r.category === "NOT_FOUND").slice(0, 5);
  if (notFoundSample.length > 0) {
    console.log("\nAmostra NOT_FOUND (5):");
    for (const o of notFoundSample) console.log(`  - ${o.nickname} (${o.name})`);
  }

  // Salva CSV
  const header = "nickname,name,category,member_count,optouts,http_status,detail";
  const lines = results.map((r) =>
    [
      escapeCsv(r.nickname),
      escapeCsv(r.name),
      r.category,
      String(r.member_count),
      String(r.optouts),
      String(r.http_status),
      escapeCsv(r.detail),
    ].join(",")
  );
  await writeFile("validate-report.csv", header + "\n" + lines.join("\n"), "utf-8");
  console.log(`\nRelatorio salvo em ./validate-report.csv (${results.length} linhas)`);

  const okList = results
    .filter((r) => r.category === "OK")
    .map((r) => r.nickname)
    .join("\n");
  await writeFile("validate-ok-list.txt", okList, "utf-8");
  console.log(`Lista dos OK em ./validate-ok-list.txt (${counts.OK} nomes)`);

  // UPDATE no banco: grava categoria + checked_at em players
  console.log("\nGravando categorias no banco do Ranking...");
  const updated = await withRankingClient(async (client) => {
    let count = 0;
    await client.query("BEGIN");
    try {
      for (const r of results) {
        await client.query(
          `UPDATE players
           SET validation_category = $1,
               validation_checked_at = NOW()
           WHERE nickname = $2 AND network = 'PlayerGroup'`,
          [r.category, r.nickname]
        );
        count += 1;
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    }
    return count;
  });
  console.log(`UPDATEs aplicados: ${updated}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
