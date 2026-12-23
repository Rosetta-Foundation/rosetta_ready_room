import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";
import { packet, elapsed } from "../public/prompt.js";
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
    const offer = {
      id,
      name: "Scout",
      destination: "Local",
      existing: false,
      mcp: false,
    };
    await run(
      guest,
      "share",
      { id, through: 1, request: randomUUID(), text: "old route" },
      403,
    );
    const proposal = await run(guest, "add", offer, a && b ? 200 : 403);
    if (!a || !b) continue;
    const profile = proposal.profiles[0].id;
    await run(guest, "allow", { id, profile }, 403);
    const range = { id, profile, from: 1, through: 1 };
    await run(guest, "select", range, 409);
    await run(host, "allow", { id, profile });
    await run(host, "select", range, 409);
    const approved = await run(guest, "select", range);
    const selection = approved.profiles[0].selection.id;
    assert(!JSON.stringify(await run(host, "view")).includes(selection));
    const share = {
      id,
      profile,
      selection,
      request: randomUUID(),
      text: "reply",
      seen: 1,
      through: 999,
      role: "host-assistant",
    };
    await run(host, "share", share, 409);
    const result = await run(guest, "share", share);
    assert.equal(result.lines.at(-1).role, "guest-assistant");
    assert.equal(result.lines.at(-1).through, 1);
    assert(!JSON.stringify(result).includes(selection));
    assert.equal((await run(guest, "share", share)).lines.length, 2);
    await run(guest, "share", { ...share, request: randomUUID() }, 409);
  }
});
test("bounded selections, expiry, races, withdrawal, human chat", async () => {
  const { run, join, advance } = fixture();
  const id = await join();
  const add = {
    id,
    name: "One",
    destination: "Local",
    existing: false,
    mcp: false,
  };
  await run(host, "add", { ...add, name: "Bad\nName" }, 400);
  await run(host, "add", { ...add, mcp: true }, 400);
  const profile = (await run(host, "add", add)).profiles[0].id;
  await run(guest, "allow", { id, profile });
  const post = () =>
    run(guest, "post", { id, text: "hi", request: randomUUID() });
  await post();
  const range = { id, profile, from: 1, through: 1 };
  for (const bad of [
    { from: 0 },
    { from: 2 },
    { through: 2 },
    { through: "1" },
    { from: 0.5 },
  ])
    await run(host, "select", { ...range, ...bad }, 400);
  const select = async () =>
    (await run(host, "select", range)).profiles[0].selection.id;
  const expired = await select();
  advance(600000);
  const data = {
    id,
    profile,
    request: randomUUID(),
    text: "reviewed",
    selection: expired,
    seen: 1,
  };
  await run(host, "share", data, 409);
  const selection = await select();
  await run(host, "cancel", { id, profile, selection: expired }, 409);
  await post();
  await run(host, "share", { ...data, selection }, 409);
  const publish = () =>
    run(host, "share", { ...data, selection, seen: 2, request: randomUUID() });
  const results = await Promise.allSettled([publish(), publish()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    results.find((r) => r.status === "rejected").reason.message,
    /Assistant unavailable/,
  );
  assert.equal((await run(host, "view")).lines.length, 3);
  const final = await select();
  await run(guest, "withdraw", { id });
  await run(host, "share", { ...data, selection: final, seen: 3 }, 403);
  assert.deepEqual((await post()).profiles, []);
});
test("elapsed time preserves sub-second and multi-day boundaries", () => {
  assert.deepEqual([null, 0, 999, 1000, 1800000, 123456000, -1].map(elapsed), [
    "First message",
    "<1s",
    "<1s",
    "1s",
    "30m",
    "1d 10h 17m 36s",
    "Unknown gap",
  ]);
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

test("blank and whitespace reviews use the last selected speaker without extending the range", () => {
  const sample = {
    role: "host",
    lines: [
      { at: 100, role: "guest", text: "Selected" },
      { at: 200, role: "host", text: "Unselected" },
    ],
    from: 1,
    through: 1,
  };
  for (const q of ["", " \t\n"]) {
    const result = packet(sample, q);
    assert(result.includes("last speaker") && result.includes("Selected"));
    assert(!result.includes("Unselected"));
  }
  const explicit = packet(sample, "  Specific question  ");
  assert(
    explicit.includes("Specific question") &&
      !explicit.includes("last speaker"),
  );
});
