import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { parseDiscussion } from "../dist/discussion.js";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";

const discussion = {
  title: "Harbor Lights",
  hostName: "Mira",
  guestName: "Jonah",
  questions: Array.from({ length: 7 }, (_, i) => "Chapter " + (i + 1) + "?"),
};

test("only trimmed discussion fields and a fresh copy of seven single-line questions survive", () => {
  const source = {
    ...discussion,
    title: "  Harbor Lights  ",
    token: "omit",
    questions: [...discussion.questions],
  };
  const copy = parseDiscussion(source);
  source.questions[0] = "Changed";
  assert.deepEqual(copy, discussion);
  const limit = {
    title: "T".repeat(80),
    hostName: "H".repeat(32),
    guestName: "G".repeat(32),
    questions: Array(7).fill("Q".repeat(300)),
  };
  assert.deepEqual(parseDiscussion(limit), limit);
  for (const bad of [
    null,
    1,
    {},
    [],
    { ...discussion, guestName: "  " },
    { ...limit, title: limit.title + "!" },
    { ...limit, hostName: limit.hostName + "!" },
    { ...limit, guestName: limit.guestName + "!" },
  ])
    assert.equal(parseDiscussion(bad), null);
  for (const questions of [
    null,
    "1234567",
    Array(8).fill("q"),
    Array(6).fill("q"),
    [...Array(7)],
    ...["x\ny", "a\u007fb", "a\u2028b", {}, 3, "", "q".repeat(301)].map(
      (value) => [...discussion.questions.slice(1), value],
    ),
  ])
    assert.equal(parseDiscussion({ ...discussion, questions }), null);
});

for (const hosted of [true, false])
  test(
    (hosted ? "Hosted" : "Local") +
      " discussion stays outside consent, outsider views and closed records",
    async () => {
      const host = randomUUID(),
        guest = randomUUID(),
        store = new MemoryRepository();
      let delivered = 0;
      const service = build(
        { host, uuid: randomUUID, now: Date.now },
        store,
        hosted
          ? {
              async resolve() {
                delivered++;
                return { subject: guest, invitation: "link" };
              },
            }
          : undefined,
      );
      const call = (who, data) => service.handle(who, JSON.stringify(data));
      const invite = hosted
        ? { op: "invite", email: "guest@example.com", notify: true }
        : { op: "open", guest };
      assert.equal(
        (await call(host, { ...invite, discussion: {} })).status,
        400,
      );
      assert.equal(delivered, 0);
      assert.equal(await store.read(), undefined);
      const result = await call(host, {
        ...invite,
        discussion: { ...discussion, bookmark: 2 },
      });
      const { id, version } = result.body;
      assert.equal(result.status, 200);
      assert.equal(
        (await call(guest, { op: "view" })).body.discussion,
        undefined,
      );
      const active = await call(guest, {
        op: "join",
        id,
        version,
        discussion: { ...discussion, title: "Changed" },
      });
      assert.deepEqual(active.body.discussion, discussion);
      assert.deepEqual(active.body.lines, []);
      assert.deepEqual(
        (await call(host, { op: "view" })).body.discussion,
        discussion,
      );
      assert.equal((await call(randomUUID(), { op: "view" })).status, 403);
      await call(guest, { op: "leave", id });
      assert.equal((await store.read()).discussion, undefined);
    },
  );
