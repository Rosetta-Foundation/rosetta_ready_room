import { test } from "node:test";
import assert from "node:assert/strict";
import bundle from "../dist/api/index.js";
test("deployed handler rejects missing or incorrect identity before any table access", async () => {
  for (const claims of [
    null,
    { sub: "untrusted", token_use: "id" },
    { sub: "untrusted", token_use: "access", client_id: "wrong" },
  ]) {
    const result = await bundle.handler({
      requestContext: { authorizer: { jwt: { claims } } },
    });
    assert.equal(result.statusCode, 403);
    assert.equal(result.headers["cache-control"], "no-store");
  }
});
