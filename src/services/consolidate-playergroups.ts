import { addNickToPlayergroup } from "./sharkscope";
import { fetchPlayergroupMembers } from "./sharkscope-playergroups";

export interface ConsolidateSuccessRow {
  playergroup_origem: string;
  site: string;
  nick: string;
}

export interface ConsolidateErrorRow extends ConsolidateSuccessRow {
  erro: string;
}

export interface ConsolidateSourceError {
  playergroup_origem: string;
  erro: string;
  status: number;
}

export interface ConsolidateResult {
  sucessos: ConsolidateSuccessRow[];
  erros: ConsolidateErrorRow[];
  source_errors: ConsolidateSourceError[];
  total_playergroups: number;
  total_playergroups_ok: number;
  total_nicks_unicos: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function consolidatePlayergroups(
  sourceNames: string[],
  target: string
): Promise<ConsolidateResult> {
  const sucessos: ConsolidateSuccessRow[] = [];
  const erros: ConsolidateErrorRow[] = [];
  const source_errors: ConsolidateSourceError[] = [];
  const seen = new Set<string>();
  let total_playergroups_ok = 0;

  const toAdd = new Map<
    string,
    { site: string; nick: string; playergroup_origem: string }
  >();

  for (let i = 0; i < sourceNames.length; i += 1) {
    if (i % 5 === 0) await sleep(10);
    const name = sourceNames[i];
    const fetchRes = await fetchPlayergroupMembers(name);
    if (!fetchRes.ok) {
      source_errors.push({
        playergroup_origem: name,
        erro: fetchRes.error,
        status: fetchRes.status,
      });
      continue;
    }
    total_playergroups_ok += 1;
    for (const m of fetchRes.members) {
      const key = `${m.site}|${m.nick}`;
      if (seen.has(key)) continue;
      seen.add(key);
      toAdd.set(key, { site: m.site, nick: m.nick, playergroup_origem: name });
    }
  }

  let idx = 0;
  for (const entry of toAdd.values()) {
    if (idx % 10 === 0) await sleep(10);
    idx += 1;
    const result = await addNickToPlayergroup(target, entry.site, entry.nick);
    if (result.success) {
      sucessos.push({
        playergroup_origem: entry.playergroup_origem,
        site: entry.site,
        nick: entry.nick,
      });
    } else {
      erros.push({
        playergroup_origem: entry.playergroup_origem,
        site: entry.site,
        nick: entry.nick,
        erro: result.message,
      });
    }
  }

  return {
    sucessos,
    erros,
    source_errors,
    total_playergroups: sourceNames.length,
    total_playergroups_ok,
    total_nicks_unicos: seen.size,
  };
}
