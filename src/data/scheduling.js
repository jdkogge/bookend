// Scheduling: putting units and classwork on classes' calendars.
//
// A placement is saved in the "scheduled" store:
//   { id, kind: "unit", unitId, classId, startDate, shifts: { itemId: n } }
//      The unit's day 1 is the class's first meeting on or after startDate;
//      each later class day is that class's next real meeting (skipping
//      weekends, no-school days, and days it doesn't meet in its rotation
//      or day cycle). shifts move one item n meetings later (or earlier)
//      for this class only.
//   { id, kind: "item", itemId, classId, date }
//      Standalone classwork on one class's date.
//
// Dates are worked out each time from the unit's timeline, so editing the
// unit updates every class's calendar automatically.

import { getAll, put, putMany, remove, write } from "./db.js";
import { addDays, todayIso } from "./dates.js";
import { classesOn, isSchoolDay, rotationOn, scheduleWords } from "./schedule.js";
import { unitLength, onTimeline } from "./classwork.js";
import { pushedOn } from "./absences.js";
import { formatWithWeekday } from "./dates.js";

const SEARCH_LIMIT = 550; // days to look ahead for meetings (a bit over a school year)

export async function listPlacements() {
  return getAll("scheduled");
}

export const savePlacement = (p) => put("scheduled", p, { label: "Change schedule" });
export const removePlacement = (id) => remove("scheduled", id, { label: "Unschedule" });

export function scheduleUnit(unitId, entries) {
  // entries: [{ classId, date }]
  return putMany("scheduled", entries.map((e) => ({ kind: "unit", unitId, classId: e.classId, startDate: e.date, shifts: {} })), { label: "Schedule" });
}

export function scheduleItem(itemId, entries) {
  return putMany("scheduled", entries.map((e) => ({ kind: "item", itemId, classId: e.classId, date: e.date })), { label: "Schedule" });
}

// ── Meeting days ───────────────────────────

// Is this class in any class schedule? If not, it's treated as meeting
// every school day (so the app works before a schedule is set up).
export function hasSchedule(classId, schedule) {
  return schedule.groups.some((g) => g.slots.some((s) => s.classId === classId));
}

export function meetsOn(classId, iso, schedule) {
  if (!hasSchedule(classId, schedule)) {
    const { yearStart, yearEnd } = schedule.settings;
    return isSchoolDay(iso, schedule.closed) && (!yearStart || iso >= yearStart) && (!yearEnd || iso <= yearEnd);
  }
  return classesOn(iso, schedule).some((x) => x.classId === classId);
}

// A day the class meets AND classwork goes ahead (not a sub day that
// pushes this class's work later).
export function teachesOn(classId, iso, schedule) {
  return meetsOn(classId, iso, schedule) && !pushedOn(classId, iso, schedule);
}

// The next `count` days this class meets (for classwork: skipping sub days
// that push work later), starting on `from` (inclusive). Fewer are
// returned if the school year (or the search) runs out.
export function meetingDays(classId, from, count, schedule) {
  const days = [];
  for (let d = from, i = 0; days.length < count && i < SEARCH_LIMIT; d = addDays(d, 1), i++) {
    if (schedule.settings.yearEnd && d > schedule.settings.yearEnd) break;
    if (teachesOn(classId, d, schedule)) days.push(d);
  }
  return days;
}

// Where standalone classwork actually lands: its date, or (if a sub day
// pushes it) the class's next teaching day. { date, movedFrom }
export function effectiveDate(placement, schedule) {
  if (!pushedOn(placement.classId, placement.date, schedule)) return { date: placement.date, movedFrom: null };
  const next = meetingDays(placement.classId, addDays(placement.date, 1), 1, schedule)[0] ?? null;
  return { date: next, movedFrom: placement.date };
}

export function nextMeeting(classId, from, schedule) {
  return meetingDays(classId, from, 1, schedule)[0] ?? null;
}

// A sensible start date for a class: its next meeting from today.
export function defaultStart(classId, schedule, today = todayIso()) {
  return nextMeeting(classId, today, schedule) ?? today;
}

// ── A unit on one class's calendar ─────────

// Works out every date for one placement of a unit:
// { start, end, days: [iso per class day], items: Map(itemId -> { dates, shift }),
//   warnings: ["runs past the end of Rotation 5", ...] }
export function unitDates(placement, items, schedule) {
  items = items.filter(onTimeline); // classwork with no day yet gets no dates
  const shifts = placement.shifts ?? {};
  const shiftOf = (item) => Number(shifts[item.id]) || 0;
  const needed = Math.max(unitLength(items), ...items.map((i) => i.startDay - 1 + shiftOf(i) + i.days));
  const days = meetingDays(placement.classId, placement.startDate, needed, schedule);

  const itemDates = new Map();
  for (const item of items) {
    const first = Math.max(0, item.startDay - 1 + shiftOf(item));
    itemDates.set(item.id, { dates: days.slice(first, first + item.days), shift: shiftOf(item), missing: first + item.days > days.length });
  }

  const warnings = [];
  const usedDays = days.slice(0, needed);
  const start = usedDays[0] ?? null;
  const end = usedDays[usedDays.length - 1] ?? null;
  if (!hasSchedule(placement.classId, schedule)) warnings.push("This class isn’t in a class schedule yet, so every school day is used.");
  if (start && start !== placement.startDate) warnings.push(`This class doesn’t meet on the chosen start date; day 1 is its next meeting.`);
  if (days.length < needed) warnings.push("Runs past the end of the school year: some days have no date.");
  // Sub days inside the span that pushed this class's work later.
  if (start && end) {
    for (const a of schedule.absences ?? []) {
      if (a.date >= start && a.date <= end && a.effects?.[placement.classId] === "push") {
        warnings.push(`Sub day ${formatWithWeekday(a.date)}: work after it moved one class day later.`);
      }
    }
  }
  const block = start ? rotationOn(start, schedule.rotations) : null;
  if (block && end && end > block.end) {
    const words = scheduleWords(schedule.settings.kind);
    const name = words.block[0].toUpperCase() + words.block.slice(1);
    warnings.push(`Runs past the end of ${name} ${block.number}; later days continue at this class’s next meetings.`);
  }
  return { start, end, days: usedDays, items: itemDates, warnings };
}

// Shift one item for one class (by whole class meetings).
export async function shiftItem(placement, itemId, by) {
  const shifts = { ...(placement.shifts ?? {}) };
  const next = (Number(shifts[itemId]) || 0) + by;
  if (next === 0) delete shifts[itemId];
  else shifts[itemId] = next;
  return savePlacement({ ...placement, shifts });
}

export async function resetShift(placement, itemId) {
  const shifts = { ...(placement.shifts ?? {}) };
  delete shifts[itemId];
  return savePlacement({ ...placement, shifts });
}

export async function removePlacements(ids) {
  await write(["scheduled"], async (tx) => {
    for (const id of ids) await tx.objectStore("scheduled").delete(id);
  }, { label: "Unschedule" });
}
