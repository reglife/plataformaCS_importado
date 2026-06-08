import { config } from "dotenv";
config();

const u = process.env.SHARKSCOPE_USERNAME || "";
const p = process.env.SHARKSCOPE_PASSWORD || "";
const name = process.argv[2] || "vivaldoribeiro-COM";
const url = `https://www.sharkscope.com/api/iduy/playergroups/${encodeURIComponent(name)}?Username=${encodeURIComponent(u)}&Password=${encodeURIComponent(p)}`;

fetch(url).then(async (r) => {
  const t = await r.text();
  console.log("STATUS:", r.status);
  console.log("LEN:", t.length);
  // Print 4 sections to see whole body
  for (let i = 0; i < t.length; i += 2000) {
    console.log("---");
    console.log(t.slice(i, i + 2000));
  }
});
