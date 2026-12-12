// Client for the Garmin Connect Personal API, independent of the runtime:
// it is given `fetch` (Tauri's HTTP plugin in the app, native fetch in Node),
// a function returning the API key, and a place to store the token.
//
// Facts verified in step 0 (docs/step-0-api-exploration.md):
// - POST {token} with `Authorization: ApiKey <key>` → plain-text JWT, valid 24 h, no refresh token.
// - Data calls use `Authorization: Bearer <token>`.

export const GARMIN_BASE_URL = "https://personal.connectapi.garmin.com";
export const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";

const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_RETRIES = 3;
/** A request cut by the Mac going to sleep may never answer: give up after this delay. */
const TIMEOUT_MS = 60_000;

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string> },
) => Promise<Response>;

export interface TokenStore {
  load(): Promise<string | null>;
  save(token: string): Promise<void>;
}

export class GarminHttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly body: string;
  constructor(status: number, url: string, body: string) {
    super(`Garmin returned HTTP ${status} for ${url}${body ? `: ${body.slice(0, 200)}` : ""}`);
    this.name = "GarminHttpError";
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

/** Expiry (seconds since epoch) contained in a JWT. */
export function jwtExpiry(token: string): number {
  const part = token.split(".")[1];
  if (!part) throw new Error("Invalid Garmin token (not a JWT)");
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const json = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")); // atob exists in browsers and Node ≥ 16
  const exp = (JSON.parse(json) as { exp?: number }).exp;
  if (typeof exp !== "number") throw new Error("Garmin token has no expiry");
  return exp;
}

/** Masks a key for display: first 9 and last 4 characters. */
export function maskApiKey(key: string): string {
  const k = key.trim();
  return k.length <= 12 ? "•".repeat(k.length) : `${k.slice(0, 9)}…${k.slice(-4)}`;
}

export type GarminClientOptions = {
  fetch: FetchLike;
  getApiKey: () => Promise<string>;
  tokenStore: TokenStore;
  baseUrl?: string;
  /** Minimum interval between two requests (1 s by default, as a precaution). */
  minIntervalMs?: number;
  /** Longest wait for an answer (60 s by default). */
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type GarminResponse<T = unknown> = { status: number; data: T | null; contentType: string };

export function createGarminClient(opts: GarminClientOptions) {
  const baseUrl = opts.baseUrl ?? GARMIN_BASE_URL;
  const minInterval = opts.minIntervalMs ?? 1000;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let token: string | null = null;
  let lastRequestAt = 0;

  async function withTimeout<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Network timeout: Garmin did not answer")), opts.timeoutMs ?? TIMEOUT_MS);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  async function throttle() {
    const wait = lastRequestAt + minInterval - now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = now();
  }

  /**
   * Request with retries on transient errors: 429 (too many requests),
   * 502 / 503 / 504 (Garmin server unavailable, seen on 2026-12-11) and network errors.
   * 3 retries, waiting 2 s, 4 s, 8 s (or Retry-After).
   */
  async function fetchWithRetry(url: string, init: { method?: string; headers?: Record<string, string> }) {
    for (let attempt = 0; ; attempt++) {
      await throttle();
      let res: Response;
      try {
        res = await withTimeout(opts.fetch(url, init));
      } catch (e) {
        if (attempt >= MAX_RETRIES) throw e;
        await sleep(2 ** attempt * 2000);
        continue;
      }
      if (!RETRYABLE.has(res.status) || attempt >= MAX_RETRIES) return res;
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 2000);
    }
  }

  /** Returns a token valid for at least one more hour, renewing it if needed. */
  async function getToken(force = false): Promise<string> {
    if (!force && !token) token = await opts.tokenStore.load();
    if (!force && token) {
      try {
        if (jwtExpiry(token) - now() / 1000 > 3600) return token;
      } catch {
        /* unreadable token: request a new one */
      }
    }
    const url = baseUrl + TOKEN_PATH;
    const apiKey = (await opts.getApiKey()).trim();
    const res = await fetchWithRetry(url, { method: "POST", headers: { Authorization: `ApiKey ${apiKey}` } });
    const text = (await withTimeout(res.text())).trim();
    if (!res.ok) throw new GarminHttpError(res.status, url, text);
    token = text.startsWith("{") ? String((JSON.parse(text) as { access_token: string }).access_token) : text;
    jwtExpiry(token); // make sure it is a JWT
    await opts.tokenStore.save(token);
    return token;
  }

  async function request(path: string, params: Record<string, string | number | boolean | undefined> = {}) {
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&");
    const url = baseUrl + path + (qs ? `?${qs}` : "");
    const send = async (force: boolean) =>
      fetchWithRetry(url, { headers: { Authorization: `Bearer ${await getToken(force)}`, Accept: "application/json, */*" } });
    const res = await send(false);
    // 401: token revoked or expired earlier than expected → a single retry with a fresh token.
    return res.status === 401 ? send(true) : res;
  }

  /** GET a JSON endpoint. 204 → data = null. */
  async function get<T = unknown>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<GarminResponse<T>> {
    const res = await request(path, params);
    const contentType = res.headers.get("content-type") ?? "";
    const text = await withTimeout(res.text());
    if (!res.ok) throw new GarminHttpError(res.status, res.url || path, text);
    return { status: res.status, contentType, data: text ? (JSON.parse(text) as T) : null };
  }

  /** Binary download (ZIP containing an activity's .fit file). */
  async function download(path: string): Promise<Uint8Array> {
    const res = await request(path);
    if (!res.ok) throw new GarminHttpError(res.status, res.url || path, await res.text());
    return new Uint8Array(await withTimeout(res.arrayBuffer()));
  }

  return { getToken, get, download };
}

export type GarminClient = ReturnType<typeof createGarminClient>;

/** Profile returned by /userprofile-service/userprofile/settings (fields used). */
export type GarminProfileSettings = {
  displayName?: string;
  preferredLocale?: string;
  measurementSystem?: string;
  timeZone?: string;
};

/**
 * Checks the connection: reads the profile with the cached token (or a new one if needed).
 * We do not force a new token: Garmin's token service is sometimes unavailable
 * (504s seen on 2026-12-11) while the data API responds.
 */
export async function checkConnection(client: GarminClient) {
  const token = await client.getToken();
  const profile = await client.get<GarminProfileSettings>("/userprofile-service/userprofile/settings");
  return { tokenExpiresAt: new Date(jwtExpiry(token) * 1000).toISOString(), profile: profile.data };
}

/** Human-readable message for an error raised by the Garmin client. */
export function describeGarminError(e: unknown): string {
  if (e instanceof GarminHttpError) {
    const tokenService = e.url.includes(TOKEN_PATH);
    if (e.status === 401 || e.status === 403)
      return tokenService
        ? "Key rejected by Garmin: it may have expired or been deleted. Create a new one."
        : "Access denied by Garmin (invalid token). Try again: a new token will be requested.";
    if (e.status === 429) return "Garmin is rate-limiting requests. Try again in a few minutes.";
    if (e.status >= 500)
      return `Garmin's ${tokenService ? "token service" : "server"} is not responding (HTTP ${e.status}), even after several attempts. Try again in a few minutes.`;
    return `Garmin returned HTTP ${e.status}.`;
  }
  if (e instanceof Error) return /fetch|network|load failed/i.test(e.message) ? "No internet connection, or Garmin is unreachable." : e.message;
  return String(e);
}
