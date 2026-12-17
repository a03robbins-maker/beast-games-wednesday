import { test } from "node:test";
import assert from "node:assert/strict";
import { compareTracker, countryKey, parseTracker } from "./tracker-parse.ts";

const row = (nation: string, player: string, status: string, ep: string) =>
  `<tr data-status="x"><td><a href="#">${nation}</a></td><td><a href="#">${player}</a></td><td><span>${status}</span></td><td>${ep}</td><td>Some challenge</td></tr>`;
const page = `<html><table><thead><tr><th>Nation</th><th>Player</th><th>Status</th><th>Out Ep</th><th>How they went out</th></tr></thead><tbody>
${row("Malta 🇲🇹", "Ana Bee", "Eliminated (Ep 1)", "1")}
${row("St Lucia 🇱🇨", "Cy Dee", "Eliminated (Ep 3)", "3")}
${row("United States 🇺🇸", "Ed &amp; Fay", "Still in", "-")}
${row("Côte d&#8217;Ivoire", "Gus", "Eliminated (Ep 2)", "2")}
${row("Atlantis", "Nobody", "Still in", "-")}
</tbody></table></html>`;

test("nothing past the watched episode survives parsing", () => {
  const rows = parseTracker(page, 2);
  const lucia = rows.find((r) => r.nation === "St Lucia")!;
  assert.equal(lucia.outEp, null);                       // went out in Ep 3: unknown to the group yet
  assert.equal(JSON.stringify(rows).includes("Ep 3"), false);
  assert.equal(rows.find((r) => r.nation === "Malta")!.outEp, 1);
  assert.equal(rows.find((r) => r.player === "Ed & Fay")!.outEp, null);
  assert.equal(parseTracker(page, 0).every((r) => r.outEp === null), true);
});

test("country names match loosely", () => {
  assert.equal(countryKey("St Lucia"), countryKey("Saint Lucia"));
  assert.equal(countryKey("Côte d’Ivoire"), countryKey("Ivory Coast"));
  assert.equal(countryKey("USA"), countryKey("United States"));
  assert.equal(countryKey("Congo (Democratic Republic of the)"), countryKey("Democratic Republic of the Congo"));
  assert.equal(countryKey("Congo (Republic of the)"), countryKey("Congo"));
  assert.equal(countryKey("Saint Vincent & the Grenadines"), countryKey("Saint Vincent and the Grenadines"));
});

test("compare: stage new, flag conflicts, list unmatched", () => {
  const cs = ["Malta", "Saint Lucia", "United States", "Ivory Coast"].map((n, i) => ({ id: `c${i}`, name: n, country: n, status: "active", eliminated_episode: null }));
  // Published through 1 with Ep 1 marked "no eliminations"; watched through 2.
  const r = compareTracker(parseTracker(page, 2), cs, [], [1], 1, 2);
  assert.deepEqual(r.toStage.map((x) => [x.id, x.ep]), [["c3", 2]]);
  assert.deepEqual(r.conflicts.map((x) => x.nation), []);           // Ep 1 published as "no eliminations": your call stands
  // Not yet published: still flagged so you can check it.
  const r2 = compareTracker(parseTracker(page, 2), cs, [], [1], 0, 2);
  assert.deepEqual(r2.conflicts.map((x) => x.nation), ["Malta"]);
  assert.match(r2.conflicts[0].app, /no eliminations/);
  assert.deepEqual(r.unmatched, ["Atlantis"]);
});

test("already staged or published: no duplicate, no conflict", () => {
  const cs = [{ id: "m", name: "Malta", country: "Malta", status: "eliminated", eliminated_episode: 1 },
    { id: "i", name: "Ivory Coast", country: "Ivory Coast", status: "active", eliminated_episode: null }];
  const r = compareTracker(parseTracker(page, 2), cs, [{ contestant_id: "i", eliminated_episode: 2 }], [], 1, 2);
  assert.equal(r.toStage.length, 0);
  assert.equal(r.conflicts.length, 0);
});

test("layout change is an error, not a silent empty result", () => {
  assert.throws(() => parseTracker("<p>no table</p>", 2), /layout/);
});
