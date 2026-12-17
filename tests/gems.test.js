import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ASCENSION_COST,
  ASCENSION_SLIVERS,
  asGems,
  benchSteps,
  gemPlan,
  poolValue,
} from "../js/gems.js";

const empty = { slivers: 0, fragments: 0, chunks: 0, gemstones: 0 };

test("one ascension is worth 271 Slivers", () => {
  assert.equal(poolValue(ASCENSION_COST), ASCENSION_SLIVERS);
});

test("a value spells back out as the largest gems", () => {
  assert.deepEqual(asGems(271), {
    gemstones: 10,
    chunks: 0,
    fragments: 0,
    slivers: 1,
  });
});

test("bench ladder runs bottom rung first and feeds each step above", () => {
  assert.deepEqual(
    benchSteps(271).map((s) => [s.tier.key, s.total]),
    [
      ["slivers", 271],
      ["fragments", 90],
      ["chunks", 30],
      ["gemstones", 10],
    ],
  );
  assert.deepEqual(benchSteps(0), []);
});

test("nothing held: the whole ascension is short", () => {
  const plan = gemPlan(empty, empty, 0, {});
  assert.equal(plan.deficit, 271);
  assert.equal(plan.dustShort, 271);
  assert.equal(plan.packs, 28);
  assert.equal(plan.stardust, 140);
  assert.equal(plan.bossRuns, 32);
  assert.equal(plan.complete, false);
});

test("free gems on release come off the requirement", () => {
  const plan = gemPlan(empty, empty, 0, { trial: true, quest: true });
  assert.equal(plan.required, 259);
});

test("off-element gems close the gap at a Dust cost", () => {
  const plan = gemPlan(
    { ...empty, slivers: 1, fragments: 33 },
    { ...empty, gemstones: 8 },
    50,
    {},
  );
  assert.equal(plan.owned, 100);
  assert.equal(plan.offElement, 216);
  assert.equal(plan.deficit, 171);
  assert.equal(plan.dustShort, 121);
  assert.equal(plan.packs, 13);
  assert.equal(plan.stardust, 65);
  assert.equal(plan.farmDeficit, 0);
  assert.equal(plan.complete, true);
});
