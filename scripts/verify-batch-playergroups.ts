import { processBatchPlayergroups } from "../src/services/playergroups-csv";

const calls: { url: string }[] = [];
(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
  input: RequestInfo | URL
) => {
  calls.push({ url: input.toString() });
  return new Response("ok", { status: 200 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "u";
process.env.SHARKSCOPE_PASSWORD = "p";

async function main() {
  const csv = [
    "PlayerGroup,GGPoker,PokerStars,888poker",
    "JS-COM,joao_gg,joaopstars,",
    "MS-COM,maria_gg,,maria888",
    "JS-COM,joao_gg,,",
    ",empty_pg_nick,,",
  ].join("\n");

  const r = await processBatchPlayergroups(csv);
  console.log(JSON.stringify(r, null, 2));
  console.log("calls:", calls.length);

  const expectKeys = r.sucessos
    .map((s) => `${s.playergroup}|${s.site}|${s.nick}`)
    .sort();
  const expected = [
    "JS-COM|GGNetwork|joao_gg",
    "JS-COM|PokerStars|joaopstars",
    "MS-COM|GGNetwork|maria_gg",
    "MS-COM|888Poker|maria888",
  ].sort();

  const ok =
    r.total_playergroups === 2 &&
    r.total_nicks_unicos === 4 &&
    r.sucessos.length === 4 &&
    r.erros.length === 0 &&
    r.truncated === false &&
    calls.length === 4 &&
    JSON.stringify(expectKeys) === JSON.stringify(expected);

  if (!ok) {
    console.error("FAIL");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
