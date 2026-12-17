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
