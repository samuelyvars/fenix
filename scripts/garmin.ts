// Minimal client for the Garmin Connect Personal API (step 0: exploration).
// Key: ~/.config/garmin/connect-personal-api-key (or GARMIN_PERSONAL_API_KEY).
// Token: cached in .cache/token.jwt, renewed when less than one hour remains.

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const BASE_URL = "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const KEY_FILE = join(homedir(), ".config/garmin/connect-personal-api-key");
const CACHE_DIR = ".cache";
const TOKEN_FILE = join(CACHE_DIR, "token.jwt");
const MIN_INTERVAL_MS = 1000; // at most 1 request per second

export type ApiResponse = {
  status: number;
  ms: number;
  headers: Record<string, string>;
  contentType: string;
  body: unknown; // decoded JSON, text, or Buffer for files
  bytes: number;
};

function readApiKey(): string {
  const fromEnv = process.env.GARMIN_PERSONAL_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  if (!existsSync(KEY_FILE)) throw new Error(`Key not found: ${KEY_FILE}`);
  const key = readFileSync(KEY_FILE, "utf8").trim();
  if (!key) throw new Error(`Empty key file: ${KEY_FILE}`);
  return key;
}

function jwtExp(token: string): number {
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  return payload.exp as number;
}

let cachedToken: string | null = null;

export async function getToken(force = false): Promise<string> {
  const now = Date.now() / 1000;
  if (!force && !cachedToken && existsSync(TOKEN_FILE)) {
    cachedToken = readFileSync(TOKEN_FILE, "utf8").trim() || null;
  }
  if (!force && cachedToken && jwtExp(cachedToken) - now > 3600) return cachedToken;

  const res = await fetch(BASE_URL + TOKEN_PATH, {
    method: "POST",
    headers: { Authorization: `ApiKey ${readApiKey()}` },
  });
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(`Token exchange rejected: HTTP ${res.status} ${text.slice(0, 200)}`);
  // The response is a plain-text JWT (verified on 2026-12-11); JSON is accepted too, just in case.
  const token = text.startsWith("{") ? (JSON.parse(text).access_token as string) : text;
  mkdirSync(CACHE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
  chmodSync(TOKEN_FILE, 0o600);
  cachedToken = token;
  return token;
}

let lastRequestAt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function get(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
): Promise<ApiResponse> {
  const url = new URL(BASE_URL + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));

  let forceToken = false;
  for (let attempt = 0; ; attempt++) {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const token = await getToken(forceToken);
    forceToken = false;
    const t0 = performance.now();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json, */*" } });
    const ms = Math.round(performance.now() - t0);
    const headers = Object.fromEntries(res.headers.entries());
    const contentType = res.headers.get("content-type") ?? "";
    const buf = Buffer.from(await res.arrayBuffer());

    // 401: retry once with a fresh token.
    if (res.status === 401 && attempt === 0) { forceToken = true; continue; }
    // 429 / 503: wait (Retry-After if provided) and retry up to 4 times.
    if ((res.status === 429 || res.status === 503) && attempt < 4) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 5000;
      console.warn(`  ↻ HTTP ${res.status}, retrying in ${Math.round(delay / 1000)} s`);
      await sleep(delay);
      continue;
    }

    let body: unknown = buf;
    if (contentType.includes("json")) {
      const text = buf.toString("utf8");
      try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    } else if (contentType.startsWith("text/")) {
      body = buf.toString("utf8");
    }
    return { status: res.status, ms, headers, contentType, body, bytes: buf.length };
  }
}
