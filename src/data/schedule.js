// The school schedule: bell schedule, rotation groups, rotations,
// no-school days, and quarters (terms).
//
// period:      { id, name, start, end }            e.g. "Period 1", "07:55", "08:55"
// group:       { id, name, slots: [{ periodId, classId }] }
//              the classes that come together, and in which period
// rotation:    { id, number, start, end, groupId }  a stretch of school days
//              when one group's classes come every day
// noSchoolDay: { id, start, end, label }           end = start for one day
// term:        { id, name, start, end }            a quarter, e.g. "Q3"
//
// Three kinds of schedule share this one model:
//   regular    the same classes every day. One group; add a block (e.g.
//              a semester) only if classes change during the year.
//   cycle      A/B or Day 1..N. Group slots also say which cycle day.
//              The cycle moves forward one step per school day.
//   rotations  groups of classes take turns, each for a block of weeks.
// (Blocks are kept in the "rotations" store whatever the kind.)
//
// From these the app works out weeks, school days, student days, and
// which classes meet on any date, so nothing is counted by hand.

import { getAll, put, remove, getSetting, setDataSetting } from "./db.js";
import { addDays, eachDay, isWeekend, mondayOf, todayIso } from "./dates.js";

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
const byStart = (a, b) => (a.start ?? "").localeCompare(b.start ?? "");

// ── Lists ──────────────────────────────────

export async function listPeriods() {
  return (await getAll("periods")).sort((a, b) => byStart(a, b) || byName(a, b));
}

export async function listGroups() {
  return (await getAll("groups")).sort(byName);
}

export async function listRotations() {
  return (await getAll("rotations")).sort(byStart);
}

export async function listNoSchoolDays() {
  return (await getAll("noSchoolDays")).sort(byStart);
}

export async function listTerms() {
  return (await getAll("terms")).sort((a, b) => (a.end ?? "").localeCompare(b.end ?? "") || byName(a, b));
}

// ── Schedule settings ──────────────────────

export const SCHEDULE_KINDS = [
  { id: "regular", label: "Same classes every day" },
  { id: "cycle", label: "A/B days or block schedule (classes alternate by day)" },
  { id: "rotations", label: "Rotations (groups of classes take turns)" },
];

// { kind, yearStart, yearEnd, cycleDays: ["A", "B"], cycleStart }
export async function getScheduleSettings() {
  const saved = (await getSetting("schedule")) ?? {};
  const hasRotations = (await getAll("rotations")).length > 0;
  return {
    // Earlier versions only had rotations, so existing rotations mean that kind.
    kind: saved.kind ?? (hasRotations ? "rotations" : "regular"),
    yearStart: saved.yearStart ?? "",
    yearEnd: saved.yearEnd ?? "",
    cycleDays: saved.cycleDays?.length ? saved.cycleDays : ["A", "B"],
    cycleStart: saved.cycleStart ?? "",
  };
}

export async function saveScheduleSettings(values) {
  const current = await getScheduleSettings();
  await setDataSetting("schedule", { ...current, ...values });
}

// "A, B" or "1-6" or "Day 1, Day 2, Day 3" -> ["A", "B"] / ["1", ..., "6"] / [...]
export function parseCycleDays(text) {
  const range = String(text).trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])];
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => String(from + i));
  }
  return String(text)
    .split(/[,\n]/)
    .map((d) => d.trim())
    .filter(Boolean);
}

// The words to use for each kind, so Settings reads naturally.
export function scheduleWords(kind) {
  if (kind === "rotations") {
    return { block: "rotation", blocks: "Rotations", group: "rotation group", groups: "Rotation groups" };
  }
  return { block: "semester", blocks: "Semesters", group: "class schedule", groups: "Class schedules" };
}

// Everything at once, for pages that need the whole picture.
export async function loadSchedule() {
  const [periods, groups, rotations, noSchoolDays, terms, settings, absences] = await Promise.all([
    listPeriods(),
    listGroups(),
    listRotations(),
    listNoSchoolDays(),
    listTerms(),
    getScheduleSettings(),
    getAll("absences"),
  ]);
  return { periods, groups, rotations, noSchoolDays, terms, settings, absences, closed: closedDays(noSchoolDays) };
}

// ── Saving ─────────────────────────────────

export const savePeriod = (p) => put("periods", { ...p, name: p.name.trim() });
export const saveGroup = (g) => put("groups", { ...g, name: g.name.trim(), slots: g.slots ?? [] });
export const saveRotation = (r) => put("rotations", { ...r, number: Number(r.number) });
export const saveNoSchoolDay = (d) => put("noSchoolDays", { ...d, end: d.end || d.start, label: d.label.trim() });
export const saveTerm = (t) => put("terms", { ...t, name: t.name.trim() });

export const deletePeriod = (id) => remove("periods", id, { label: "Delete period" });
export const deleteGroup = (id) => remove("groups", id, { label: "Delete class schedule" });
export const deleteRotation = (id) => remove("rotations", id, { label: "Delete rotation or semester" });
export const deleteNoSchoolDay = (id) => remove("noSchoolDays", id, { label: "Delete no-school day" });
export const deleteTerm = (id) => remove("terms", id, { label: "Delete grading period" });

