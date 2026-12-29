import { checkAppearance } from "./appearance.mjs";
import { checkEditor } from "./editor-browser.mjs";
import { liveFixture } from "./live-browser.mjs";
import { hosted } from "./hosted-browser.mjs";
import { chromium } from "playwright";
import { start } from "../scripts/local.mjs";
import assert from "node:assert/strict";
const { server, host, guest } = await start();
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await checkAppearance(browser, host);
  const h = await browser.newPage({
    viewport: { width: 1280, height: 940 },
    timezoneId: "America/Chicago",
    locale: "en-US",
  });
  const g = await browser.newPage({
    viewport: { width: 390, height: 844 },
    timezoneId: "America/New_York",
    locale: "en-US",
  });
  const errors = [];
  for (const page of [h, g]) {
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(7000);
  }
  await Promise.all([h.goto(host), g.goto(guest)]);
  await g.waitForSelector("#subject");
  await h.fill("#guest", await g.innerText("#subject"));
  await h.click("#discussionSetup summary");
  const upload = (data) =>
    h.setInputFiles("#discussionFile", {
      name: "sample.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await upload({});
  await h.getByText(/Choose a valid discussion/).waitFor();
  await h.click("#open");
  assert(await h.isVisible("#discussionFile"));
  await h.click("#clearFile");
  await h.click("#discussionSetup summary");
  const title = "The Far Shore";
  const questions = Array.from(
    { length: 7 },
    (_, i) => "Where does our reading of chapter " + (i + 1) + " begin?",
  );
  questions[4] = "<b>Whose chapter?</b>";
  await upload({
    title,
    guestName: "Jo",
    hostName: "Sam",
    questions,
    secret: "ignored",
  });
  await h.waitForSelector("#shareDiscussion");
  assert.equal(await h.locator("#filePreview li").count(), 7);
  await h.click("#open");
  assert(await h.isVisible("#shareDiscussion"));
  await h.check("#shareDiscussion");
  await h.check("#offer");
  await h.click("#setup button");
  await g.waitForSelector("#accept");
  assert(!(await g.isVisible("#topics")));
  assert(!(await g.textContent("body")).includes(title));
  await g.check("#accept");
  await g.click("#join");
  await h.waitForSelector("#text");
  const writes = [];
  for (const page of [h, g]) {
    page.on("request", (req) => {
      if (req.url().endsWith("/room") && req.postDataJSON().op !== "view")
        writes.push(req.postDataJSON().op);
    });
    assert.equal(await page.innerText("#heading"), title);
    assert.equal(await page.locator("#questions button").count(), 7);
    assert.equal(await page.locator("#questions b").count(), 0);
  }
  async function mark(page, i) {
    await page.click("#topics summary");
    await page.locator("#questions button").nth(i).click();
    assert.equal(await page.innerText("#mark span"), questions[i]);
    assert.equal(await page.locator("#north > .lit").count(), 1);
    assert(
      await page
        .locator("#north > g")
        .nth(i)
        .evaluate((e) => e.classList.contains("lit")),
    );
  }
  await mark(h, 5);
  for (let i = 0; i < 7; i++) await mark(g, i);
  assert.equal(await h.innerText("#mark span"), questions[5]);
  assert(
    await g
      .locator("#send")
      .evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight),
  );
  await g.click("#clearMark");
  assert.equal(await g.locator("#north .lit").count(), 0);
  await mark(g, 0);
  await g.reload();
  await g.waitForSelector("#topics");
  assert(!(await g.isVisible("#mark")));
  assert.deepEqual(writes, []);
  await h.fill("#text", "What does **history** mean to you?");
  await h.press("#text", "Enter");
  await g.waitForSelector("article strong");
  await g.fill("#text", "Is having a *record* enough?");
  await g.click("#send");
  await h.waitForSelector("article em");
  const times = await Promise.all(
    [h, g].map((page) =>
      page.locator("article time").evaluateAll((nodes) =>
        nodes.map((t) => ({
          iso: t.dateTime,
          title: t.title,
          local: t.textContent,
          correct: t.textContent.includes(
            new Date(t.dateTime).toLocaleTimeString(),
          ),
        })),
      ),
    ),
  );
  for (const [i, a] of times[0].entries()) {
    const b = times[1][i];
    assert.equal(a.iso, b.iso);
    assert.equal(a.title, b.title);
    assert(a.correct && b.correct);
    assert.notEqual(a.local, b.local);
  }
  console.log(
    "Same Temporal Loom timestamps and gaps in Chicago and New York",
    times.map((t) => t[0].local),
  );

  async function add(owner, peer, name, mcp = false) {
    await owner.click("#adding summary");
    await owner.fill("#name", name);
    await owner.fill("#destination", mcp ? "Local model" : "Codex");
    if (mcp) await owner.check("#mcp");
    await owner.click("#add button");
    await peer.getByRole("button", { name: "Allow", exact: true }).click();
    await owner
      .locator("#choose option")
      .filter({ hasText: name })
      .waitFor({ state: "attached" });
  }
  assert.equal(await g.isVisible("#sidebar"), false);
  await g.click("#jump");
  assert(await g.isVisible("#sidebar"));
  await add(h, g, "Addi");
  await add(h, g, "Scout", true);
  await add(g, h, "Reader", true);
  await g.click("#ask");
  await g.click("#approve");
  await g.waitForSelector("#connection");
  assert((await g.inputValue("#settings")).includes("mcp.mjs"));
  await g.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value) => (window.copiedFixture = value) },
    }),
  );
  assert.equal(await g.inputValue("#question"), "");
  assert((await g.inputValue("#packet")).includes("last speaker"));
  await g.fill("#question", "private-draft");
  const prompt = await g.inputValue("#packet");
  await g.click("#copy");
  await g.getByText(/Copied. Paste/).waitFor();
  assert.equal(await g.evaluate(() => window.copiedFixture), prompt);
  assert(!(await h.innerText("body")).includes("private-draft"));
  assert.equal(await h.innerText("#mark span"), questions[5]);
  assert(!prompt.includes(title) && !prompt.includes(questions[5]));
  assert(prompt.includes("**history**") && prompt.includes("*record*"));
  await h.fill("#text", "A new thought.");
  await h.click("#send");
  await g.getByText(/Newer messages/).waitFor();
  assert.equal(await g.inputValue("#packet"), prompt);
  await g.fill("#answer", "**A question** about the record.");
  assert(await g.isDisabled("#publish"));
  await g.check("#seen");
  await g.click("#publish");
  await h.waitForSelector(".guest-assistant");
  await h.click("#ask");
  await h.fill("#from", "2");
  await h.click("#approve");
  await h.waitForSelector("#answer");
  assert(!(await h.inputValue("#packet")).includes("**history**"));
  await h.check("#edited");
  await h.fill("#answer", "A *different* question.");
  await h.click("#publish");
  await g.waitForSelector(".host-assistant");
  for (const page of [h, g]) {
    const avatar = page.locator(".host-assistant .addi-avatar img");
    await avatar.waitFor();
    assert.equal(await avatar.evaluate((img) => img.naturalWidth), 160);
    assert.equal(await avatar.getAttribute("src"), "/addi.png");
    assert.equal(
      await page.locator(".guest-assistant img, .host img, .guest img").count(),
      0,
    );
    assert.equal(await page.locator("#profiles .addi-avatar").count(), 1);
  }
  assert(await g.evaluate(() => document.body.scrollWidth <= innerWidth));
  await h.screenshot({ path: "dist/host.png", fullPage: true });
  await g.screenshot({ path: "dist/guest.png", fullPage: true });
  await h.selectOption("#choose", { label: "Scout" });
  await h.click("#ask");
  assert.equal(await h.inputValue("#from"), "1");
  await h.click("#approve");
  await h.waitForSelector("#connection");
  await g
    .locator("#profiles > div")
    .filter({ hasText: "Scout" })
    .getByText("Revoke")
    .click();
  await h.waitForSelector("dialog", { state: "hidden" });
  assert.equal(await h.inputValue("#settings"), "");
  await h.click("#ask");
  assert.equal(await h.inputValue("#from"), "5");
  await h.press("#from", "Escape");
  await g.click("#ask");
  await g.click("#approve");
  await g.waitForSelector("#answer");
  h.once("dialog", (d) => d.accept());
  await h.click("#close");
  await g.getByText("Room closed").waitFor();
  assert.equal(await g.locator("article").count(), 0);
  assert.equal(await g.inputValue("#packet"), "");
  for (const page of [h, g]) {
    assert(!(await page.textContent("body")).includes(title));
    assert.equal(
      await page.locator("#questions button,#north .lit").count(),
      0,
    );
  }
  await Promise.all([g.reload(), h.reload()]);
  await g.waitForSelector("#subject");
  await h.fill("#guest", await g.innerText("#subject"));
  await h.check("#offer");
  await h.click("#setup button");
  await g.click("#join");
  await g.fill("#text", "Just us.");
  await g.press("#text", "Enter");
  await h.getByText("Just us.").waitFor();
  assert(!(await g.isVisible("#topics")) && !(await h.isVisible("#topics")));
  assert(!(await h.isVisible("#ask")) && !(await g.isVisible("#context")));
  await checkEditor(h, g);
  assert.deepEqual(errors, []);
  console.log(
    "Two contexts passed. Consent, independent handoff, frozen text, attribution, mobile layout, close and revocation verified.",
  );
  await h.close();
  await g.close();
  await hosted(browser, liveFixture());
} finally {
  await browser.close();
  server.close();
}
