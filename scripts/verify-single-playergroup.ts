/**
 * Verificação manual de `processSinglePlayergroup`.
 * Faz mock do fetch (não chama SharkScope de verdade) e valida:
 *  - dedup de site+nick
 *  - colunas 0/1 ignoradas
 *  - células em branco puladas
 *  - SITE_MAPPING aplicado
 *
 * Rodar com: npx tsx scripts/verify-single-playergroup.ts
 */
import { processSinglePlayergroup } from "../src/services/playergroups-csv";

// Mock fetch global pra simular sucesso da SharkScope
const calls: { url: string }[] = [];
(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: RequestInfo | URL) => {
  calls.push({ url: input.toString() });
  return new Response("ok", { status: 200 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "test";
process.env.SHARKSCOPE_PASSWORD = "test";

async function main() {
  const csv = [
    "Jogador,Prefixo,GGPoker,PokerStars,888poker",
    "Joao Silva,JS,joao_gg,joaopstars,",
    "Maria Souza,MS,maria_gg,,maria888",
    "Repetido,XX,joao_gg,,", // joao_gg duplicado -> deve ser deduplicado
    ",,,,",                  // linha vazia -> ignorada
  ].join("\n");

  const result = await processSinglePlayergroup(csv, "RegLife-COM");

  console.log("nicks_unicos:", result.nicks_unicos);
  console.log("sucessos:", result.sucessos);
  console.log("erros:", result.erros);
  console.log("truncated:", result.truncated);
  console.log("calls:", calls.length);

  const expectSites = result.sucessos.map((s) => `${s.site}|${s.nick}`).sort();
  const expected = [
    "GGNetwork|joao_gg",
    "PokerStars|joaopstars",
    "GGNetwork|maria_gg",
    "888Poker|maria888",
  ].sort();

  const ok =
    result.nicks_unicos === 4 &&
    result.sucessos.length === 4 &&
    result.erros.length === 0 &&
    result.truncated === false &&
    calls.length === 4 &&
    JSON.stringify(expectSites) === JSON.stringify(expected) &&
    result.sucessos.every((s) => s.grupo === "RegLife-COM");

  if (!ok) {
    console.error("FAIL");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
