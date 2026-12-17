import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeEdition, RECAP_MARKER } from "./journal-merge.ts";

const lore = "You asked for lore. The Journal delivers.\n\n🇲🇹 The Maltese Missile…";

test("auto recap is appended below a manual edition", () => {
  const out = mergeEdition(lore, "Markets rally", "Everyone survived.");
  assert.ok(out.startsWith(lore));
  assert.ok(out.includes(RECAP_MARKER + "Markets rally"));
  assert.ok(out.endsWith("Everyone survived."));
});

test("regenerating replaces only the recap, never the manual text", () => {
  const once = mergeEdition(lore, "First", "One.");
  const twice = mergeEdition(once, "Second", "Two.");
  assert.ok(twice.startsWith(lore));
  assert.ok(!twice.includes("First"));
  assert.equal(twice.split(RECAP_MARKER).length, 2);
});

test("line breaks and emoji survive", () => {
  const out = mergeEdition("Line 1\nLine 2 🎉", "H", "B 💀");
  assert.ok(out.includes("Line 1\nLine 2 🎉"));
  assert.ok(out.includes("B 💀"));
});

test("stays under the size limit", () => {
  assert.ok(mergeEdition("x".repeat(19990), "H", "y".repeat(100)).length <= 20000);
});

import { insertLore, LORE_HEADING } from "./journal-merge.ts";

const ed = "## 📺 On the show\n\nNobody left.\n\n## Market recap\n\nMoney moved.\n\n## Outlook\n\nGrim.";

test("lore becomes one section, just before the Outlook, word for word", () => {
  const out = insertLore(ed, "The Syndicate meets at midnight 🕯️\nBring snacks.");
  assert.ok(out.startsWith("## 📺 On the show"));
  assert.ok(out.includes(`${LORE_HEADING}\n\nThe Syndicate meets at midnight 🕯️\nBring snacks.\n\n## Outlook`));
  assert.ok(out.endsWith("Grim."));
});

test("no lore leaves the edition alone; re-inserting doesn't duplicate", () => {
  assert.equal(insertLore(ed, "  "), ed);
  const once = insertLore(ed, "A");
  const twice = insertLore(once, "B");
  assert.equal(twice.split(LORE_HEADING).length, 2);
  assert.ok(twice.includes("\n\nB\n\n## Outlook"));
});

test("no Outlook: lore goes at the end", () => {
  assert.ok(insertLore("## Market recap\n\nX", "L").endsWith(`${LORE_HEADING}\n\nL`));
});
