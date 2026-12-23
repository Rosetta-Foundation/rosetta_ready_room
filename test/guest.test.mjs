import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { GuestDirectory, normalizeEmail } from "../dist/guest-directory.js";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";
const host = randomUUID(),
  guest = randomUUID(),
  address = "Test+one@example.com";
const input = { op: "invite", email: address, notify: true, assistants: true };
function fixture(resolve) {
  const store = new MemoryRepository();
  const app = build({ host, now: Date.now, uuid: randomUUID }, store, {
    resolve,
  });
  return { store, call: (who, data) => app.handle(who, JSON.stringify(data)) };
}
test("email aliases are preserved and invalid values fail closed", () => {
  assert.equal(normalizeEmail("  Test+one@EXAMPLE.COM "), address);
  for (const bad of [
    "x..x@example.com",
    "x@example.com\n",
    "<x@example.com>",
    "a@a",
    "a@@example.com",
    "x@-a.com",
    "a@b.c",
    "a@a..de",
    null,
    "ü@example.com",
    "x".repeat(65) + "@example.com",
  ])
    assert.equal(normalizeEmail(bad), undefined);
});
test("only the host can reserve and provision. The address stays outside the room", async () => {
  let calls = 0;
  const { call, store } = fixture(async (email, notify) => {
    calls++;
    assert.equal(email, address);
    assert(notify);
    return { subject: guest, invitation: "email" };
  });
  assert.equal((await call(host, { op: "open", guest })).status, 403);
  assert.equal((await call(guest, input)).status, 403);
  assert.equal((await call(host, { ...input, email: "bad" })).status, 400);
  assert.equal(calls, 0);
  const both = await Promise.all([call(host, input), call(host, input)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(calls, 1);
  assert(!JSON.stringify(await store.read()).includes(address));
  const { body } = await call(guest, { op: "view" });
  assert.equal(body.status, "consent");
  assert(!body.invitation);
  assert.equal((await call(randomUUID(), { op: "view" })).status, 403);
  const { id, version } = body;
  await call(guest, { id, version, op: "join", assistants: true });
  const desktop = {
    op: "add",
    id,
    desktop: true,
    name: "Addi",
    destination: "Codex",
    existing: true,
    mcp: false,
  };
  assert.equal((await call(guest, desktop)).status, 403);
  assert.equal((await call(host, { ...desktop, existing: false })).status, 403);
  assert.equal((await call(host, desktop)).body.profiles[0].desktop, true);
  assert.equal((await call(host, input)).status, 403);
  assert.equal(calls, 1);
});
test("directory failure or self-invite releases the seat without error leakage", async () => {
  const { call } = fixture(async (email) => {
    if (email === address) throw Error(address);
    return { subject: host, invitation: "link" };
  });
  const failed = await call(host, input);
  assert.equal(failed.status, 503);
  assert(!JSON.stringify(failed).includes(address));
  assert.equal(
    (await call(host, { ...input, email: "self@example.org" })).status,
    400,
  );
  assert.equal((await call(host, { op: "view" })).body.status, "setup");
});
test("Cognito provisions passwordless logins only on missing accounts and sends email only when requested", async () => {
  for (const notify of [true, false]) {
    const User = {
      Attributes: [
        { Name: "sub", Value: guest },
        { Name: "email", Value: address },
      ],
      Enabled: true,
      UserStatus: "CONFIRMED",
    };
    let created = false;
    const directory = new GuestDirectory("pool", {
      async send(cmd) {
        assert.equal(cmd.input.UserPoolId, "pool");
        if (cmd.constructor.name === "AdminGetUserCommand") {
          if (!created)
            throw Object.assign(Error(), { name: "UserNotFoundException" });
          return { ...User, UserAttributes: User.Attributes };
        }
        assert(!created);
        created = true;
        assert.equal(cmd.constructor.name, "AdminCreateUserCommand");
        assert.deepEqual(cmd.input.UserAttributes, [
          { Name: "email", Value: address },
        ]);
        assert.equal(cmd.input.MessageAction, notify ? undefined : "SUPPRESS");
        assert.deepEqual(
          cmd.input.DesiredDeliveryMediums,
          notify ? ["EMAIL"] : undefined,
        );
        return { User };
      },
    });
    assert.deepEqual(await directory.resolve(address, notify), {
      subject: guest,
      invitation: notify ? "email" : "link",
    });
    assert.deepEqual(await directory.resolve(address, true), {
      subject: guest,
      invitation: "link",
    });
  }
});
