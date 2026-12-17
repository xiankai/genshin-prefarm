import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bannerGoalKey,
  resolveGoal,
  upcomingBanners,
} from "../js/calendar.js";
import { resetOn } from "../js/time.js";

const now = new Date("2026-12-15T12:00:00Z");
const iso = (d) => d.toISOString();

test("the picker lists the next six banners in order", () => {
  const banners = upcomingBanners("asia", now);
  assert.equal(banners.length, 6);
  assert.deepEqual(
    banners.map((b) => b.name),
    ["Banner P1", "Banner P2", "Banner P1", "Banner P2", "Banner P1", "Banner P2"],
  );
  assert.equal(iso(banners[0].date), "2026-12-16T03:00:00.000Z");
  assert.equal(iso(banners[2].date), "2027-01-27T03:00:00.000Z");
});

test("no choice, or 'next', means the next banner", () => {
  for (const choice of [undefined, "next", "nonsense"]) {
    const goal = resolveGoal(choice, "asia", now);
    assert.equal(goal.choice, "next");
    assert.equal(iso(goal.date), "2026-12-16T03:00:00.000Z");
    assert.equal(goal.fallback, undefined);
  }
});

test("a chosen banner keeps its identity across servers", () => {
  const p2 = upcomingBanners("asia", now)[1];
  const key = bannerGoalKey(p2);
  assert.equal(
    iso(resolveGoal(key, "asia", now).date),
    iso(new Date("2027-01-05T18:00:00+08:00")),
  );
  // Same banner, different server: same version, its own local hour.
  assert.equal(
    iso(resolveGoal(key, "america", now).date),
    iso(new Date("2027-01-05T18:00:00-05:00")),
  );
});

test("a chosen banner that has started falls back to the next one", () => {
  const p1 = upcomingBanners("asia", now)[0];
  const later = new Date("2026-12-20T00:00:00Z");
  const goal = resolveGoal(bannerGoalKey(p1), "asia", later);
  assert.equal(goal.fallback, "past");
  assert.equal(goal.name, "Banner P2");
});

test("a custom date is measured to that day's server reset", () => {
  const goal = resolveGoal("date:2027-02-14", "europe", now);
  assert.equal(goal.custom, true);
  assert.equal(iso(goal.date), iso(resetOn("2027-02-14", "europe")));
});

test("a past or missing custom date falls back to the next banner", () => {
  assert.equal(resolveGoal("date:2026-12-01", "asia", now).fallback, "past");
  assert.equal(resolveGoal("date:", "asia", now).fallback, "no-date");
  assert.equal(resolveGoal("date:2027-13-45", "asia", now).fallback, "no-date");
});

test("a custom date over a year away falls back to the next banner", () => {
  assert.equal(resolveGoal("date:2027-12-15", "asia", now).custom, true);
  for (const ymd of ["2028-01-01", "9999-12-31"]) {
    const goal = resolveGoal(`date:${ymd}`, "asia", now);
    assert.equal(goal.fallback, "too-far");
    assert.equal(iso(goal.date), "2026-12-16T03:00:00.000Z");
  }
});
