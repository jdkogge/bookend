// School dates as plain "YYYY-MM-DD" text, e.g. "2026-10-26".
//
// Using plain dates (not times) avoids time-zone surprises: a date
// entered on the Mac means the same day on the ThinkPad.

const pad = (n) => String(n).padStart(2, "0");

export function toDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toIso(date) {
  return date.toISOString().slice(0, 10);
}

// Today on this computer's calendar.
export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, days) {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIso(date);
}

// 0 = Sunday, 1 = Monday ... 6 = Saturday
export function weekday(iso) {
  return toDate(iso).getUTCDay();
}

export function isWeekend(iso) {
  const day = weekday(iso);
  return day === 0 || day === 6;
}

// The Monday of the week that `iso` falls in.
export function mondayOf(iso) {
  const day = weekday(iso);
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

// Every date from start to end, including both.
export function eachDay(start, end) {
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

const show = (iso, options) => toDate(iso).toLocaleDateString("en-US", { timeZone: "UTC", ...options });

// "Oct 26"
export function formatShort(iso) {
  return iso ? show(iso, { month: "short", day: "numeric" }) : "";
}

// "Mon Nov 2"
export function formatWithWeekday(iso) {
  return iso ? show(iso, { weekday: "short", month: "short", day: "numeric" }) : "";
}

// "Thursday, December 3"
export function formatLong(iso) {
  return iso ? show(iso, { weekday: "long", month: "long", day: "numeric" }) : "";
}

// "Oct 26 – Nov 20", or "Nov 2" for a single day
export function formatRange(start, end) {
  if (!end || start === end) return formatShort(start);
  return `${formatShort(start)} – ${formatShort(end)}`;
}

// "7:55" from "07:55"
export function formatTime(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)}`;
}
