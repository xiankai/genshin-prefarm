import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_CAP,
  resinOutlook,
  stockLine,
  weeklyBossCost,
} from "../js/resin.js";
import { companionAt, companionPlan } from "../js/companion.js";

const DAY = 86400000;
const now = new Date("2026-12-15T12:00:00Z");
const inDays = (n) => new Date(now.getTime() + n * DAY);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test("trounce costs 30 for the first three clears, 60 after", () => {
  assert.equal(weeklyBossCost(0), 0);
  assert.equal(weeklyBossCost(3), 90);
  assert.equal(weeklyBossCost(5), 210);
});

test("storage holds the 200 bar plus five Condensed", () => {
  assert.equal(STORAGE_CAP, 500);
});

test("a stock line climbs, fills, and wastes what's left over", () => {
  const line = stockLine(100, 60, now, inDays(10));
  near((line.fullAt - now) / DAY, 400 / 60);
  assert.equal(line.atGoal, 500);
  near(line.wasted, 100 + 600 - 500);
  near(line.at(inDays(1)), 160);
  assert.equal(line.emptyAt, null);
});

test("a falling stock line runs dry and wastes nothing", () => {
  const line = stockLine(90, -30, now, inDays(10));
  near((line.emptyAt - now) / DAY, 3);
  assert.equal(line.atGoal, 0);
  assert.equal(line.wasted, 0);
  assert.equal(line.fullAt, null);
});

test("outlook spreads trounce over the week and counts Condensed held", () => {
  const outlook = resinOutlook(
    { current: 80, condensed: 2, daily: 120, trounceRuns: 3 },
    now,
    inDays(30),
  );
  assert.equal(outlook.start, 200);
  near(outlook.spend, 120 + 90 / 7);
  near(outlook.plan.rate, 60 - 90 / 7);
  assert.equal(outlook.hoard.rate, 180);
  assert.ok(outlook.plan.wasted > 0);
  // Spending exactly this much a day lands at full on the goal.
  near(outlook.spendToAvoidWaste, 180 - 300 / 30);
  near(outlook.extraSpend, outlook.spendToAvoidWaste - outlook.spend);
});

test("nothing wasted means no extra spend is needed", () => {
  const outlook = resinOutlook(
    { current: 0, condensed: 0, daily: 160, trounceRuns: 0 },
    now,
    inDays(5),
  );
  assert.equal(outlook.plan.wasted, 0);
  assert.equal(outlook.spendToAvoidWaste, null);
  assert.equal(outlook.extraSpend, 0);
  near(outlook.plan.atGoal, 100);
});

test("Condensed becomes craftable at 200, then every 60 after", () => {
  const outlook = resinOutlook(
    { current: 80, condensed: 3, daily: 0, trounceRuns: 0 },
    now,
    inDays(30),
  );
  // Holding 80 + 3×60 = 260: crafting #1 needs the stock at 200 + 3×60.
  assert.deepEqual(
    outlook.crafts.map((c) => [c.n, c.level]),
    [
      [1, 380],
      [2, 440],
    ],
  );
  near((outlook.crafts[0].at - now) / DAY, 120 / 180);
  near((outlook.crafts[1].at - now) / DAY, 180 / 180);
});

test("no crafts while spending outpaces regen", () => {
  const outlook = resinOutlook(
    { current: 0, condensed: 0, daily: 200, trounceRuns: 0 },
    now,
    inDays(5),
  );
  assert.deepEqual(outlook.crafts, []);
});

test("Companionship EXP pays on each hour mark", () => {
  const start = new Date(2026, 11, 15, 10, 20);
  const plan = companionPlan(0, 5, start);
  assert.equal(plan.payouts, 100);
  const firstTick = new Date(2026, 11, 15, 11, 0).getTime();
  assert.equal(plan.at.getTime(), firstTick + 99 * 3600000);
  assert.equal(companionPlan(500, 5, start).already, true);
  assert.equal(companionPlan(0, 0, start).at, null);
});

test("Companionship EXP at a date counts hour marks crossed", () => {
  const start = new Date(2026, 11, 15, 10, 20);
  const hour = 3600000;
  const firstTick = new Date(2026, 11, 15, 11, 0).getTime();
  assert.equal(companionAt(0, 5, start, new Date(firstTick - 1)), 0);
  assert.equal(companionAt(0, 5, start, new Date(firstTick)), 5);
  assert.equal(companionAt(0, 5, start, new Date(firstTick + 9 * hour)), 50);
  assert.equal(companionAt(480, 5, start, new Date(firstTick + 99 * hour)), 500);
  assert.equal(companionAt(120, 0, start, new Date(firstTick + 9 * hour)), 120);
});
