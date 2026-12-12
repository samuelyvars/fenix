import { test } from "node:test";
import assert from "node:assert/strict";
import { createGarminClient, GarminHttpError, jwtExpiry, maskApiKey, type FetchLike } from "./client.ts";

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (exp: number) => `${b64url({ alg: "none" })}.${b64url({ exp })}.sig`;

function fakeGarmin(handler: (url: string, init?: { method?: string; headers?: Record<string, string> }) => Response) {
  const calls: { url: string; auth?: string }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, auth: init?.headers?.Authorization });
    return handler(url, init);
  };
  return { fetch, calls };
}

function client(fetch: FetchLike, stored: string | null = null) {
  let saved = stored;
  return {
    c: createGarminClient({
      fetch,
      getApiKey: async () => " GCDC_test \n",
      tokenStore: { load: async () => saved, save: async (t) => void (saved = t) },
      minIntervalMs: 0,
      sleep: async () => {},
    }),
    saved: () => saved,
  };
}

test("jwtExpiry and maskApiKey", () => {
  assert.equal(jwtExpiry(jwt(1234)), 1234);
  assert.throws(() => jwtExpiry("not-a-jwt"));
  assert.equal(maskApiKey("GCDC_abcdef12-3456-7890.0987654321"), "GCDC_abcd…4321");
});

test("exchanges the key for a plain-text token, then uses it", async () => {
  const token = jwt(Date.now() / 1000 + 86400);
  const g = fakeGarmin((url) =>
    url.endsWith("/token") ? new Response(token) : new Response(JSON.stringify({ displayName: "x" }), { headers: { "content-type": "application/json" } }),
  );
  const { c, saved } = client(g.fetch);
  const r = await c.get("/userprofile-service/userprofile/settings", { a: 1, b: undefined });
  assert.deepEqual(r.data, { displayName: "x" });
  assert.equal(g.calls[0].auth, "ApiKey GCDC_test");
  assert.equal(g.calls[1].auth, `Bearer ${token}`);
  assert.ok(g.calls[1].url.endsWith("/settings?a=1"));
  assert.equal(saved(), token);
});

test("reuses a still-valid token, renews an almost-expired one", async () => {
  const fresh = jwt(Date.now() / 1000 + 86400);
  const g = fakeGarmin((url) => (url.endsWith("/token") ? new Response(fresh) : new Response(null, { status: 204 })));
  const valid = client(g.fetch, jwt(Date.now() / 1000 + 7200));
  assert.equal((await valid.c.get("/x")).data, null);
  assert.equal(g.calls.filter((x) => x.url.endsWith("/token")).length, 0);
  const expiring = client(g.fetch, jwt(Date.now() / 1000 + 600));
  await expiring.c.get("/x");
  assert.equal(expiring.saved(), fresh);
});

test("retries once after a 401 and surfaces other errors", async () => {
  let n = 0;
  const g = fakeGarmin((url) => {
    if (url.endsWith("/token")) return new Response(jwt(Date.now() / 1000 + 86400));
    return ++n === 1 ? new Response("expired", { status: 401 }) : new Response("bad", { status: 400 });
  });
  const { c } = client(g.fetch);
  await assert.rejects(c.get("/x"), (e) => e instanceof GarminHttpError && e.status === 400);
  assert.equal(g.calls.filter((x) => x.url.endsWith("/token")).length, 2);
});

test("retries on 504 (token exchange and requests), then gives up after 3 retries", async () => {
  let tokenCalls = 0;
  let dataCalls = 0;
  const g = fakeGarmin((url) => {
    if (url.endsWith("/token")) return ++tokenCalls < 3 ? new Response("gateway timeout", { status: 504 }) : new Response(jwt(Date.now() / 1000 + 86400));
    dataCalls++;
    return new Response("down", { status: 502 });
  });
  const { c } = client(g.fetch);
  await assert.rejects(c.get("/x"), (e) => e instanceof GarminHttpError && e.status === 502);
  assert.equal(tokenCalls, 3);
  assert.equal(dataCalls, 4); // 1 attempt + 3 retries
});

test("retries after a network error", async () => {
  let n = 0;
  const fetch: FetchLike = async (url) => {
    if (url.endsWith("/token")) return new Response(jwt(Date.now() / 1000 + 86400));
    if (++n === 1) throw new TypeError("network down");
    return new Response("[]", { headers: { "content-type": "application/json" } });
  };
  const { c } = client(fetch);
  assert.deepEqual((await c.get("/x")).data, []);
});

test("describeGarminError gives readable messages", async () => {
  const { describeGarminError, TOKEN_PATH, GARMIN_BASE_URL } = await import("./client.ts");
  assert.match(describeGarminError(new GarminHttpError(504, GARMIN_BASE_URL + TOKEN_PATH, "")), /token service.*504/);
  assert.match(describeGarminError(new GarminHttpError(401, GARMIN_BASE_URL + TOKEN_PATH, "")), /Key rejected/);
  assert.match(describeGarminError(new GarminHttpError(503, GARMIN_BASE_URL + "/x", "")), /Garmin's server/);
  assert.match(describeGarminError(new TypeError("Load failed")), /internet connection/);
});

test("a request that never answers times out and is retried", async () => {
  const token = jwt(Date.now() / 1000 + 86400);
  let n = 0;
  const c = createGarminClient({
    fetch: () => (++n === 1 ? new Promise<Response>(() => {}) : Promise.resolve(new Response("{}"))),
    getApiKey: async () => "k",
    tokenStore: { load: async () => token, save: async () => {} },
    minIntervalMs: 0,
    timeoutMs: 20,
    sleep: async () => {},
  });
  assert.deepEqual((await c.get("/x")).data, {});
  assert.equal(n, 2);
});
