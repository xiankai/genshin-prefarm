// Text formatting for dates, times, durations and counts. Everything is
// shown in the browser's own timezone; only the game maths runs on
// server time.

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function pad(n) {
  return String(n).padStart(2, "0");
}

export function fmtDay(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function fmtDate(date) {
  return `${WEEKDAYS[date.getDay()]} ${fmtDay(date)}`;
}

export function fmtTime(date) {
  const hour = date.getHours();
  return `${hour % 12 || 12}:${pad(date.getMinutes())}${hour < 12 ? "am" : "pm"}`;
}

export function fmtDateTime(date) {
  return `${fmtDate(date)}, ${fmtTime(date)}`;
}

export function fmtNum(n) {
  return Math.round(n).toLocaleString("en-US");
}

export function formatElapsed(minutes) {
  const total = Math.round(minutes);
  if (total < 1) return "less than a minute";
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  // Minutes are noise once we're talking in days.
  if (mins && !days) parts.push(`${mins}m`);
  return parts.join(" ") || "less than a minute";
}

export function formatGap(ms) {
  return formatElapsed(Math.abs(ms) / 60000);
}
