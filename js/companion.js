// Companionship EXP from the Serenitea Pot.

import { HOUR_MS, addMs } from "./time.js";

// Companionship EXP is what actually raises a character's Friendship
// Level: 5/hr at 12,000 Adeptal Energy, capped at 500 at Trust Rank 10.
export const COMPANION_CAP = 500;
export const COMPANION_RATE_DEFAULT = 5;

// Tubby pays out on each hour mark, so what matters is how many marks you
// cross rather than how many whole hours elapse.
export function companionPlan(current, rate, now) {
  if (current >= COMPANION_CAP) return { already: true, at: now };
  if (rate <= 0) return { at: null };
  const payouts = Math.ceil((COMPANION_CAP - current) / rate);
  const firstTick = new Date(now.getTime());
  firstTick.setMinutes(0, 0, 0);
  firstTick.setHours(firstTick.getHours() + 1);
  return {
    payouts,
    at: addMs(firstTick, (payouts - 1) * HOUR_MS),
  };
}

// How much you'll be holding at `date`: one payout per hour mark crossed
// after `now`, up to the cap.
export function companionAt(current, rate, now, date) {
  if (date <= now || rate <= 0) return Math.min(COMPANION_CAP, current);
  const firstTick = new Date(now.getTime());
  firstTick.setMinutes(0, 0, 0);
  firstTick.setHours(firstTick.getHours() + 1);
  const marks =
    date < firstTick
      ? 0
      : Math.floor((date.getTime() - firstTick.getTime()) / HOUR_MS) + 1;
  return Math.min(COMPANION_CAP, current + marks * rate);
}
