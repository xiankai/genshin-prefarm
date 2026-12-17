import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TRANSIENT_SOURCES,
  eventCycleWeek,
  eventResinWindow,
  monthlyClaimMondays,
  transientOpportunities,
} from "../js/transient.js";
import { resetOn } from "../js/time.js";

const at = (iso) => new Date(iso);
const iso = (d) => d.toISOString();
const source = (key) => TRANSIENT_SOURCES.find((s) => s.key === key);

const banner = at("2026-12-16T03:00:00Z");
const until = at("2027-01-10T00:00:00Z");

test("event cycle weeks count from the 2025-12-01 anchor", () => {
  assert.equal(eventCycleWeek(resetOn("2025-12-01", "asia"), "asia"), 1);
  assert.equal(eventCycleWeek(resetOn("2026-01-26", "asia"), "asia"), 9);
  assert.equal(eventCycleWeek(resetOn("2026-02-16", "asia"), "asia"), 12);
  assert.equal(eventCycleWeek(resetOn("2026-02-23", "america"), "america"), 1);
});

test("next event payout window is weeks 9-12 of the current cycle", () => {
  const window = eventResinWindow(at("2026-12-15T12:00:00Z"), [9, 12], "asia");
  assert.equal(iso(window.start), iso(resetOn("2026-12-28", "asia")));
  assert.equal(iso(window.end), iso(resetOn("2027-01-24", "asia")));
});

test("Realm Depot keeps the two latest copies that reach the banner", () => {
  const ops = transientOpportunities(
    source("realm"),
    banner,
    at("2026-12-15T12:00:00+08:00"),
    until,
    "asia",
  );
  const kept = ops.filter((o) => o.keep).map((o) => iso(o.monday));
  assert.deepEqual(kept, [
    iso(resetOn("2026-12-07", "asia")),
    iso(resetOn("2026-12-14", "asia")),
  ]);
  const thisWeek = ops.find((o) => o.isThisWeek);
  assert.equal(iso(thisWeek.expiry), iso(resetOn("2026-12-28", "asia")));
});

test("before Monday's 04:00 reset it is still last week", () => {
  // 03:30 on Monday server time: the new week's copy isn't buyable yet,
  // and the copy expiring at this reset is still alive.
  const now = at("2026-12-14T03:30:00+08:00");
  const ops = transientOpportunities(source("realm"), banner, now, until, "asia");
  const thisWeek = ops.find((o) => o.isThisWeek);
  assert.equal(iso(thisWeek.monday), iso(resetOn("2026-12-07", "asia")));
  const expiring = ops.find(
    (o) => iso(o.monday) === iso(resetOn("2026-11-30", "asia")),
  );
  assert.equal(iso(expiring.expiry), iso(resetOn("2026-12-14", "asia")));
  assert.equal(expiring.context, null);
});

test("Theater claims in the earliest week that survives to the target", () => {
  const picks = monthlyClaimMondays(
    banner,
    at("2026-12-15T12:00:00+08:00"),
    14,
    until,
    "asia",
  );
  assert.ok(picks.map(iso).includes(iso(resetOn("2026-12-07", "asia"))));
});

test("Theater months turn over on the 1st at the reset", () => {
  // 2027-02-01 and 2027-03-01 are both Mondays, so each month's first
  // week starts exactly on its reset and the week before doesn't count.
  const picks = monthlyClaimMondays(
    resetOn("2027-03-20", "america"),
    at("2027-03-01T12:00:00-05:00"),
    14,
    at("2027-03-31T00:00:00Z"),
    "america",
  );
  assert.deepEqual(picks.map(iso), [
    iso(resetOn("2027-02-22", "america")),
    iso(resetOn("2027-03-08", "america")),
  ]);
});
