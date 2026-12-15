// Version-cycle events: banners and Stygian Onslaught.

import { pad } from "./format.js";
import { SERVERS, DAY_MS, addDays, addMs, tzSuffix } from "./time.js";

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
      out.push({ key: eventKey, name: occ.name, date });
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
  return eventOccurrences(
    "banner",
    server,
    now,
    addMs(now, 2 * VERSION_PERIOD_DAYS * DAY_MS),
  )[0];
}
