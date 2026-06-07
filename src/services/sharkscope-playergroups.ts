const BASE_URL = "https://www.sharkscope.com/api/iduy/playergroups";
const REQUEST_TIMEOUT_MS = 10_000;

export interface PlayergroupMember {
  site: string;
  nick: string;
}

export interface FetchMembersOk {
  ok: true;
  members: PlayergroupMember[];
}
export interface FetchMembersFail {
  ok: false;
  status: number;
  error: string;
}
export type FetchMembersResult = FetchMembersOk | FetchMembersFail;

function getCredentials() {
  return {
    username: process.env.SHARKSCOPE_USERNAME || "",
    password: process.env.SHARKSCOPE_PASSWORD || "",
  };
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/**
 * Extrai todos os <Player name="..." network="..."/> do XML.
 * Aceita atributos em qualquer ordem. Retorna array (pode ser vazio).
 */
export function parseMembersXml(xml: string): PlayergroupMember[] {
  const result: PlayergroupMember[] = [];
  const playerRe = /<Player\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = playerRe.exec(xml)) !== null) {
    const attrs = m[1];
    const nameMatch = attrs.match(/\bname="([^"]*)"/);
    const networkMatch = attrs.match(/\bnetwork="([^"]*)"/);
    if (!nameMatch || !networkMatch) continue;
    const nick = decodeXmlEntities(nameMatch[1]).trim();
    const site = decodeXmlEntities(networkMatch[1]).trim();
    if (!nick || !site) continue;
    result.push({ site, nick });
  }
  return result;
}

export async function fetchPlayergroupMembers(
  name: string
): Promise<FetchMembersResult> {
  const { username, password } = getCredentials();
  if (!username || !password) {
    return { ok: false, status: 0, error: "Credenciais SharkScope ausentes" };
  }

  const url = new URL(`${BASE_URL}/${encodeURIComponent(name)}`);
  url.searchParams.set("Username", username);
  url.searchParams.set("Password", password);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        error: `HTTP ${res.status}: ${body.slice(0, 100)}`,
      };
    }
    const xml = await res.text();
    return { ok: true, members: parseMembersXml(xml) };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, status: 0, error: "Timeout" };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}
