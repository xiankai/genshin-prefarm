// Version-cycle events: banners and Stygian Onslaught.

import { pad } from "./format.js";
import {
  SERVERS,
  DAY_MS,
  addDays,
  addMs,
  resetOn,
  tzSuffix,
} from "./time.js";

// Anchor: Luna I version Phase 1 start, server-local date. Every Genshin
// version since 3.3 has been a 42-day cycle starting on a Wednesday.
export const VERSION_ANCHOR_DATE = "2025-09-10";
export const VERSION_PERIOD_DAYS = 42;

// Each event has one or more occurrences per 42-day version cycle.
// offsetDays = days from Phase 1 start; hour = server-local unless utc.
export const EVENTS = {
  banner: {
    occurrences: [
      { name: "Banner P1", offsetDays: 0, hour: 3, utc: true },
      { name: "Banner P2", offsetDays: 20, hour: 18 },
    ],
  },
  stygian: {
    occurrences: [{ name: "Stygian", offsetDays: 7, hour: 10 }],
  },
};

// Every occurrence of an event falling in [from, to], in order. Versions
// are a fixed 42-day cycle, so this is the anchor plus whole periods.
export function eventOccurrences(eventKey, server, from, to) {
  const event = EVENTS[eventKey];
  const tz = tzSuffix(SERVERS[server].offset);
  const periodMs = VERSION_PERIOD_DAYS * DAY_MS;
  const out = [];
  for (const occ of event.occurrences) {
    const firstYmd = addDays(VERSION_ANCHOR_DATE, occ.offsetDays);
    const first = new Date(
      `${firstYmd}T${pad(occ.hour)}:00:00${occ.utc ? "+00:00" : tz}`,
    );
    const startCycle = Math.max(
      0,
      Math.ceil((from.getTime() - first.getTime()) / periodMs),
    );
    for (let n = startCycle; ; n += 1) {
      const date = addMs(first, n * periodMs);
      if (date > to) break;
      // `cycle` counts versions from the anchor, so together with the name
      // it identifies an occurrence the same way on every server.
      out.push({ key: eventKey, name: occ.name, date, cycle: n });
    }
  }
  return out.sort((a, b) => a.date - b.date);
}

// The soonest occurrence of each named occurrence, so the chart can
// guarantee every marker line appears at least once.
export function nextOccurrences(server, now) {
  const horizon = addMs(now, 2 * VERSION_PERIOD_DAYS * DAY_MS);
  const out = [];
  for (const key of Object.keys(EVENTS)) {
    const all = eventOccurrences(key, server, now, horizon);
    for (const occ of EVENTS[key].occurrences) {
      const found = all.find((o) => o.name === occ.name);
      if (found) out.push(found);
    }
  }
  return out;
}

export function nextBanner(server, now) {
  return upcomingBanners(server, now, 1)[0];
}

// ---- goal ----------------------------------------------------------------

// How many banners ahead you can pick: three versions' worth.
export const GOAL_BANNER_COUNT = 6;
export const GOAL_DATE_MAX_DAYS = 365;

export function upcomingBanners(server, now, count = GOAL_BANNER_COUNT) {
  const versions = Math.ceil(count / EVENTS.banner.occurrences.length) + 1;
  return eventOccurrences(
    "banner",
    server,
    now,
    addMs(now, versions * VERSION_PERIOD_DAYS * DAY_MS),
  ).slice(0, count);
}

// The key a banner is saved under: stable across servers and across
// visits, unlike its position in the list, which shifts as banners pass.
export function bannerGoalKey(banner) {
  return `banner:${banner.cycle}:${banner.name}`;
}

function isCalendarDate(ymd) {
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) && addDays(ymd, 0) === ymd;
}

// What you're saving for, from the saved choice:
//   "next"              the next banner, whichever that is
//   "banner:<cycle>:<name>"  one particular banner
//   "date:YYYY-MM-DD"   a date of your own, from that day's reset
// A choice that has passed, is too far off or can't be read falls back to
// the next banner, with `fallback` saying why.
export function resolveGoal(choice, server, now) {
  const next = () => {
    const banner = nextBanner(server, now);
    return { choice: "next", name: banner.name, date: banner.date, banner };
  };
  if (typeof choice !== "string" || choice === "next") return next();

  if (choice.startsWith("date:")) {
    const ymd = choice.slice(5);
    if (!isCalendarDate(ymd)) return { ...next(), fallback: "no-date" };
    const date = resetOn(ymd, server);
    if (date <= now) return { ...next(), fallback: "past" };
    const latest = addMs(now, (GOAL_DATE_MAX_DAYS + 1) * DAY_MS);
    if (date > latest) return { ...next(), fallback: "too-far" };
    return { choice, name: "your goal date", date, custom: true };
  }

  if (choice.startsWith("banner:")) {
    const banner = upcomingBanners(server, now).find(
      (b) => bannerGoalKey(b) === choice,
    );
    if (banner) return { choice, name: banner.name, date: banner.date, banner };
    return { ...next(), fallback: "past" };
  }
  return next();
}
