import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

withRankingClient(async (c) => {
  const r = await c.query(
    "SELECT nickname FROM players WHERE nickname LIKE '%-COM' ORDER BY id LIMIT 5"
  );
  console.log("found:", r.rows.length);
  r.rows.forEach((x: { nickname: string }) => console.log(" -", x.nickname));
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERR:", e.message);
    process.exit(1);
  });
