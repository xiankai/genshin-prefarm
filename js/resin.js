// Original Resin, Condensed Resin and Trounce Domains.

import { DAY_MS, addMs } from "./time.js";

export const MIN_PER_RESIN = 8;
export const RESIN_CAP = 200;
export const RESIN_PER_CONDENSED = 60;
export const MAX_CONDENSED = 5;
export const RESIN_PER_DAY = 1440 / MIN_PER_RESIN; // 180

// Trounce Domains are discounted for the first three clears each week.
export const WEEKLY_BOSS_RESIN = 30;
export const WEEKLY_BOSS_RESIN_FULL = 60;
export const WEEKLY_BOSS_DISCOUNTED = 3;
export const DAILY_SPEND_DEFAULT = 120;
export const WEEKLY_RUNS_DEFAULT = 3;

export function weeklyBossCost(runs) {
  const discounted = Math.min(runs, WEEKLY_BOSS_DISCOUNTED);
  return (
    discounted * WEEKLY_BOSS_RESIN +
    (runs - discounted) * WEEKLY_BOSS_RESIN_FULL
  );
}

// Everything you can hold: the 200 bar plus five Condensed at 60 each.
export const STORAGE_CAP = RESIN_CAP + MAX_CONDENSED * RESIN_PER_CONDENSED; // 500

function clampStock(n) {
  return Math.min(STORAGE_CAP, Math.max(0, n));
}

// Resin held over time at a steady net rate (resin per day): it climbs or
// falls in a straight line until it hits full or empty, then stays there.
// Past full, regen is thrown away; `wasted` is how much by `goal`.
export function stockLine(start, rate, now, goal) {
  const days = (goal - now) / DAY_MS;
  const unclamped = start + rate * days;
  let fullAt = null;
  let emptyAt = null;
  if (rate > 0) {
    fullAt = addMs(now, (Math.max(0, STORAGE_CAP - start) / rate) * DAY_MS);
  } else if (rate < 0) {
    emptyAt = addMs(now, (Math.max(0, start) / -rate) * DAY_MS);
  }
  return {
    rate,
    fullAt,
    emptyAt,
    atGoal: clampStock(unclamped),
    wasted: Math.max(0, unclamped - STORAGE_CAP),
    at: (date) => clampStock(start + rate * ((date - now) / DAY_MS)),
  };
}

// Where your resin stands between now and the goal. Trounce is a weekly
// cost, so it's spread over the week like the daily spend; the plan line
// is what you'll actually hold, and the hoard line is what holding back
// every point would give, for comparison.
export function resinOutlook(inputs, now, goal) {
  const { current, condensed, daily, trounceRuns } = inputs;
  const start = current + condensed * RESIN_PER_CONDENSED;
  const spend = daily + weeklyBossCost(trounceRuns) / 7;
  const plan = stockLine(start, RESIN_PER_DAY - spend, now, goal);
  const hoard = stockLine(start, RESIN_PER_DAY, now, goal);

  // The 200 in the bar fills before any of it can become Condensed, and
  // each free slot then takes 60 more.
  const crafts = [];
  if (plan.rate > 0) {
    for (let n = 1; n <= MAX_CONDENSED - condensed; n += 1) {
      const level = RESIN_CAP + (condensed + n - 1) * RESIN_PER_CONDENSED;
      if (level < start) continue;
      crafts.push({
        n,
        level,
        at: addMs(now, ((level - start) / plan.rate) * DAY_MS),
      });
    }
  }

  // The least you can spend a day and still not be full before the goal.
  const days = (goal - now) / DAY_MS;
  const spendToAvoidWaste =
    plan.wasted > 0 && days > 0
      ? RESIN_PER_DAY - (STORAGE_CAP - start) / days
      : null;

  return {
    start,
    spend,
    plan,
    hoard,
    crafts,
    spendToAvoidWaste,
    extraSpend:
      spendToAvoidWaste === null ? 0 : Math.max(0, spendToAvoidWaste - spend),
  };
}
