import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile, unlink, access } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const TEMP_DIR = process.env.TMP_DIR || join(tmpdir(), "reglife-cs-playergroups");

async function ensureTempDir() {
  await mkdir(TEMP_DIR, { recursive: true });
}

function tokenPath(token: string, suffix: string) {
  return join(TEMP_DIR, `${token}${suffix}`);
}

export async function saveTokenFiles(
  successCsv: string,
  errorCsv: string,
  playergroups: unknown
): Promise<string> {
  await ensureTempDir();
  const token = randomUUID().replace(/-/g, "");
  await Promise.all([
    writeFile(tokenPath(token, "_sucessos.csv"), successCsv, "utf-8"),
    writeFile(tokenPath(token, "_erros.csv"), errorCsv, "utf-8"),
    writeFile(
      tokenPath(token, "_playergroups.json"),
      JSON.stringify(playergroups),
      "utf-8"
    ),
  ]);
  return token;
}

export async function readCsv(
  token: string,
  type: "success" | "error"
): Promise<string | null> {
  const suffix = type === "success" ? "_sucessos.csv" : "_erros.csv";
  try {
    return await readFile(tokenPath(token, suffix), "utf-8");
  } catch {
    return null;
  }
}

export async function loadPlayergroupsJson<T = unknown>(
  token: string
): Promise<T | null> {
  try {
    const raw = await readFile(tokenPath(token, "_playergroups.json"), "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function removeTokenFiles(token: string): Promise<void> {
  const targets = [
    "_sucessos.csv",
    "_erros.csv",
    "_playergroups.json",
  ];
  await Promise.all(
    targets.map(async (s) => {
      const p = tokenPath(token, s);
      try {
        await access(p);
        await unlink(p);
      } catch {
        // ignore
      }
    })
  );
}
