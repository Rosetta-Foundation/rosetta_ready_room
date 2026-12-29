import test from "node:test";
import assert from "node:assert/strict";
import { quoteDraft } from "../dist/typed/browser/quote.js";
import { marked } from "marked";

test("quoted passages stay attributed and entirely inside the block", () => {
  const q = quoteDraft(
    "unfinished  ",
    "**Example**",
    5,
    "one\r\n\r\ntwo **literal** <tag>\n[click](https://example.org)",
  );
  assert(q.startsWith("unfinished  \n\n> "));
  assert(q.endsWith("\n\n"));
  const html = marked.parse(q + "reply");
  assert.equal(html.match(/<blockquote>/g)?.length, 1);
  assert.match(html, /<strong>\*\*Example\*\* · #5<\/strong>/);
  assert(!html.includes("<a ") && !html.includes("<tag>"));
  assert.match(html, /<\/blockquote>\s*<p>reply<\/p>/);
});
test("repeated quotes keep every draft character and respect the length limit", () => {
  const q = quoteDraft("Draft\n", "One", 1, "👩🏾‍🚀 e\u0301 שלום");
  const draft = q + "My reply\n\n";
  const both = quoteDraft(draft, "Two", 2, "Second");
  assert(both.startsWith(draft));
  assert.equal(quoteDraft(draft, "Two", 2, "Second", both.length), both);
  assert.equal(quoteDraft(draft, "Two", 2, "Second", both.length - 1), null);
  assert.equal(quoteDraft("", "One", 1, "  "), null);
});
