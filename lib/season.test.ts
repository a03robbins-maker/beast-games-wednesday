import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rankStandings, pickNextEvent, buildIcs, googleCalendarUrl, youtubeId, buildTicker,
  ordinal, isMessageKey, type Standing,
} from "./season.ts";
import { fromLocalInput, toLocalInput, formatTime, formatBB } from "./format.ts";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const old = "2026-12-01T00:00:00Z";
const s = (name: string, balance: number, extra: Partial<Standing> = {}): Standing => ({
  user_id: name, display_name: name, avatar_url: null, joined_at: old, balance,
  balance_week_ago: balance, settled: 0, correct: 0, bailouts: 0, champion_id: null, ...extra,
});

test("ties share a rank and the next rank skips", () => {
  const r = rankStandings([s("a", 900), s("b", 1200), s("c", 1200), s("d", 100)], NOW);
  assert.deepEqual(r.map((x) => [x.display_name, x.rank]), [["b", 1], ["c", 1], ["a", 3], ["d", 4]]);
});

test("crown for first, clown for last, only with 3+ players", () => {
  const r = rankStandings([s("a", 1500), s("b", 1000), s("c", 200)], NOW);
  assert.equal(r[0].crown, true);
  assert.equal(r[0].title, "The People's Champion");
  assert.equal(r[2].clown, true);
  assert.equal(r[2].title, "Generational Fumbler");
  const two = rankStandings([s("a", 1500), s("b", 1000)], NOW);
  assert.equal(two[1].clown, false);
});

test("nobody gets a crown or clown when everyone is tied", () => {
  const r = rankStandings([s("a", 1000), s("b", 1000), s("c", 1000)], NOW);
  assert.ok(r.every((x) => !x.crown && !x.clown && x.rank === 1));
  assert.ok(r.every((x) => x.title === "Professional Guesser"));
});

test("weekly change compares to last week's ranks; newcomers have none", () => {
  const r = rankStandings([
    s("a", 2000, { balance_week_ago: 900 }),
    s("b", 1000, { balance_week_ago: 1100 }),
    s("new", 1500, { joined_at: "2027-01-09T00:00:00Z", balance_week_ago: 0 }),
  ], NOW);
  const by = Object.fromEntries(r.map((x) => [x.display_name, x]));
  assert.equal(by.a.change, 1);      // was 2nd, now 1st
  assert.equal(by.b.change, -2);     // was 1st, now 3rd
  assert.equal(by.new.change, null);
});

test("titles: oracle, menace, devastated", () => {
  const r = rankStandings([
    s("top", 3000),
    s("oracle", 1500, { settled: 4, correct: 3 }),
    s("menace", 1400, { settled: 5, correct: 1 }),
    s("bailed", 1300, { bailouts: 1 }),
    s("last", 100),
  ], NOW);
  const t = Object.fromEntries(r.map((x) => [x.display_name, x.title]));
  assert.equal(t.oracle, "The Oracle");
  assert.equal(t.menace, "Financial Menace");
  assert.equal(t.bailed, "Financially Devastated");
  assert.equal(r.find((x) => x.display_name === "oracle")!.accuracy, 0.75);
});

test("next event advances once a party has ended (5 hours after start)", () => {
  const ev = [
    { id: "1", starts_at: "2026-12-17T00:00:00Z" },
    { id: "2", starts_at: "2026-12-24T00:00:00Z" },
  ];
  assert.equal(pickNextEvent(ev, Date.parse("2026-12-16T12:00:00Z"))?.id, "1");
  assert.equal(pickNextEvent(ev, Date.parse("2026-12-17T03:00:00Z"))?.id, "1"); // during party
  assert.equal(pickNextEvent(ev, Date.parse("2026-12-17T05:30:00Z"))?.id, "2");
  assert.equal(pickNextEvent(ev, Date.parse("2027-02-01T00:00:00Z")), null);
});

test("calendar file is valid and escapes text", () => {
  const ics = buildIcs({
    id: "e1", title: "Premiere Night", startsAt: "2026-12-17T00:00:00Z",
    location: "12 Main St, Apt 3; buzz #4", description: "Bring chips", url: "https://x.test/event",
  }, new Date("2026-12-01T00:00:00Z"));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261217T000000Z\r\n/);
  assert.match(ics, /DTEND:20261217T030000Z\r\n/);
  assert.ok(ics.includes("LOCATION:12 Main St\\, Apt 3\\; buzz #4\r\n"));
  assert.match(ics, /END:VCALENDAR\r\n$/);
  const g = googleCalendarUrl({ id: "e1", title: "T", startsAt: "2026-12-17T00:00:00Z", url: "https://x.test" });
  assert.match(g, /dates=20261217T000000Z%2F20261217T030000Z/);
});

test("youtube id parsing", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube.com/embed/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://evil.example/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(youtubeId("javascript:alert(1)"), null);
  assert.equal(youtubeId(null), null);
});

test("ticker always has items and uses real events", () => {
  const t = buildTicker({
    leaderName: "Sam", eliminated: [{ number: 42, name: "Pat" }],
    resolved: [{ prompt: "Who wins?", answer: "Red", winners: 3, losers: 2 }],
  });
  assert.ok(t.some((x) => x.includes("SAM LEADS")));
  assert.ok(t.some((x) => x.includes("#42 PAT ELIMINATED")));
  assert.ok(t.some((x) => x.includes("3 profited, 2 devastated")));
  assert.ok(buildTicker({}).length >= 2);
});

test("Central Time conversion round-trips, including across DST", () => {
  assert.equal(fromLocalInput("2026-12-16T18:00"), "2026-12-17T00:00:00.000Z"); // CST = UTC-6
  assert.equal(fromLocalInput("2026-07-01T18:00"), "2026-07-01T23:00:00.000Z"); // CDT = UTC-5
  assert.equal(toLocalInput("2026-12-17T00:00:00.000Z"), "2026-12-16T18:00");
  assert.equal(formatTime("2026-12-17T00:00:00.000Z"), "6:00 PM CT");
});

test("small helpers", () => {
  assert.equal(formatBB(1250), "1,250 BB");
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal),
    ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st"]);
  assert.equal(isMessageKey("prediction"), true);
  assert.equal(isMessageKey("__proto__"), false);
  assert.equal(isMessageKey("toString"), false);
});
