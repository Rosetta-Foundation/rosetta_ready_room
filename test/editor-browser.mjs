import assert from "node:assert/strict";
export async function checkEditor(h, g) {
  const draft = "Keep this 👓\nSecond line";
  const editor = h.locator("#text");
  await h.selectOption("#theme", "daylight");
  assert.equal(await g.inputValue("#theme"), "midnight");
  await h.click("#details");
  assert(!(await h.isVisible("#sidebar")));
  await editor.fill(draft);
  await editor.selectText();
  await h.click('[aria-label="Quote message 1"]');
  const q = await editor.inputValue();
  assert(q.startsWith(draft + "\n\n> **Guest · #1**"));
  await h.keyboard.type("My reply");
  assert.equal(await editor.inputValue(), q + "My reply");
  // A real range in the rendered message, as opposed to its Markdown source.
  await h
    .locator("article .prose p")
    .first()
    .evaluate((p) => {
      const r = document.createRange();
      r.setStart(p.firstChild, 0);
      r.setEnd(p.firstChild, 4);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    });
  await h.waitForSelector("#excerpt");
  await g.fill("#text", "Incoming reply");
  await g.click("#send");
  await h.getByText("Incoming reply", { exact: true }).waitFor();
  await h.click("#quoteText");
  const second = await editor.inputValue();
  assert.equal(second, q + "My reply\n\n> **Guest · #1**\n> Just\n\n");
  assert.equal(await editor.evaluate((e) => e.selectionStart), second.length);
  await h.click("#undo");
  assert.equal(await editor.inputValue(), q + "My reply");
  await editor.press("Control+Shift+z");
  assert.equal(await editor.inputValue(), second);
  await h.click("#showDraft");
  assert.equal(await h.locator("#draftPreview blockquote").count(), 2);
  await h.locator("#draftPreview .origin").first().click();
  assert.equal(
    await h.evaluate(() => document.activeElement.dataset.number),
    "1",
  );
  await h.click("#showDraft");
  await g.fill("#text", "A quiet sea\nThe stars 👓 above");
  await g.click("#send");
  const last = h.locator("article .prose p").last();
  await h.getByText(/The stars 👓 above/).waitFor();
  await last.evaluate((p) => {
    const r = document.createRange();
    r.setStart(p.firstChild, 2);
    r.setEnd(p.lastChild, 12);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  });
  await h.waitForSelector("#excerpt");
  await h.keyboard.press("Alt+q");
  assert.equal(
    await editor.inputValue(),
    second + "> **Guest · #3**\n> quiet sea\n> The stars 👓\n\n",
  );
  await editor.press("Control+z");
  assert.equal(await editor.inputValue(), second);
  await editor.fill("a".repeat(2499));
  await h.locator(".quote").first().click();
  assert.equal(await editor.inputValue(), "a".repeat(2499));
  assert.match(await h.innerText("#editStatus"), /too long/);
  await editor.fill("Format me");
  await editor.selectText();
  await h.click('[aria-label="Bold"]');
  assert.equal(await editor.inputValue(), "**Format me**");
  await editor.fill("Private");
  await editor.dispatchEvent("compositionstart");
  await g.fill("#text", "Long passage. ".repeat(90));
  await g.click("#send");
  await h.locator("article").nth(3).waitFor();
  const thread = h.locator("#thread");
  const position = await thread.evaluate((el) => {
    el.scrollTop = el.scrollHeight - el.clientHeight - 50;
    return el.scrollTop;
  });
  assert(position > 0);
  await g.fill("#text", "During composition");
  await g.click("#send");
  await h.getByText("During composition", { exact: true }).waitFor();
  assert.equal(await thread.evaluate((el) => el.scrollTop), position);
  await h.locator(".quote").first().click();
  assert.equal(await editor.inputValue(), "Private");
  await editor.dispatchEvent("compositionend");
  await editor.fill("");
  await h.locator(".quote").first().click();
  await h.click("#send");
  await g.locator(".origin").first().click();
  assert.equal(
    await g.evaluate(() => document.activeElement.dataset.number),
    "1",
  );
  assert.equal(await editor.inputValue(), "");
  assert(await h.isDisabled("#undo"));
  await g.selectOption("#theme", "harbor");
  await g.setViewportSize({ width: 320, height: 780 });
  assert(await g.evaluate(() => document.body.scrollWidth <= innerWidth));
  await g.locator(".quote").first().click();
  assert((await g.inputValue("#text")).includes("Guest · #1"));
  await g.click("#showDraft");
  await h.click("#details");
  h.once("dialog", (d) => d.accept());
  await h.click("#close");
  await g.getByText("Room closed").waitFor();
  assert.equal(await g.inputValue("#text"), "");
  assert.equal(await g.innerText("#draftPreview"), "");
  assert(await g.isDisabled("#undo"));
  console.log(
    "Theme, quotes, IME, draft preservation, review and cleanup passed.",
  );
}
