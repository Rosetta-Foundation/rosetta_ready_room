import { test } from "node:test";
import assert from "node:assert/strict";
import { finish, signIn } from "../dist/typed/browser/auth.js";
test("PKCE callback state is bound to the initiating tab, expires and is consumed once", async (t) => {
  const storage = new Map();
  const saved = {};
  for (const k of ["sessionStorage", "location", "history", "fetch"])
    saved[k] = globalThis[k];
  t.after(() => Object.assign(globalThis, saved));
  const cfg = { domain: "https://login.example.org", clientId: "client" };
  let href,
    requests = 0;
  globalThis.sessionStorage = {
    setItem: (k, v) => storage.set(k, v),
    getItem: (k) => storage.get(k) ?? null,
    removeItem: (k) => storage.delete(k),
  };
  globalThis.location = {
    origin: "https://app.example.org",
    search: "",
    assign: (v) => (href = new URL(v)),
  };
  globalThis.history = { replaceState() {} };
  globalThis.fetch = async (url, { body }) => {
    requests++;
    assert.equal(url, cfg.domain + "/oauth2/token");
    assert.equal(body.get("redirect_uri"), location.origin + "/");
    assert.equal(
      Buffer.from(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(body.get("code_verifier")),
        ),
      ).toString("base64url"),
      href.searchParams.get("code_challenge"),
    );
    return { ok: true, json: async () => ({ access_token: "fixture" }) };
  };
  await signIn(cfg);
  location.search = "?code=example&state=wrong";
  await assert.rejects(finish(cfg));
  assert.equal(requests, 0);
  await signIn(cfg);
  location.search = "?code=example&state=" + href.searchParams.get("state");
  storage.set(
    "oauth_pkce",
    JSON.stringify({
      ...JSON.parse(storage.get("oauth_pkce")),
      ts: Date.now() - 700000,
    }),
  );
  await assert.rejects(finish(cfg));
  await signIn(cfg);
  location.search = "?code=example&state=" + href.searchParams.get("state");
  assert.equal(await finish(cfg), "fixture");
  await assert.rejects(finish(cfg));
  assert.equal(requests, 1);
});