// ── Working out school days ────────────────

// A lookup of every no-school date: "2026-11-02" -> "Parent-Teacher Conferences"
export function closedDays(noSchoolDays) {
  const closed = new Map();
  for (const day of noSchoolDays) {
    for (const iso of eachDay(day.start, day.end || day.start)) closed.set(iso, day.label);
  }
  return closed;
}

export function isSchoolDay(iso, closed) {
  return !isWeekend(iso) && !closed.has(iso);
}

// A rotation broken into school weeks (Monday to Friday), like the planner:
// [{ start, end, days: [{ date, school, label }], studentDays }]
export function rotationWeeks(rotation, closed) {
  const weeks = [];
  for (let monday = mondayOf(rotation.start); monday <= rotation.end; monday = addDays(monday, 7)) {
    const days = [];
    for (let i = 0; i < 5; i++) {
      const date = addDays(monday, i);
      if (date < rotation.start || date > rotation.end) continue;
      days.push({ date, school: !closed.has(date), label: closed.get(date) ?? null });
    }
    if (!days.length) continue;
    weeks.push({
      start: days[0].date,
      end: days[days.length - 1].date,
      days,
      studentDays: days.filter((d) => d.school).length,
    });
  }
  return weeks;
}

export function studentDays(rotation, closed) {
  return rotationWeeks(rotation, closed).reduce((sum, week) => sum + week.studentDays, 0);
}

// No-school days that fall inside a rotation, for listing.
export function closuresDuring(rotation, noSchoolDays) {
  return noSchoolDays.filter((d) => d.start <= rotation.end && (d.end || d.start) >= rotation.start);
}

export function rotationOn(iso, rotations) {
  return rotations.find((r) => r.start <= iso && iso <= r.end) ?? null;
}

// The quarter that ends during this rotation (e.g. EOQ2), if any.
export function termEndingIn(rotation, terms) {
  return terms.find((t) => t.end && rotation.start <= t.end && t.end <= rotation.end) ?? null;
}

// Where a rotation stands today: "now", "past", or "upcoming".
export function rotationStatus(rotation, today = todayIso()) {
  if (today < rotation.start) return "upcoming";
  if (today > rotation.end) return "past";
  return "now";
}

// Suggest the next rotation: the next number, the next group in turn,
// starting on the first school day after the last rotation ends.
export function suggestNextRotation(rotations, groups, closed) {
  const last = rotations[rotations.length - 1];
  if (!last) return { number: 1, groupId: groups[0]?.id ?? "", start: "", end: "" };
  const index = groups.findIndex((g) => g.id === last.groupId);
  const nextGroup = groups.length ? groups[(index + 1) % groups.length] : null;
  let start = addDays(last.end, 1);
  while (!isSchoolDay(start, closed)) start = addDays(start, 1);
  return { number: (last.number ?? 0) + 1, groupId: nextGroup?.id ?? "", start, end: "" };
}

// ── Which classes meet on a date ───────────

// The cycle day ("A", "B", "3"...) on a date, counting school days from
// the cycle's first day. Null before the cycle starts or on days off.
export function cycleDayOn(iso, { settings, closed }) {
  const { cycleDays, cycleStart } = settings;
  if (!cycleStart || iso < cycleStart || !isSchoolDay(iso, closed)) return null;
  let count = 0;
  for (let d = cycleStart; d <= iso; d = addDays(d, 1)) if (isSchoolDay(d, closed)) count++;
  return cycleDays[(count - 1) % cycleDays.length];
}

function inSchoolYear(iso, settings) {
  return (!settings.yearStart || iso >= settings.yearStart) && (!settings.yearEnd || iso <= settings.yearEnd);
}

// The group in effect on a date: from the block (rotation/semester)
// covering it, or for regular and cycle schedules with no blocks, the
// only group there is.
export function groupOn(iso, schedule) {
  const block = rotationOn(iso, schedule.rotations);
  if (block) return schedule.groups.find((g) => g.id === block.groupId) ?? null;
  if (schedule.settings.kind !== "rotations" && !schedule.rotations.length && inSchoolYear(iso, schedule.settings)) {
    return schedule.groups[0] ?? null;
  }
  return null;
}

// [{ period, classId }] meeting on a date, in bell-schedule order.
export function classesOn(iso, schedule) {
  if (!isSchoolDay(iso, schedule.closed)) return [];
  const group = groupOn(iso, schedule);
  if (!group) return [];
  const cycleDay = schedule.settings.kind === "cycle" ? cycleDayOn(iso, schedule) : null;
  return schedule.periods
    .map((period) => {
      const slot = group.slots.find(
        (s) => s.periodId === period.id && (schedule.settings.kind !== "cycle" || s.cycleDay === cycleDay),
      );
      return slot ? { period, classId: slot.classId } : null;
    })
    .filter(Boolean);
}
