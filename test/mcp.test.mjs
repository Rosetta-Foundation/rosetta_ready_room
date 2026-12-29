import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { rehearsal } from "./local-fixture.mjs";
import { packet } from "../dist/typed/browser/prompt.js";

test("stdio MCP exposes one frozen slice and no write authority", async (t) => {
  const { call, host, guest, origin, post, select } = await rehearsal(t);
  const { p, view } = await select("First");
  const second = (await select("Second")).p;
  const file = p.connection.args[1];
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const { token } = JSON.parse(readFileSync(file, "utf8"));
  assert(!JSON.stringify(view).includes(token));
  const other = JSON.stringify(await call(guest, "view"));
  for (const value of [p.selection.id, file, token])
    assert(!other.includes(value));
  const client = new Client({ name: "rehearsal", version: "1" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({ ...p.connection, env: {} }));
  const list = await client.listTools();
  assert.deepEqual(
    list.tools.map((t) => t.name),
    ["read_selection"],
  );
  assert(list.tools[0].annotations.readOnlyHint);
  const read = (selectionId) =>
    client.callTool({ name: "read_selection", arguments: { selectionId } });
  const denied = async (id) => assert.equal((await read(id)).isError, true);
  await denied(second.selection.id);
  await post("added-later");
  const result = await read(p.selection.id);
  const text = result.content[0].text;
  const approved = packet({ ...view, from: 2, through: 2 }, "private-draft")
    .split("\n\n")
    .at(-1);
  assert.equal(text, JSON.stringify(JSON.parse(approved)));
  assert(text.includes("now at noon"));
  for (const value of [
    "outside-",
    "private-draft",
    "added-later",
    p.id,
    p.selection.id,
    view.id,
    token,
  ])
    assert(!text.includes(value));
  const res = await fetch(origin + "/room", {
    method: "POST",
    headers: {
      origin,
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: '{"op":"view"}',
  });
  assert.equal(res.status, 403);
  await call(guest, "remove", { profile: p.id });
  assert(!existsSync(file));
  await denied(p.selection.id);
  const response = await fetch(origin + "/read-selection", {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "x-selection": p.selection.id,
    },
  });
  assert.equal(response.status, 403);
  await post("still chatting");
  await call(host, "cancel", {
    profile: second.id,
    selection: second.selection.id,
  });
  assert(!existsSync(second.connection.args[1]));
  const third = (await select("Third")).p;
  await call(guest, "withdraw");
  assert(!existsSync(third.connection.args[1]));
  assert((await post("humans only")).lines.length === 6);
});

test("a retained connector credential stops working at expiry and close", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { call, host, select, origin } = await rehearsal(t);
  async function credential(name) {
    const { p } = await select(name);
    const { token } = JSON.parse(readFileSync(p.connection.args[1], "utf8"));
    return async () => {
      const response = await fetch(origin + "/read-selection", {
        method: "POST",
        headers: {
          "x-selection": p.selection.id,
          authorization: "Bearer " + token,
        },
      });
      await response.text();
      return response.status;
    };
  }
  const expired = await credential("Timer");
  assert.equal(await expired(), 200);
  t.mock.timers.tick(600000);
  assert.equal(await expired(), 403);
  const closed = await credential("Door");
  assert.equal(await closed(), 200);
  await call(host, "close");
  assert.equal(await closed(), 403);
});
