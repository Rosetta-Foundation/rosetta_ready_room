// Drive the deployed browser code through a fake authorization server.
// All URLs are intercepted. No identity service, DNS or real token is used.
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";

export async function hosted(browser, desktop) {
  const site = "https://room.invalid",
    domain = "https://login.invalid",
    api = "https://api.invalid",
    clientId = "test";
  const host = randomUUID(),
    guest = randomUUID(),
    store = new MemoryRepository();
  const service = build({ host, uuid: randomUUID, now: Date.now }, store, {
    async resolve(email, notify) {
      assert.equal(email, "reader+test@example.com");
      assert.equal(notify, true);
      return { subject: guest, invitation: "email" };
    },
  });
  const errors = [];
  const sockets = new Set();
  const updates = "wss://updates.invalid/live";
  const notify = () => {
    for (const socket of sockets) socket.send("changed");
  };
  const files = new Map([
    ["/", "index.html"],
    ["/client.js", "client.js"],
    ["/room.css", "room.css"],
    ["/addi.png", "addi.png"],
  ]);
  async function join(sub) {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    const token = randomUUID();
    const tickets = new Set();
    const lost = new Set(desktop?.dropAfterCommit ?? []);
    await page.routeWebSocket("wss://updates.invalid/**", (socket) => {
      const url = new URL(socket.url());
      assert(tickets.delete(url.searchParams.get("ticket")));
      assert(!socket.url().includes(token));
      sockets.add(socket);
      socket.onClose(() => sockets.delete(socket));
    });
    let challenge,
      expire = false,
      drop = false;
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = {
        "access-control-allow-origin": site,
        "access-control-allow-headers": "authorization, content-type",
        "access-control-allow-methods": "POST",
      };
      if (req.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      if (url.origin === site && files.has(url.pathname)) {
        const file = files.get(url.pathname);
        return route.fulfill({ path: "dist/site/" + file });
      }
      if (url.origin === site && url.pathname === "/config.json")
        return route.fulfill({ json: { domain, api, clientId, updates } });
      if (url.origin === domain && url.pathname === "/oauth2/authorize") {
        assert.equal(url.searchParams.get("redirect_uri"), site + "/");
        challenge = url.searchParams.get("code_challenge");
        const state = url.searchParams.get("state");
        return route.fulfill({
          contentType: "text/html",
          body:
            '<a href="' +
            site +
            "/?code=mock&amp;state=" +
            state +
            '">Continue</a>',
        });
      }
      if (url.origin === domain && url.pathname === "/oauth2/token") {
        const body = new URLSearchParams(req.postData());
        assert.equal(
          createHash("sha256")
            .update(body.get("code_verifier"))
            .digest("base64url"),
          challenge,
        );
        return route.fulfill({ headers, json: { access_token: token } });
      }
      if (url.origin === domain && url.pathname === "/logout") {
        assert.equal(url.searchParams.get("logout_uri"), site + "/");
        return route.fulfill({ body: "Signed out" });
      }
      if (url.origin === api && url.pathname === "/room") {
        assert.equal(req.headers().authorization, "Bearer " + token);
        if (expire) return route.fulfill({ status: 401, headers, json: {} });
        const op = req.postDataJSON().op;
        if (op === "listen") {
          const ticket = randomUUID();
          tickets.add(ticket);
          return route.fulfill({ headers, json: { ticket } });
        }
        const { status, body } = await service.handle(sub, req.postData());
        if (status === 200 && op !== "view") notify();
        if (status === 200 && lost.delete(op)) return route.abort("failed");
        if (drop && req.postDataJSON().op === "post") {
          drop = false;
          return route.abort("failed");
        }
        return route.fulfill({ status, headers, json: body });
      }
      if (url.pathname !== "/favicon.ico") errors.push("Unexpected route");
      return route.abort();
    });
    await page.goto(sub === host && desktop ? desktop.url : site);
    await page.click("#login");
    await page.click("a");
    await page.waitForURL(site + "/");
    return {
      page,
      expire: () => {
        expire = true;
        notify();
      },
      drop: () => (drop = true),
    };
  }
  const [h, g] = await Promise.all([join(host), join(guest)]);
  await h.page.fill("#guest", "reader+test@example.com");
  await h.page.check("#notify");
  await h.page.click("#discussionSetup summary");
  await h.page.setInputFiles("#discussionFile", {
    name: "example.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        title: "Field notes",
        hostName: "Alex",
        guestName: "Sam",
        questions: Array.from({ length: 7 }, (_, i) => "Prompt " + i),
      }),
    ),
  });
  await h.page.check("#shareDiscussion");
  h.page.once("dialog", (d) => d.accept());
  await h.page.check("#offer");
  await h.page.click("#setup button");
  await h.page.getByText(/Invitation requested/).waitFor();
  await g.page.check("#accept");
  await g.page.click("#join");
  await g.page.waitForSelector("#text");
  await g.page.getByText("Room connected", { exact: true }).waitFor();
  await g.page.click("#topics summary");
  await g.page.locator("#questions button").nth(3).click();
  await g.page.context().setOffline(true);
  await g.page.getByText(/Offline · waiting/).waitFor();
  await g.page.context().setOffline(false);
  await g.page.getByText("Room connected", { exact: true }).waitFor();
  await g.page.click("#adding summary");
  assert(!(await g.page.isVisible("#mcp")));
  g.drop();
  await g.page.fill("#text", "one delivery");
  await g.page.click("#send");
  await g.page.getByText(/before retrying/).waitFor();
  await g.page.click("#send");
  await h.page.getByText("one delivery").waitFor();
  assert.equal((await store.read()).lines.length, 1);
  assert.equal(await g.page.innerText("#mark span"), "Prompt 3");
  assert(!(await h.page.isVisible("#mark")));
  if (desktop) await desktop.review(h.page, g.page, store);
  const outsider = await join(randomUUID());
  await outsider.page.getByText("Access ended").waitFor();
  assert.equal(await outsider.page.locator("article").count(), 0);
  g.expire();
  await g.page.getByText("Access ended").waitFor();
  assert.equal(await g.page.locator("article").count(), 0);
  assert.equal(
    await g.page.locator("#questions button,#north .lit").count(),
    0,
  );
  assert(!(await g.page.textContent("body")).includes("Field notes"));
  assert.equal(
    await g.page.evaluate(() => sessionStorage.getItem("access")),
    null,
  );
  await h.page.click("#logout");
  await h.page.waitForURL(domain + "/logout*");
  await h.page.goto(site);
  await h.page.waitForSelector("#login");
  assert.equal(
    await h.page.evaluate(() => sessionStorage.getItem("access")),
    null,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Simulated hosted sign-in, retry, outsider, expiry and sign-out passed.",
  );
}
