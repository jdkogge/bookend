// The day itinerary (Schedule → Day): each class that meets on a day, in
// bell order, with its classwork, materials, day note, jobs, and the
// students to check in with.
//
//   loadItineraryExtras() -> extras (grades, notes, jobs, flags...)
//   classDay(entry, date, extras, { schedule, classes, itemsByUnit })
//     -> { classId, klass, period, time, units, work, materials, note,
//          sub, jobs, checkIns: [{ student, reasons: [text] }] }
//
// Who to check in with:
//   - a note marked Check in that isn't done yet
//   - missing work in this class (graded work due on or before the day)
//   - absent on the class's most recent graded work before the day
//   - a check-in flag (Settings → Flags) on work from the last 4 weeks

import { getAll, getSetting } from "./db.js";
import { addDays } from "./dates.js";
import { loadGradeData } from "./insights.js";
import { loadJobData, jobsFor, jobApplies, periodDates } from "./jobs.js";
import { workIdsFor } from "./calendar.js";
import { openCheckIns } from "./student-notes.js";
import { itemName, withObjectives } from "./classwork.js";

export const DEFAULT_CHECK_IN_FLAGS = ["starter-flag-1"]; // Needs conversation
export const FLAG_WINDOW_DAYS = 28;

export const checkInFlagIds = async () => (await getSetting("checkInFlags")) ?? DEFAULT_CHECK_IN_FLAGS;

export async function loadItineraryExtras() {
  const [grades, notes, jobData, flagIds, standards, targets] = await Promise.all([
    loadGradeData(),
    getAll("studentNotes"),
    loadJobData(),
    checkInFlagIds(),
    getAll("standards"),
    getAll("targets"),
  ]);
  return { grades, notes, jobData, flagIds, standards, targets };
}

const short = (text, n = 60) => (text.length > n ? `${text.slice(0, n - 1).trim()}…` : text);
const listOf = (names, n = 2) => (names.length > n ? `${names.slice(0, n).join(", ")} +${names.length - n}` : names.join(", "));

export function checkInsFor(classId, date, { grades, notes, flagIds }) {
  const students = grades.students.filter((s) => s.classId === classId).sort((a, b) => a.name.localeCompare(b.name));
  const reasons = new Map(students.map((s) => [s.id, []]));
  const add = (studentId, text) => reasons.get(studentId)?.push(text);

  for (const n of openCheckIns(notes.filter((x) => x.classId === classId && x.date <= date))) add(n.studentId, `note: ${short(n.text)}`);

  const tasks = grades.tasks.filter((t) => t.classId === classId && t.date && t.date <= date).sort((a, b) => a.date.localeCompare(b.date));
  const subs = grades.subs.filter((s) => s.classId === classId);
  const subFor = (t, studentId) => subs.find((s) => s.itemId === t.itemId && s.studentId === studentId);

  for (const st of students) {
    const missing = tasks.filter((t) => subFor(t, st.id)?.status === "missing").map((t) => itemName(t.item));
    if (missing.length) add(st.id, `missing: ${listOf(missing)}`);
  }
  const last = [...tasks].reverse().find((t) => t.date < date);
  if (last) for (const st of students) if (subFor(last, st.id)?.status === "absent") add(st.id, "absent last time");

  const since = addDays(date, -FLAG_WINDOW_DAYS);
  const flagName = new Map(grades.flags.map((f) => [f.id, f.name]));
  for (const st of students) {
    const found = new Set();
    for (const t of tasks.filter((x) => x.date >= since)) for (const f of subFor(t, st.id)?.flags ?? []) if (flagIds.includes(f) && flagName.has(f)) found.add(flagName.get(f));
    for (const name of found) add(st.id, name.toLowerCase());
  }
  return students.filter((s) => reasons.get(s.id).length).map((student) => ({ student, reasons: reasons.get(student.id) }));
}

// The order things happen in a class period: warm-up first, exit ticket last.
const CLASS_ORDER = ["do-now", "lesson", "reading-response", "project-work", "critique", "quiz", "other", "exit-ticket"];
const classOrder = (type) => {
  const i = CLASS_ORDER.indexOf(type);
  return i === -1 ? CLASS_ORDER.indexOf("other") : i;
};

export function classDay(entry, date, extras, ctx) {
  const { classes } = ctx;
  const klass = classes.find((c) => c.id === entry.classId) ?? null;
  const work = [
    ...entry.items.map((it) => ({ item: it.item, part: it.of > 1 ? `${it.day}/${it.of}` : null })),
    ...entry.standalone.map((s) => ({ item: s.item, part: null, movedFrom: s.movedFrom })),
  ].sort((a, b) => classOrder(a.item.type) - classOrder(b.item.type)); // stable: same type keeps its order
  const materials = [];
  for (const w of work) if (w.item.materials?.trim()) materials.push(w.item.materials.trim());
  for (const u of entry.units) if (u.unit.materials?.trim() && !u.paused) materials.push(u.unit.materials.trim());
  const students = extras.grades.students.filter((s) => s.classId === entry.classId);
  const running = entry.units.filter((u) => !u.paused).map((u) => u.unit.id);
  // Who has jobs this week (or day), then only the jobs needed today.
  const jobData = extras.jobData;
  let jobs = [];
  if (jobData.jobs.length && klass) {
    const today = new Set([...running, ...work.map((w) => w.item.id)]);
    const period = jobData.rotate === "day" ? today : workIdsFor(entry.classId, periodDates(date, jobData.rotate), ctx);
    jobs = jobsFor({ ...jobData, students }, entry.classId, date, period).rows.filter((r) => (r.students.length || r.seat !== null) && jobApplies(r.job, jobData, klass, today));
  }
  return {
    classId: entry.classId,
    klass,
    period: entry.period,
    units: entry.units,
    work,
    materials,
    note: entry.note?.text ?? null,
    sub: entry.sub,
    jobs,
    seats: jobData.seats,
    checkIns: checkInsFor(entry.classId, date, extras),
  };
}

// Classes in bell order; classes with no period last.
export const byPeriod = (a, b) => (a.period?.start ?? "99") .localeCompare(b.period?.start ?? "99");

// What a class's slides show for the day (views/parts/slides.js):
//   standards  [{ code, text }]   the day's classwork's standards
//   targets    [text]             the day's classwork's learning targets
//   objectives [{ unit, text }]   the objectives of each running unit
// Standards and targets come from the day's classwork; if it has none,
// from the units running that day.
export function slideContent(c, { standards = [], targets = [] }) {
  const running = c.units.filter((u) => !u.paused).map((u) => u.unit);
  const idsOf = (key) => {
    const fromWork = [...new Set(c.work.flatMap((w) => w.item[key] ?? []))];
    return fromWork.length ? fromWork : [...new Set(running.flatMap((u) => u[key] ?? []))];
  };
  const standardById = new Map(standards.map((s) => [s.id, s]));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  return {
    standards: idsOf("standardIds")
      .map((id) => standardById.get(id))
      .filter(Boolean)
      .map((s) => ({ code: s.code, text: s.text })),
    targets: idsOf("targetIds")
      .map((id) => targetById.get(id)?.text?.trim())
      .filter(Boolean),
    objectives: running.flatMap((u) =>
      withObjectives(u).objectives.filter((o) => o.text?.trim()).map((o) => ({ unit: u, text: o.text.trim() })),
    ),
  };
}
