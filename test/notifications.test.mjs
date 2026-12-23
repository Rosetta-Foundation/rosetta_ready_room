import { test } from "node:test";
import assert from "node:assert/strict";
import { notifications } from "../dist/notifications.js";
function fixture() {
  let time = 1000;
  const rows = new Map(),
    posts = [];
  const feed = notifications(
    {
      read: async (pk) => structuredClone(rows.get(pk)),
      async put(row, prior) {
        if (rows.get(row.pk)?.revision !== prior) return false;
        rows.set(row.pk, row);
        return true;
      },
    },
    async (c) => posts.push(c),
    () => time,
  );
  const view = {
    status: 200,
    body: { status: "active", role: "host", id: "a", expires: 2000 },
  };
  return { feed, view, posts, advance: (n) => (time += n) };
}
test("only active authorized views receive short-lived single-use subscriptions", async () => {
  const { feed, view, advance, posts } = fixture();
  for (const wrong of [
    { status: 403, body: {} },
    { ...view, body: { ...view.body, status: "consent" } },
  ]) {
    assert.equal((await feed.issue(wrong, "a", 1800)).status, 403);
  }
  assert.equal((await feed.issue(view, "b", 1800)).status, 403);
  assert.equal((await feed.issue(view, "a", 999)).status, 403);
  assert(!(await feed.connect("not-a-ticket", "guest")));
  const { ticket } = (await feed.issue(view, "a", 1800)).body;
  const results = await Promise.all([
    feed.connect(ticket, "one"),
    feed.connect(ticket, "two"),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  await feed.changed("b");
  assert.deepEqual(posts, []);
  await feed.changed("a");
  assert.equal(posts.length, 1);
  const late = (await feed.issue(view, "a", 1800)).body.ticket;
  advance(21);
  assert(!(await feed.connect(late, "expired")));
  advance(780);
  await feed.changed("a");
  assert.equal(posts.length, 1);
});
test("reconnecting one seat cannot crowd out the other", async () => {
  const { feed, view, posts } = fixture();
  for (let i = 0; i < 8; i++) {
    const { ticket } = (
      await feed.issue(
        { ...view, body: { ...view.body, role: i ? "guest" : "host" } },
        "a",
        1900,
      )
    ).body;
    assert(await feed.connect(ticket, "socket" + i));
  }
  await feed.changed("a");
  assert.deepEqual(posts, [
    "socket0",
    "socket4",
    "socket5",
    "socket6",
    "socket7",
  ]);
});
