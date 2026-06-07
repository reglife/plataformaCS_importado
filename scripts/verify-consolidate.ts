import { consolidatePlayergroups } from "../src/services/consolidate-playergroups";

const calls: string[] = [];
const FAKE_XML = (members: { name: string; network: string }[]) =>
  `<Response><PlayerGroupResponse><PlayerGroup><Players>${members
    .map((p) => `<Player name="${p.name}" network="${p.network}"/>`)
    .join("")}</Players></PlayerGroup></PlayerGroupResponse></Response>`;

(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
  input: RequestInfo | URL
) => {
  const url = input.toString();
  calls.push(url);
  if (url.includes("/playergroups/PG-A?")) {
    return new Response(
      FAKE_XML([
        { name: "alice", network: "GGNetwork" },
        { name: "bob", network: "PokerStars" },
      ]),
      { status: 200 }
    );
  }
  if (url.includes("/playergroups/PG-B?")) {
    return new Response(
      FAKE_XML([
        { name: "alice", network: "GGNetwork" },
        { name: "carol", network: "iPoker" },
      ]),
      { status: 200 }
    );
  }
  if (url.includes("/playergroups/PG-FAIL?")) {
    return new Response("not found", { status: 404 });
  }
  if (url.includes("/members/")) {
    return new Response("ok", { status: 200 });
  }
  return new Response("not handled", { status: 500 });
}) as typeof fetch;

process.env.SHARKSCOPE_USERNAME = "u";
process.env.SHARKSCOPE_PASSWORD = "p";

async function main() {
  const res = await consolidatePlayergroups(
    ["PG-A", "PG-B", "PG-FAIL"],
    "RegLife-COM"
  );
  console.log(JSON.stringify(res, null, 2));

  const okCount = res.sucessos.length === 3;
  const dedup = res.total_nicks_unicos === 3;
  const fail = res.source_errors.length === 1 && res.source_errors[0].playergroup_origem === "PG-FAIL";
  const okPg = res.total_playergroups === 3 && res.total_playergroups_ok === 2;
  const targets = res.sucessos.every(
    (s) => ["alice", "bob", "carol"].includes(s.nick)
  );

  if (!(okCount && dedup && fail && okPg && targets)) {
    console.error("FAIL");
    process.exit(1);
  }
  console.log("PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
