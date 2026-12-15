// Two clocks run through this site.
//
// The browser's local clock is for display: gridlines, day columns and
// every date printed on the page.
//
// The game's clock is for anything the game resets: a game day starts at
// 04:00 server time, a game week on Monday at 04:00, a game month on the
// 1st at 04:00. Server offsets are fixed (no daylight saving), so moving
// between server days is plain millisecond arithmetic.

import { pad } from "./format.js";

export const MINUTE_MS = 60000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const WEEK_MS = 7 * DAY_MS;

export const RESET_HOUR = 4;

export const SERVERS = {
  asia: { label: "Asia", offset: 8 },
  europe: { label: "Europe", offset: 1 },
  america: { label: "America", offset: -5 },
};

export function addMs(date, ms) {
  return new Date(date.getTime() + ms);
}

// ---- local (display) clock ------------------------------------------

export function startOfDay(date) {
  const d = new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDaysLocal(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

// Monday (local, midnight) of the week containing `date`.
export function mondayOfWeek(date) {
  const d = startOfDay(date);
  const day = d.getDay(); // 0=Sun … 6=Sat
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return d;
}

// ---- calendar strings --------------------------------------------------

export function tzSuffix(offset) {
  const sign = offset >= 0 ? "+" : "-";
  return `${sign}${pad(Math.abs(offset))}:00`;
}

// Calendar arithmetic on a "YYYY-MM-DD" string, free of any timezone.
export function addDays(yyyyMmDd, days) {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

// ---- game (server reset) clock ----------------------------------------

// A game-clock Date is shifted so that its UTC fields read as the game
// calendar: midnight UTC on it is the server's 04:00 reset.
function shiftMs(server) {
  return (SERVERS[server].offset - RESET_HOUR) * HOUR_MS;
}

function toGame(date, server) {
  return new Date(date.getTime() + shiftMs(server));
}

function fromGame(game, server) {
  return new Date(game.getTime() - shiftMs(server));
}

// The reset that opens the given server-local calendar date.
export function resetOn(yyyyMmDd, server) {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return fromGame(new Date(Date.UTC(y, m - 1, d)), server);
}

// The daily reset at or before `date`.
export function gameDayStart(date, server) {
  const g = toGame(date, server);
  g.setUTCHours(0, 0, 0, 0);
  return fromGame(g, server);
}

// The Monday reset at or before `date`.
export function gameWeekStart(date, server) {
  const g = toGame(date, server);
  const back = (g.getUTCDay() + 6) % 7; // days since Monday
  g.setUTCHours(0, 0, 0, 0);
  g.setUTCDate(g.getUTCDate() - back);
  return fromGame(g, server);
}

// The reset on the 1st of the game month containing `date`, moved on by
// `monthsAhead` months.
export function gameMonthStart(date, server, monthsAhead = 0) {
  const g = toGame(date, server);
  return fromGame(
    new Date(Date.UTC(g.getUTCFullYear(), g.getUTCMonth() + monthsAhead, 1)),
    server,
  );
}

export function addGameDays(date, days) {
  return addMs(date, days * DAY_MS);
}

export function detectClosestServer(now = new Date()) {
  const browserOffsetHr = -now.getTimezoneOffset() / 60;
  let closest = "asia";
  let minDiff = Infinity;
  for (const [key, value] of Object.entries(SERVERS)) {
    const diff = Math.abs(value.offset - browserOffsetHr);
    if (diff < minDiff) {
      minDiff = diff;
      closest = key;
    }
  }
  return closest;
}
