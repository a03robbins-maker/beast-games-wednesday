import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allowanceFor, buildProfiles, computeAwards, flag, formatEpisodes, jackpotState, parseContestantList,
  parseEpisodes, parseResults, ratingFor, ratingNotice, type LedgerEntry, type Player,
} from "./economy.ts";

test("allowance: 50% of opening, capped at 1,500, rounded down to 50", () => {
  assert.deepEqual([100, 500, 1000, 2000, 3000, 10000, 1150, 149].map((b) => allowanceFor(b)), [50, 250, 500, 1000, 1500, 1500, 550, 50]);
});

test("BeastCredit bands", () => {
  assert.deepEqual([5000, 4999, 2000, 1000, 999, 500, 250, 249, 100, 99, 0].map((b) => ratingFor(b).code),
    ["AAA", "AA", "AA", "A", "BBB", "BBB", "CCC", "D", "D", "F", "F"]);
  assert.equal(ratingNotice("A", "AAA"), "BeastCredit suspects insider trading.");
  assert.equal(ratingNotice("D", "F"), "Your portfolio has become a humanitarian crisis.");
  assert.match(ratingNotice("BBB", "A")!, /competence/);
  assert.match(ratingNotice("A", "BBB")!, /alarmed/);
  assert.equal(ratingNotice("A", "A"), null);
});

test("jackpot state and miss-out amount", () => {
  const tiers = [
    { tier: 1, title: "The Blind Bet", amount: 100000, closes_at: "2026-12-16T08:00:00Z" },
    { tier: 2, title: "The Early Investor", amount: 40000, closes_at: "2026-12-23T08:00:00Z" },
  ];
  const s = jackpotState(tiers, Date.parse("2026-12-10T00:00:00Z"));
  assert.equal(s.current?.amount, 100000);
  assert.equal(s.missOut, 60000);
  assert.equal(jackpotState(tiers, Date.parse("2026-12-20T00:00:00Z")).missOut, 40000);
  assert.equal(jackpotState(tiers, Date.parse("2027-01-01T00:00:00Z")).closed, true);
});

test("episode parsing and formatting", () => {
  assert.deepEqual(parseEpisodes("1-3"), [1, 2, 3]);
  assert.deepEqual(parseEpisodes("4-7, 9"), [4, 5, 6, 7, 9]);
  assert.equal(parseEpisodes("3-1"), null);
  assert.equal(parseEpisodes("abc"), null);
  assert.equal(formatEpisodes([4, 5, 6, 7, 9]), "Episodes 4–7, 9");
  assert.equal(formatEpisodes([1]), "Episode 1");
});

test("flags", () => {
  assert.equal(flag("US"), "🇺🇸");
  assert.equal(flag(null), "");
  assert.equal(flag("USA"), "");
});

test("bulk contestant list", () => {
  const { rows, errors } = parseContestantList("# header\n7, Marcus Bell, United States, US\n23\tPriya Shah\tIndia\tIN\nLily Chen\n42,\n");
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { number: 7, name: "Marcus Bell", country: "United States", country_code: "US" });
  assert.deepEqual(rows[2], { number: null, name: "Lily Chen", country: null, country_code: null });
  assert.equal(errors.length, 1);
});

test("bulk results", () => {
  const cs = [{ id: "a", number: 7, name: "Marcus Bell" }, { id: "b", number: null, name: "Lily Chen" }];
  const { rows, errors } = parseResults("7, 2\nlily chen, ep 5, 12\nNobody, 1\n7, safe\n7, x", cs);
  assert.deepEqual(rows, [
    { contestant_id: "a", eliminated_episode: 2, finish_position: null },
    { contestant_id: "b", eliminated_episode: 5, finish_position: 12 },
    { contestant_id: "a", eliminated_episode: null, finish_position: null },
  ]);
  assert.equal(errors.length, 2);
});

const players: Player[] = ["Alex", "Bo", "Cy"].map((n, i) => ({ id: n, name: n, avatar_url: null, joined_at: "2026-12-01" }));
const L = (user_id: string, amount: number, kind: string, round_id: string | null, day: number): LedgerEntry =>
  ({ user_id, amount, kind, round_id, created_at: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z` });

test("profiles separate betting profit from jackpots, bailouts and transfers", () => {
  const ledger = [
    ...players.map((p) => L(p.id, 1000, "start", null, 1)),
    L("Alex", -500, "survival", "r1", 2), L("Alex", 300, "survival", "r2", 3), L("Alex", 100000, "jackpot", null, 9),
    L("Bo", -950, "survival", "r1", 2), L("Bo", 50, "bailout", "r2", 3), L("Bo", 2, "transfer", null, 4),
    L("Cy", 250, "prediction", "r1", 2), L("Cy", -2, "transfer", null, 4),
  ];
  const snaps = [1, 2].flatMap((batch) => players.map((p) => ({ batch, user_id: p.id, balance: batch === 1 ? 1000 : 900, rating: "A" })));
  const ps = buildProfiles(players, ledger, snaps, []);
  const by = Object.fromEntries(ps.map((p) => [p.id, p]));
  assert.equal(by.Alex.balance, 100800);
  assert.equal(by.Alex.bettingProfit, -200);
  assert.equal(by.Alex.jackpotWon, 100000);
  assert.equal(by.Alex.comeback, 300);
  assert.equal(by.Alex.worstRound, -500);
  assert.equal(by.Bo.bailouts, 1);
  assert.equal(by.Bo.assistance, 50);
  assert.equal(by.Bo.balance, 102);
  assert.equal(by.Bo.rating.code, "D");
  assert.equal(by.Cy.given, 2);
  assert.equal(by.Cy.change, 1248 - 1000);
  assert.deepEqual(ps.map((p) => p.rank), [1, 2, 3]);
  assert.equal(ps[0].crown, true);
  const awards = Object.fromEntries(computeAwards(ps).map((a) => [a.key, a.winners]));
  assert.deepEqual(awards.billionaire, ["Alex"]);
  assert.deepEqual(awards.wolf, ["Cy"]);
  assert.deepEqual(awards.gov, ["Bo"]);
  assert.deepEqual(awards.menace, ["Bo"]);
  assert.deepEqual(awards.paper, ["Bo"]);
  assert.deepEqual(awards.philanthropist, ["Cy"]);
  assert.deepEqual(awards.oracle, []);
});

test("ties share awards and the oracle is the earliest correct ticket", () => {
  const ledger = players.map((p) => L(p.id, 1000, "start", null, 1));
  const board = [
    { user_id: "Alex", jackpot: 40000, title: "The Early Investor", tier: 2, status: "winner", contestant: "X", created_at: "2026-12-20" },
    { user_id: "Bo", jackpot: 100000, title: "The Blind Bet", tier: 1, status: "winner", contestant: "X", created_at: "2026-12-12" },
  ];
  const ps = buildProfiles(players, ledger, [], board);
  assert.equal(ps.every((p) => p.rank === 1), true);
  assert.equal(ps.some((p) => p.crown), false);
  const awards = Object.fromEntries(computeAwards(ps).map((a) => [a.key, a.winners]));
  assert.equal(awards.billionaire.length, 3);
  assert.deepEqual(awards.oracle, ["Bo"]);
});
