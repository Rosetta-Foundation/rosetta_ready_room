import { start } from "../scripts/local.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function rehearsal(t) {
  const { server, host, guest } = await start();
  t.after(() => server.close());
  const { origin } = new URL(host);
  let id;
  async function call(url, op, extra = {}, status = 200) {
    const response = await fetch(origin + "/room", {
      method: "POST",
      headers: {
        origin,
        authorization: "Bearer " + new URL(url).hash.slice(1),
        "content-type": "application/json",
      },
      body: JSON.stringify({ op, id, ...extra }),
    });
    assert.equal(response.status, status, op);
    return response.json();
  }
  const { subject } = await call(guest, "view");
  const room = await call(host, "open", { guest: subject, assistants: true });
  id = room.id;
  await call(guest, "join", { version: room.version, assistants: true });
  const post = (text) => call(guest, "post", { request: randomUUID(), text });
  await post("outside-left");
  await post("Correction: the crossing is now at noon.");
  await post("outside-right");
  async function select(name) {
    const { profiles } = await call(host, "add", {
      name,
      destination: "Local simulator",
      existing: true,
      mcp: true,
    });
    const profile = profiles.at(-1).id;
    await call(guest, "allow", { profile });
    const view = await call(host, "select", {
      profile,
      from: 2,
      through: 2,
      question: "private-draft",
    });
    return { p: view.profiles.at(-1), view };
  }
  return { call, host, guest, origin, post, select };
}
