// Recurring ways to obtain Transient Resin (each restores 60 resin on use).
//
// Every week and month here is a game week or month: it turns over at the
// 04:00 server reset, not at the browser's midnight.
//
// Expiry belongs to the item, not the source: a copy dies seven days after
// the Monday *following* the one you got it on. Every copy obtained in the
// same week therefore expires at the same moment — that week's Monday plus
// 14 days — no matter which day you claimed it.

import {
  WEEK_MS,
  addGameDays,
  gameMonthStart,
  gameWeekStart,
  resetOn,
} from "./time.js";

export const TRANSIENT_RESIN = 60;
export const TRANSIENT_EXPIRY_DAYS = 14;

// "To Temper Thyself and Journey Far" runs back-to-back 12-week cycles
// that begin on a Monday: 2025-12-01, 2026-02-23, 2026-05-18 and
// 2026-08-10 are all exactly 84 days apart.
export const EVENT_CYCLE_ANCHOR = "2025-12-01";
export const EVENT_CYCLE_WEEKS = 12;
// Transient Resin comes from the Tempered in Practice box, which opens the
// week after your eighth weekly training goal — so weeks 9-12 of the cycle.
export const EVENT_RESIN_WEEKS = [9, 12];
// A weekly training goal needs five daily goals, so the box can't be
// opened before the fifth day of the week — Friday.
export const EVENT_CLAIM_FROM_DAY = 5;
// How far before today to keep drawing copies, for cadence.
export const CONTEXT_WEEKS = 2;

export const TRANSIENT_SOURCES = [
  {
    key: "realm",
    name: "Realm Depot",
    short: "Realm Depot",
    sub: "Serenitea Pot · Trust Rank 6 · 1,200 Realm Currency each",
    meta: "+60 · 1/week",
    verb: "Buy",
    expiryDays: TRANSIENT_EXPIRY_DAYS,
    maxAtOnce: 2,
  },
  {
    key: "it",
    name: "Imaginarium Theater",
    short: "Theater",
    sub: "Reward for 6 Stella · a new season opens on the 1st of each month",
    meta: "+60 · 1/month",
    verb: "Claim",
    expiryDays: TRANSIENT_EXPIRY_DAYS,
    maxAtOnce: 2,
    monthly: true,
  },
  {
    key: "event",
    name: "Constellation Selector Event",
    short: "Temper Thyself",
    sub: '"To Temper Thyself and Journey Far" — needs eight weekly training goals done first',
    meta: "+60 · 1/week",
    verb: "Grab",
    expiryDays: TRANSIENT_EXPIRY_DAYS,
    maxAtOnce: 2,
    activeWeeks: EVENT_RESIN_WEEKS,
    claimFromDay: EVENT_CLAIM_FROM_DAY,
  },
];

// Imaginarium Theater runs one season per calendar month, opening on the
// 1st. Claiming earlier than you need to only shortens the copy's life —
// so for each month take the earliest week that still survives to the
// reference date, falling back to the last week of the month when none do.
export function monthlyClaimMondays(target, now, expiryDays, until, server) {
  const from = addGameDays(gameWeekStart(now, server), -CONTEXT_WEEKS * 7);
  const lastMonday = gameWeekStart(until, server);
  const out = [];

  let month = gameMonthStart(from, server);
  const lastMonth = gameMonthStart(lastMonday, server);
  while (month <= lastMonth) {
    const nextMonth = gameMonthStart(month, server, 1);
    // Weeks in which the clear could happen, i.e. those overlapping the month.
    const weeks = [];
    for (
      let week = gameWeekStart(month, server);
      week < nextMonth;
      week = addGameDays(week, 7)
    ) {
      if (addGameDays(week, 7) > month) weeks.push(week);
    }
    const pick =
      weeks.find((week) => addGameDays(week, expiryDays) > target) ||
      weeks[weeks.length - 1];
    // Deliberately not de-duplicated: the week straddling a month boundary
    // can host two different seasons' clears, which is how you end up
    // holding two of these at once.
    if (pick && pick >= from && pick <= lastMonday) out.push(pick);
    month = nextMonth;
  }
  return out;
}

