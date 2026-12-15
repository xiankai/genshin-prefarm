import { test } from "node:test";
import assert from "node:assert/strict";
import { eventOccurrences, nextBanner } from "../js/calendar.js";

const at = (iso) => new Date(iso);

test("next banner is Phase 1 at 03:00 UTC on the version day", () => {
  // 2026-12-16 is eleven 42-day versions after the 2025-09-10 anchor.
  const banner = nextBanner("asia", at("2026-12-15T12:00:00Z"));
  assert.equal(banner.name, "Banner P1");
  assert.equal(banner.date.toISOString(), "2026-12-16T03:00:00.000Z");
});

test("Phase 2 lands 20 days later at 18:00 server time", () => {
  const after = at("2026-12-16T03:00:01Z");
  assert.equal(
    nextBanner("asia", after).date.toISOString(),
    at("2027-01-05T18:00:00+08:00").toISOString(),
  );
  assert.equal(
    nextBanner("america", after).date.toISOString(),
    at("2027-01-05T18:00:00-05:00").toISOString(),
  );
});

test("Stygian Onslaught opens a week into the version", () => {
  const found = eventOccurrences(
    "stygian",
    "asia",
    at("2026-12-15T00:00:00Z"),
    at("2026-12-31T00:00:00Z"),
  );
  assert.deepEqual(
    found.map((e) => e.date.toISOString()),
    [at("2026-12-23T10:00:00+08:00").toISOString()],
  );
});

test("banners repeat every 42 days", () => {
  const found = eventOccurrences(
    "banner",
    "europe",
    at("2026-12-01T00:00:00Z"),
    at("2027-03-31T00:00:00Z"),
  ).filter((e) => e.name === "Banner P1");
  const days = found
    .slice(1)
    .map((e, i) => (e.date - found[i].date) / 86400000);
  assert.deepEqual(days, [42, 42]);
});
