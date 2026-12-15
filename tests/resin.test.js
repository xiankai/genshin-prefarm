import { test } from "node:test";
import assert from "node:assert/strict";
import { resinPlan, savingsCurve, weeklyBossCost } from "../js/resin.js";
import { companionPlan } from "../js/companion.js";

const DAY = 86400000;
const now = new Date("2026-12-15T12:00:00Z");

test("trounce costs 30 for the first three clears, 60 after", () => {
  assert.equal(weeklyBossCost(0), 0);
  assert.equal(weeklyBossCost(3), 90);
  assert.equal(weeklyBossCost(5), 210);
});

test("resin plan fills headroom at regen minus spending", () => {
  const plan = resinPlan(0, 0, 120, 3, now);
  assert.equal(plan.headroom, 500);
  assert.equal(plan.slots, 5);
  const [hoard, daily, trounce] = plan.stages;
  assert.equal(hoard.at - now, Math.round((500 / 180) * DAY));
  assert.equal(daily.rate, 60);
  assert.ok(Math.abs(trounce.rate - (60 - 90 / 7)) < 1e-9);
  assert.ok(trounce.at > daily.at);
});

test("spending at or above regen never fills", () => {
  const plan = resinPlan(0, 0, 180, 0, now);
  assert.equal(plan.stages[1].at, null);
  assert.equal(savingsCurve(plan, 0, now), null);
});

test("Condensed becomes craftable once the 200 is full, then every 60", () => {
  const plan = resinPlan(80, 3, 0, 0, now);
  assert.equal(plan.headroom, 120 + 2 * 60);
  const curve = savingsCurve(plan, 80, now);
  assert.deepEqual(
    curve.condensed.map((c) => (c.at - now) / DAY),
    [120 / 180, 180 / 180],
  );
  assert.equal(curve.at(new Date(now.getTime() + 10 * DAY)), 1);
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
