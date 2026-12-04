// Sub days: days (or periods) when the teacher is absent.
//
// absence: { id, date, periodIds, note, effects }
//   periodIds  [] = the whole day; otherwise only these periods
//   effects    { classId: "push" | "keep" } chosen per class when the
//              sub day is added:
//              push  the day doesn't count as a class day for this class's
//                    units; later days, and standalone classwork on that
//                    day, move to the class's next meeting
//              keep  nothing moves (the sub teaches the plan)

import { getAll, put, remove } from "./db.js";
import { classesOn } from "./schedule.js";

export async function listAbsences() {
  return (await getAll("absences")).sort((a, b) => a.date.localeCompare(b.date));
}

export const saveAbsence = (a) => put("absences", a, { label: a.id ? "Edit sub day" : "Add sub day" });
export const deleteAbsence = (id) => remove("absences", id, { label: "Delete sub day" });

// Classes the teacher would miss: [{ classId, period }] that meet on the
// date (in the chosen periods, if only some).
export function missedClasses(date, periodIds, schedule) {
  return classesOn(date, schedule).filter(({ period }) => !periodIds.length || periodIds.includes(period.id));
}

// Does a sub day push this class's work off this date?
export function pushedOn(classId, iso, schedule) {
  return (schedule.absences ?? []).some((a) => a.date === iso && a.effects?.[classId] === "push");
}

// Sub days on this date that affect this class (pushed or kept).
export function absencesFor(classId, iso, schedule) {
  return (schedule.absences ?? []).filter((a) => a.date === iso && a.effects?.[classId]);
}
