import { parseMembersXml } from "../src/services/sharkscope-playergroups";

const sample = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Response success="true">
  <PlayerGroupResponse>
    <PlayerGroup name="test-COM" memberCount="3">
      <Players>
        <Player country="BR" name="Denk401" network="GGNetwork"><Filter/></Player>
        <Player network="iPoker" name="Denk401" lastActivity="123"/>
        <Player name="Foguetentr" network="Chico"/>
      </Players>
    </PlayerGroup>
  </PlayerGroupResponse>
</Response>`;

const result = parseMembersXml(sample);
console.log("members:", result);

const ok =
  result.length === 3 &&
  result[0].nick === "Denk401" && result[0].site === "GGNetwork" &&
  result[1].nick === "Denk401" && result[1].site === "iPoker" &&
  result[2].nick === "Foguetentr" && result[2].site === "Chico";

if (!ok) {
  console.error("FAIL");
  process.exit(1);
}
console.log("PASS");
