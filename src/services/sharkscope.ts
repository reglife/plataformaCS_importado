const BASE_URL = "https://www.sharkscope.com/api/iduy/playergroups";
const REQUEST_TIMEOUT_MS = 5_000;

export interface SharkScopeResult {
  success: boolean;
  message: string;
}

function getCredentials() {
  return {
    username: process.env.SHARKSCOPE_USERNAME || "",
    password: process.env.SHARKSCOPE_PASSWORD || "",
  };
}

export function hasCredentials(): boolean {
  const { username, password } = getCredentials();
  return Boolean(username && password);
}

export async function addNickToPlayergroup(
  playergroup: string,
  site: string,
  nick: string
): Promise<SharkScopeResult> {
  const { username, password } = getCredentials();

  if (!username || !password) {
    return {
      success: false,
      message: "Credenciais do SharkScope nao configuradas no .env",
    };
  }

  const url = new URL(
    `${BASE_URL}/${encodeURIComponent(playergroup)}/members/${encodeURIComponent(
      site
    )}/${encodeURIComponent(nick)}`
  );
  url.searchParams.set("Username", username);
  url.searchParams.set("Password", password);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (res.ok) return { success: true, message: "Sucesso" };
    const body = await res.text().catch(() => "");
    return {
      success: false,
      message: `Erro HTTP ${res.status}: ${body.slice(0, 100)}`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { success: false, message: "Timeout na requisicao" };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `Erro na requisicao: ${msg}` };
  } finally {
    clearTimeout(timeout);
  }
}
