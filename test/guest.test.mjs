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

test("desktop identity follows the verified pair across rooms and only reaches the approved host", async () => {
  const { desktopRoute, matchesRoute } = await import("../dist/typed/browser/desktop.js");
  async function bind(id) {
    const { call, store } = fixture(async () => ({
      subject: id,
      invitation: "link",
    }));
    const invited = (await call(host, input)).body;
    assert(!invited.guestKey);
    const rid = invited.id;
    const joined = (
      await call(id, {
        op: "join",
        id: rid,
        version: invited.version,
        assistants: true,
      })
    ).body;
    assert(!joined.guestKey);
    const pending = (
      await call(host, {
        op: "add",
        id: rid,
        desktop: true,
        name: "Addi",
        destination: "Codex",
        existing: true,
        mcp: false,
      })
    ).body;
    const profile = pending.profiles[0].id;
    assert(!pending.guestKey);
    const allowed = (await call(id, { op: "allow", id: rid, profile })).body;
    assert(!allowed.guestKey);
    const view = (
      await call(host, {
        op: "view",
        guestKey: "f".repeat(64),
        guest: randomUUID(),
      })
    ).body;
    const route = desktopRoute(view, profile);
    assert.match(view.guestKey, /^[a-f0-9]{64}$/);
    assert(!JSON.stringify(view).includes(id));
    assert(!JSON.stringify(await store.read()).includes(view.guestKey));
    assert(!desktopRoute(allowed, profile));
    assert(matchesRoute(route, view));
    for (const patch of [
      { guestKey: undefined },
      { id: randomUUID() },
      { guestKey: "b".repeat(64) },
      { role: "guest" },
      { expires: 1 },
      { profiles: [] },
      { status: "closed" },
    ])
      assert(!matchesRoute(route, { ...view, ...patch }));
    assert(!desktopRoute(view, randomUUID()));
    const revoked = (await call(host, { op: "remove", id: rid, profile })).body;
    assert(!revoked.guestKey);
    return { view, route };
  }
  const a = await bind(guest),
    again = await bind(guest),
    b = await bind(randomUUID());
  assert.equal(a.route.guest, again.route.guest);
  assert.notEqual(a.route.guest, b.route.guest);
  assert(!matchesRoute(a.route, again.view));
  assert(!matchesRoute(a.route, b.view));
});
