import { chromium } from "playwright";
import { start } from "../scripts/local.mjs";
import assert from "node:assert/strict";
const { server, host, guest } = await start();
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const h = await browser.newPage({ viewport: { width: 1280, height: 940 } });
  const g = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  for (const page of [h, g]) {
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(7000);
  }
  await Promise.all([h.goto(host), g.goto(guest)]);
  await g.waitForSelector("#subject");
  await h.fill("#guest", await g.innerText("#subject"));
  await h.check("#offer");
  await h.click("#setup button");
  await g.check("#accept");
  await g.click("#join");
  await h.waitForSelector("#text");
  await h.fill("#text", "What does **history** mean to you?");
  await h.press("#text", "Enter");
  await g.waitForSelector("article strong");
  await g.fill("#text", "Is having a *record* enough?");
  await g.click("#send");
  await h.waitForSelector("article em");
  assert.equal(await h.innerText("#ask"), "Ask Addi ↗");
  assert.equal(await g.innerText("#ask"), "Ask my assistant ↗");
  await g.click("#ask");
  const prompt = await g.inputValue("#packet");
  assert(prompt.includes("**history**") && prompt.includes("*record*"));
  await h.fill("#text", "A new thought.");
  await h.click("#send");
  await g.getByText(/New messages arrived/).waitFor();
  assert.equal(await g.inputValue("#packet"), prompt);
  await g.fill("#answer", "**A question** about the record.");
  await g.click("#publish");
  await h.waitForSelector(".guest-assistant");
  await h.click("#ask");
  await h.fill("#answer", "A *different* question.");
  await h.click("#publish");
  await g.waitForSelector(".host-assistant");
  assert(await g.evaluate(() => document.body.scrollWidth <= innerWidth));
  await h.screenshot({ path: "dist/host.png", fullPage: true });
  await g.screenshot({ path: "dist/guest.png", fullPage: true });
  await g.click("#ask");
  h.once("dialog", (d) => d.accept());
  await h.click("#close");
  await g.getByText("Room closed").waitFor();
  assert.equal(await g.locator("article").count(), 0);
  assert.equal(await g.inputValue("#packet"), "");
  assert.deepEqual(errors, []);
  console.log(
    "Two contexts passed. Consent, independent handoff, frozen text, attribution, mobile layout, close and revocation verified.",
  );
} finally {
  await browser.close();
  server.close();
}