function eventAnchor(server) {
  return gameWeekStart(resetOn(EVENT_CYCLE_ANCHOR, server), server);
}

// Which week of the constellation event's 12-week cycle a game week falls
// in, 1-based. Cycles run continuously, so this is pure modular arithmetic.
export function eventCycleWeek(monday, server) {
  const weeks = Math.round(
    (monday.getTime() - eventAnchor(server).getTime()) / WEEK_MS,
  );
  return (
    (((weeks % EVENT_CYCLE_WEEKS) + EVENT_CYCLE_WEEKS) % EVENT_CYCLE_WEEKS) + 1
  );
}

export function isEventResinWeek(monday, activeWeeks, server) {
  const week = eventCycleWeek(monday, server);
  return week >= activeWeeks[0] && week <= activeWeeks[1];
}

// The stretch of resin-paying weeks that hasn't finished yet, so the
// legend can say when the event is actually worth checking.
export function eventResinWindow(from, activeWeeks, server) {
  const anchor = eventAnchor(server);
  const [first, last] = activeWeeks;
  const length = last - first + 1;
  for (let cycle = 0; cycle < 200; cycle += 1) {
    const start = addGameDays(
      anchor,
      (first - 1 + cycle * EVENT_CYCLE_WEEKS) * 7,
    );
    const endExclusive = addGameDays(start, length * 7);
    if (endExclusive > from) {
      return { start, end: addGameDays(endExclusive, -1) };
    }
  }
  return null;
}

// Every chance to grab a copy of this source across the charted range,
// with the validity window each one would give you. `keep` marks the
// copies still valid at `target` — the next banner — which are the only
// ones worth hoarding. `monday` on each is the game week's Monday reset.
export function transientOpportunities(source, target, now, until, server) {
  // Some sources can't be redeemed until partway through their week.
  const claimOffset = (source.claimFromDay || 1) - 1;
  const thisMonday = gameWeekStart(now, server);
  const mondays = [];

  if (source.monthly) {
    mondays.push(
      ...monthlyClaimMondays(target, now, source.expiryDays, until, server),
    );
  } else {
    const inPlay = (monday) =>
      !source.activeWeeks ||
      isEventResinWeek(monday, source.activeWeeks, server);
    const from = addGameDays(thisMonday, -CONTEXT_WEEKS * 7);
    const lastMonday = gameWeekStart(until, server);
    for (
      let monday = from;
      monday <= lastMonday;
      monday = addGameDays(monday, 7)
    ) {
      if (inPlay(monday)) mondays.push(monday);
    }
  }

  const ops = mondays
    .map((monday) => {
      const available = addGameDays(monday, claimOffset);
      return {
        monday,
        available,
        // Weeks out from this one. Keyed to the calendar rather than to
        // this source's list, so copies from the same week match in colour.
        period: Math.round((monday.getTime() - thisMonday.getTime()) / WEEK_MS),
        alreadyHeld: available < now,
        // Everything claimed in a week shares one deadline, so the week's
        // Monday is the honest basis for the expiry.
        expiry: addGameDays(monday, source.expiryDays),
        isThisWeek: monday.getTime() === thisMonday.getTime(),
        keep: false,
      };
    })
    // Kept rather than dropped: a copy that's already dead, or that can't
    // be redeemed until after the banner, is drawn faded for context.
    .map((op) => ({
      ...op,
      context:
        op.expiry <= now ? "gone" : op.available > target ? "later" : null,
    }));

  // Of the windows that reach the banner, only the last few can be held at
  // the same time — take the latest ones. Strictly greater: a copy expiring
  // at the very moment of the banner is already gone by then.
  for (const op of ops
    .filter((o) => !o.context && o.expiry > target)
    .slice(-source.maxAtOnce)) {
    op.keep = true;
  }
  return ops;
}
