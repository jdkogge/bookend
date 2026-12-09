// Hearts (merits): a dated log, so totals can be shown for any period
// (this week, this rotation...) and handed over, e.g. as Class Dojo points.
//
// merit: { id, classId, studentId, date, delta, createdAt }
//   studentId null = a heart for the whole class
//   delta +1 (a heart) or -1 (taking one back)

import { getAllByIndex, write, newId } from "./db.js";
import { addDays, mondayOf, todayIso } from "./dates.js";
import { rotationOn, scheduleWords } from "./schedule.js";

export async function listMerits(classId) {
  return getAllByIndex("merits", "classId", classId);
}

// Give (delta +1) or take back (-1) one heart for each student id, or for
// the class (studentIds = [null]). One Undo step.
export async function addMerits(classId, studentIds, delta, date = todayIso()) {
  const now = new Date().toISOString();
  const n = studentIds.length;
  const who = studentIds[0] === null ? "the class" : n === 1 ? "1 student" : `${n} students`;
  await write(
    ["merits"],
    async (tx) => {
      for (const studentId of studentIds) {
        await tx.objectStore("merits").put({ id: newId(), classId, studentId, date, delta, createdAt: now, updatedAt: now });
      }
    },
    { label: delta > 0 ? `Heart for ${who}` : `Take back a heart from ${who}` },
  );
}

// Periods to count hearts over. Each: { id, label, start, end } (end inclusive).
export function meritPeriods(schedule, today = todayIso()) {
  const periods = [
    { id: "today", label: "Today", start: today, end: today },
    { id: "week", label: "This week", start: mondayOf(today), end: addDays(mondayOf(today), 6) },
  ];
  const block = schedule ? rotationOn(today, schedule.rotations) : null;
  if (block) {
    const words = scheduleWords(schedule.settings.kind);
    const name = words.block[0].toUpperCase() + words.block.slice(1);
    periods.push({ id: "block", label: `This ${words.block} (${name} ${block.number})`, start: block.start, end: block.end });
  }
  const term = schedule?.terms.find((t) => t.end && (!t.start || t.start <= today) && today <= t.end);
  if (term) periods.push({ id: "term", label: `This grading period (${term.name})`, start: term.start || "0000-01-01", end: term.end });
  periods.push({ id: "all", label: "All time", start: "0000-01-01", end: "9999-12-31" });
  return periods;
}

// Totals for a period: { byStudent: Map(studentId -> n), classTotal: n,
// studentTotal(id) }. A star for the whole class counts for every student,
// so studentTotal = the student's own stars + the class's stars.
export function meritTotals(merits, period) {
  const byStudent = new Map();
  let classTotal = 0;
  for (const m of merits) {
    if (m.date < period.start || m.date > period.end) continue;
    if (m.studentId === null) classTotal += m.delta;
    else byStudent.set(m.studentId, (byStudent.get(m.studentId) ?? 0) + m.delta);
  }
  const studentTotal = (studentId) => (byStudent.get(studentId) ?? 0) + classTotal;
  return { byStudent, classTotal, studentTotal };
}
