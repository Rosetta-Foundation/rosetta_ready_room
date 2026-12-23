// Optional integration check. Real Codex transport, two disposable threads,
// loopback-only synthetic model responses and no inherited account configuration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { rehearsal } from "./local-fixture.mjs";

function rpc(proc) {
  const stream = createInterface({ input: proc.stdout })[
    Symbol.asyncIterator
  ]();
  let id = 0;
  return async (method, params = {}, notification = false) => {
    const seq = ++id;
    if (!notification)
      proc.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          method,
          params,
          ...(method === "initialized" ? {} : { id: seq }),
        }) + "\n",
      );
    if (method === "initialized") return;
    for (;;) {
      const message = await stream.next();
      assert(!message.done, "Codex exited early");
      const value = JSON.parse(message.value);
      if (notification && value.method === method) return value.params;
      if (!notification && value.id === seq) {
        assert(!value.error, method + " failed " + value.error?.code);
        return value.result;
      }
    }
  };
}
test(
  "native MCP read and pinned thread resume, synthetic model only",
  { timeout: 45000 },
  async (t) => {
    const { select, call, guest, host } = await rehearsal(t);
    const { p } = await select("Test");
    const home = mkdtempSync(join(tmpdir(), "room-test-"));
    const profile = join(home, ".codex"),
      cwd = join(home, "project");
    mkdirSync(profile);
    mkdirSync(cwd);
    const history = [];
    const fact = "The ferry for " + randomUUID() + " used to leave at sunrise.";
    const control = "unrelated-" + randomUUID();
    const correction = "the crossing is now at noon";
    const stub = createServer(async (req, res) => {
      if (req.method !== "POST" || req.url !== "/v1/responses") {
        res.writeHead(404);
        res.end();
        return;
      }
      let body = "";
      for await (const chunk of req) body += chunk;
      const words = JSON.stringify(JSON.parse(body).input);
      const flags = {
        prior: words.includes(fact),
        other: words.includes(control),
        newer: words.includes(correction),
      };
      history.push(flags);
      const text =
        flags.prior && flags.newer
          ? "Fixture combined sunrise and noon."
          : "Fixture received.";
      const response = { id: "fixture-" + history.length };
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (const event of [
        { type: "response.created", response },
        {
          type: "response.output_item.done",
          item: {
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text }],
          },
        },
        { type: "response.completed", response },
      ])
        res.write("data: " + JSON.stringify(event) + "\n\n");
      res.end();
    });
    await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
    let proc;
    const close = async () => {
      if (proc && proc.exitCode === null && !proc.signalCode) {
        const exited = new Promise((done) => proc.once("exit", done));
        proc.kill();
        const timer = setTimeout(() => proc.kill("SIGKILL"), 2500);
        await exited;
        clearTimeout(timer);
      }
    };
    t.after(async () => {
      await close();
      stub.close();
      rmSync(home, { recursive: true, force: true });
    });
    const quote = JSON.stringify;
    writeFileSync(
      join(profile, "config.toml"),
      [
        'model_provider = "fixture"',
        'model = "fixture"',
        'approval_policy = "never"',
        'sandbox_mode = "read-only"',
        "[model_providers.fixture]",
        'name = "fixture"',
        'base_url = "http://127.0.0.1:' + stub.address().port + '/v1"',
        'wire_api = "responses"',
        "[projects." + quote(cwd) + "]",
        'trust_level = "trusted"',
        "[analytics]",
        "enabled = false",
        "[mcp_servers.room]",
        "command = " + quote(p.connection.command),
        "args = " + quote(p.connection.args),
      ].join("\n"),
      { mode: 0o600 },
    );
    const launch = async () => {
      proc = spawn("codex", ["app-server", "--stdio"], {
        cwd,
        env: {
          HOME: home,
          CODEX_HOME: profile,
          PATH: process.env.PATH,
          LANG: "en_US.UTF-8",
          GIT_ALLOW_PROTOCOL: "file",
        },
        stdio: ["pipe", "pipe", "ignore"],
      });
      const request = rpc(proc);
      await request("initialize", {
        clientInfo: { name: "roomfixture", version: "1" },
        capabilities: { experimentalApi: true },
      });
      await request("initialized");
      return request;
    };
    let request = await launch();
    const start = async () =>
      (await request("thread/start", { cwd, modelProvider: "fixture" })).thread
        .id;
    async function turn(threadId, text) {
      const { turn } = await request("turn/start", {
        threadId,
        input: [{ type: "text", text }],
      });
      const event = await request("turn/completed", {}, true);
      assert.equal(event.threadId, threadId);
      assert.equal(event.turn.id, turn.id);
      assert.equal(event.turn.status, "completed");
    }
    const target = await start();
    await turn(target, fact);
    const unrelated = await start();
    assert.notEqual(target, unrelated);
    await turn(unrelated, control);
    await close();
    request = await launch();
    const resumed = await request("thread/resume", {
      threadId: target,
      cwd,
      modelProvider: "fixture",
    });
    assert.equal(resumed.thread.id, target);
    const read = () =>
      request("mcpServer/tool/call", {
        threadId: target,
        server: "room",
        tool: "read_selection",
        arguments: { selectionId: p.selection.id },
      });
    const result = await read();
    assert(!result.isError);
    const selected = result.content[0].text;
    assert(selected.includes(correction));
    await turn(target, "Review this quotation. " + selected);
    assert.deepEqual(history, [
      { prior: true, other: false, newer: false },
      { prior: false, other: true, newer: false },
      { prior: true, other: false, newer: true },
    ]);
    const other = await request("thread/read", {
      threadId: unrelated,
      includeTurns: true,
    });
    assert.equal(other.thread.turns.length, 1);
    assert(!JSON.stringify(other.thread).includes(correction));
    await call(guest, "remove", { profile: p.id });
    assert((await read()).isError);
    const view = await call(host, "view");
    assert.equal(view.lines.length, 3);
    assert(!JSON.stringify(view).includes(fact));
  },
);
