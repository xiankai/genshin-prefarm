// Original Resin, Condensed Resin and Trounce Domains.

import { fmtNum } from "./format.js";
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

// When your storage runs out of room, under three increasingly realistic
// assumptions. Headroom is everything you can still bank — the empty part
// of the resin bar plus every unused Condensed slot — and it fills at
// regen minus whatever you spend, so spending pushes the ceiling further
// away rather than bringing it closer.
export function resinPlan(current, condensed, daily, trounceRuns, now) {
  const headroom =
    RESIN_CAP - current + (MAX_CONDENSED - condensed) * RESIN_PER_CONDENSED;
  const trouncePerDay = weeklyBossCost(trounceRuns) / 7;
  const stages = [
    { key: "hoard", label: "hoarding", rate: RESIN_PER_DAY },
    {
      key: "daily",
      label: `${fmtNum(daily)}/day`,
      rate: RESIN_PER_DAY - daily,
    },
    {
      key: "trounce",
      label: `${trounceRuns}× trounce`,
      rate: RESIN_PER_DAY - daily - trouncePerDay,
    },
  ];
  for (const stage of stages) {
    stage.spend = RESIN_PER_DAY - stage.rate;
    stage.days = stage.rate > 0 ? headroom / stage.rate : Infinity;
    stage.at = stage.rate > 0 ? addMs(now, stage.days * DAY_MS) : null;
  }
  return { headroom, slots: MAX_CONDENSED - condensed, stages };
}

// The pile you're actually building: regen minus everything you spend,
// accumulated. Expressed as a fraction of total headroom, so it reaches
// the top exactly where the bar ends — that's the same moment.
export function savingsCurve(plan, current, now) {
  const realistic = plan.stages[plan.stages.length - 1];
  if (!(realistic.rate > 0) || plan.headroom <= 0) return null;

  const kept = (date) =>
    Math.min(
      plan.headroom,
      Math.max(0, ((date - now) / DAY_MS) * realistic.rate),
    );

  // The 200 in the bar fills before any of it can become Condensed, and
  // then one per 60 after that — the same reckoning as the readout.
  const condensed = [];
  for (let n = 1; n <= plan.slots; n += 1) {
    const need = RESIN_CAP - current + (n - 1) * RESIN_PER_CONDENSED;
    condensed.push({
      n,
      at: addMs(now, (need / realistic.rate) * DAY_MS),
    });
  }

  return {
    at: (date) => kept(date) / plan.headroom,
    say: (date) =>
      `Banked by then: ${fmtNum(kept(date))} of ${fmtNum(plan.headroom)}.`,
    condensed,
  };
}
