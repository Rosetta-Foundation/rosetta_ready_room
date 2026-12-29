import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { dialogue } from "../dist/typed/browser/prompt.js";

// Local rehearsal only. The desktop operator controls both seats and the filesystem.
// A grant identifies one selection, never the owner's chat session.
export function grants(app, origin) {
  const directory = mkdtempSync(join(tmpdir(), "ready-room-"));
  const entries = new Map();
  function discard(key) {
    const item = entries.get(key);
    if (!item) return;
    entries.delete(key);
    clearTimeout(item.timer);
    rmSync(item.file, { force: true });
  }
  function cleanup() {
    for (const key of entries.keys()) discard(key);
    rmSync(directory, { recursive: true, force: true });
    process.off("exit", cleanup);
  }
  process.once("exit", cleanup);
  function attach(subject, room) {
    for (const [key, entry] of entries) {
      if (
        room.status === "closed" ||
        (entry.subject === subject &&
          !room.profiles?.some((p) => p.selection?.id === key)) ||
        (room.id === entry.room &&
          !room.profiles?.some((p) => p.id === entry.profile))
      )
        discard(key);
    }
    for (const p of room.profiles ?? []) {
      if (!p.mcp || !p.approved || !p.selection || p.owner !== room.role)
        continue;
      const key = p.selection.id;
      if (!entries.has(key)) {
        const token = randomBytes(32).toString("base64url");
        const file = join(directory, key + ".json");
        writeFileSync(file, JSON.stringify({ origin, token }), {
          mode: 0o600,
          flag: "wx",
        });
        const timer = setTimeout(
          () => discard(key),
          Math.max(0, p.selection.expiresAt - Date.now()),
        ).unref();
        entries.set(key, {
          subject,
          room: room.id,
          profile: p.id,
          token,
          file,
          timer,
        });
      }
      p.connection = {
        command: process.execPath,
        args: [
          fileURLToPath(new URL("./mcp.mjs", import.meta.url)),
          entries.get(key).file,
        ],
      };
    }
  }
  async function read(key, authorization) {
    const entry = entries.get(key);
    if (!entry || authorization !== "Bearer " + entry.token) return;
    const { body: room } = await app.handle(entry.subject, '{"op":"view"}');
    if (room.status !== "active" || room.id !== entry.room || !room.assistants)
      return;
    const profile = room.profiles.find((p) => p.id === entry.profile);
    const s = profile?.selection;
    if (
      !profile?.approved ||
      !profile.mcp ||
      s?.id !== key ||
      s.expiresAt <= Date.now() ||
      !entries.has(key)
    )
      return;
    return dialogue(room.lines, s.from, s.through);
  }
  return { attach, read, cleanup };
}
