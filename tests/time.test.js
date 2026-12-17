import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  gameDayStart,
  gameMonthStart,
  gameWeekStart,
  resetOn,
} from "../js/time.js";

const at = (iso) => new Date(iso);
const same = (actual, iso) => assert.equal(actual.toISOString(), at(iso).toISOString());

test("game week turns over at Monday 04:00 server time, not midnight", () => {
  // 2026-12-14 is a Monday.
  same(
    gameWeekStart(at("2026-12-14T03:59:00+08:00"), "asia"),
    "2026-12-07T04:00:00+08:00",
  );
  same(
    gameWeekStart(at("2026-12-14T04:00:00+08:00"), "asia"),
    "2026-12-14T04:00:00+08:00",
  );
  same(
    gameWeekStart(at("2026-12-14T04:30:00-05:00"), "america"),
    "2026-12-14T04:00:00-05:00",
  );
  // Late Sunday still belongs to the week that began last Monday.
  same(
    gameWeekStart(at("2026-12-20T23:00:00+01:00"), "europe"),
    "2026-12-14T04:00:00+01:00",
  );
});

test("game day turns over at 04:00 server time", () => {
  same(
    gameDayStart(at("2026-12-15T02:00:00+08:00"), "asia"),
    "2026-12-14T04:00:00+08:00",
  );
  same(
    gameDayStart(at("2026-12-15T04:00:00+08:00"), "asia"),
    "2026-12-15T04:00:00+08:00",
  );
});

test("game month turns over on the 1st at 04:00 server time", () => {
  same(
    gameMonthStart(at("2027-01-01T03:00:00+08:00"), "asia"),
    "2026-12-01T04:00:00+08:00",
  );
  same(
    gameMonthStart(at("2027-01-01T04:00:00+08:00"), "asia"),
    "2027-01-01T04:00:00+08:00",
  );
  same(
    gameMonthStart(at("2026-12-15T12:00:00-05:00"), "america", 1),
    "2027-01-01T04:00:00-05:00",
  );
});

test("resetOn gives the 04:00 reset of a server-local date", () => {
  same(resetOn("2025-12-01", "america"), "2025-12-01T04:00:00-05:00");
  same(resetOn("2025-12-01", "asia"), "2025-12-01T04:00:00+08:00");
});

test("addDays does calendar maths on date strings", () => {
  assert.equal(addDays("2025-09-10", 20), "2025-09-30");
  assert.equal(addDays("2026-12-25", 10), "2027-01-04");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
