import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";
import { packet } from "../public/prompt.js";
const host = randomUUID(),
  guest = randomUUID(),
  other = randomUUID();
function fixture() {
  let now = Date.now();
  const store = new MemoryRepository();
  const api = build({ host, uuid: randomUUID, now: () => now }, store);
  async function run(subject, op, data = {}, status = 200) {
    const res = await api.handle(subject, JSON.stringify({ op, ...data }));
    assert.equal(res.status, status, op + " " + JSON.stringify(res.body.error));
    return res.body;
  }
  async function join(offer = true, accept = true) {
    const { id, version } = await run(host, "open", {
      guest,
      assistants: offer,
    });
    await run(guest, "join", { id, version, assistants: accept });
    return id;
  }
  return { run, join, store, advance: (ms) => (now += ms) };
}
test("verified identity and consent before messages, no unauthorized view or control", async () => {
  const { run } = fixture();
  await run(guest, "open", { guest: other }, 403);
  const { id, version } = await run(host, "open", { guest });
  await run(other, "view", {}, 403);
  await run(host, "post", { id, text: "hidden", request: randomUUID() }, 403);
  assert.equal((await run(guest, "view")).lines, undefined);
  await run(guest, "join", { id, version });
  await run(guest, "close", { id, role: "host" }, 403);
  const res = await run(guest, "post", {
    id,
    text: "**hello**",
    request: randomUUID(),
    role: "host",
    subject: host,
  });
  assert.equal(res.lines[0].role, "guest");
  assert(!JSON.stringify(res).includes(host));
});
test("two independent approvals required, client cannot claim another AI identity", async () => {
  for (const [a, b] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    const { run, join } = fixture();
    const id = await join(a, b);
    await run(host, "post", { id, request: randomUUID(), text: "question" });
    const response = await run(
      guest,
      "share",
      {
        id,
        through: 1,
        role: "host-assistant",
        request: randomUUID(),
        text: "reply",
      },
      a && b ? 200 : 403,
    );
    if (a && b) {
      assert.equal(response.lines.at(-1).role, "guest-assistant");
      await run(
        host,
        "share",
        { id, through: 999, request: randomUUID(), text: "reply" },
        403,
      );
    }
  }
});
test("overlap, deduplication, gaps, prompt scope, markdown and original text", async () => {
  const { run, join, advance } = fixture();
  const id = await join();
  const request = randomUUID();
  const data = { id, request, text: "**important**" };
  await Promise.all([
    run(host, "post", data),
    run(guest, "post", { id, request: randomUUID(), text: "other" }),
  ]);
  await run(host, "post", data);
  await run(guest, "post", data, 409);
  advance(1800000);
  const view = await run(host, "post", {
    id,
    text: "next",
    request: randomUUID(),
  });
  assert.equal(view.lines.length, 3);
  assert.equal(view.lines[2].gapMs, 1800000);
  const prompt = packet({ ...view, draft: "private thought" }, "why?");
  for (const secret of [host, guest, id, request, "private thought"])
    assert(!prompt.includes(secret));
  assert(prompt.includes("**important**") && prompt.includes("1800000"));
});
test("close clears content, rejects old mutations after reopening and bounds retention", async () => {
  const { run, join, store, advance } = fixture();
  const id = await join();
  const data = { id, text: "private", request: randomUUID() };
  await run(guest, "post", data);
  await run(host, "close", { id });
  assert(!JSON.stringify(await store.read()).includes("private"));
  assert.equal((await run(guest, "view")).status, "waiting");
  const next = await join();
  assert.notEqual(next, id);
  await run(guest, "post", data, 403);
  await run(guest, "leave", { id }, 403);
  advance(7200000);
  await run(guest, "post", { ...data, id: next }, 403);
  assert.equal((await run(host, "view")).lines, undefined);
});
test("close and post racing leave no transcript accessible", async () => {
  const { run, join, store } = fixture();
  const id = await join();
  await Promise.allSettled([
    run(host, "close", { id }),
    run(guest, "post", { id, request: randomUUID(), text: "x" }),
  ]);
  const room = await store.read();
  assert(room.closed);
  assert.deepEqual(room.lines, []);
});
