// Starting a new school year (Setup → School year → Start a new school
// year…). The guide for it is views/parts/new-year-guide.js.
//
// Kept: plans (folders, classwork, rubrics, questions), standards, flags,
// labels, jobs, note tags, the bell schedule, the class schedule (which
// class in which period), Teach scripts for folder days, and settings.
// Removed: everything about last year's students and days: grades (with
// flags on work and curves), scans, stars, student notes and check-ins,
// sub days, day notes, class checks, job weeks, scripts for a date, where
// classwork was scheduled (plans stay, with No day yet), Recently deleted
// (it can hold last year's grades), and rotations, no-school days and
// grading periods that end before the new first day of school.
// Classes: keep them with empty rosters, or remove them too.
//
// All of it is one write(), so it is one Undo step. The final backup of
// the year is the record of it: nothing here keeps a copy.

import { db, write, SETTINGS_STORE } from "./db.js";

// Removed whole (every record in the store).
const CLEARED = ["submissions", "scans", "scanFiles", "merits", "studentNotes", "absences", "dayNotes", "classChecks", "jobWeeks", "scheduled", "trash"];
// Removed when they end before the new year's first day.
const DATED = ["rotations", "noSchoolDays", "terms"];

// "2025-26" for a year from 2025-08-25 to 2026-06-12. With no dates set,
// the year that ends this summer (or began last fall).
export function yearName(start, end, today = new Date()) {
  const first = start ? Number(start.slice(0, 4)) : end ? Number(end.slice(0, 4)) - 1 : today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
  return `${first}-${String((first + 1) % 100).padStart(2, "0")}`;
}

export const finalBackupName = (start, end) => `bookended-${yearName(start, end)}-final.json`;

// What the guide will remove and keep, as counts.
export async function newYearCounts(newStart) {
  const database = await db();
  const count = async (store, test = () => true) => (await database.getAll(store)).filter(test).length;
  const scripts = await database.getAll("scripts");
  return {
    classes: await count("classes"),
    students: await count("students"),
    grades: await count("submissions"),
    scans: await count("scans"),
    stars: await count("merits"),
    notes: await count("studentNotes"),
    subDays: await count("absences"),
    scheduled: await count("scheduled"),
    dayNotes: await count("dayNotes"),
    classChecks: await count("classChecks"),
    datedScripts: scripts.filter((s) => s.date).length,
    trash: await count("trash"),
    oldDates: newStart ? (await Promise.all(DATED.map((s) => count(s, (r) => (r.end || r.start) < newStart)))).reduce((a, b) => a + b, 0) : 0,
    units: await count("units"),
    items: await count("assignments"),
    rubrics: await count("rubrics"),
  };
}

// Clear last year. yearStart/yearEnd: the new year's first and last day.
// cycleStart: the new first cycle day (A/B days), or leave it out.
// removeClasses: true removes the classes; false keeps them, rosters empty.
export async function startNewYear({ yearStart, yearEnd, cycleStart = null, removeClasses = false }) {
  const stores = [...CLEARED, ...DATED, "students", "classes", "scripts", "assignments"];
  await write(
    stores,
    async (tx) => {
      for (const store of CLEARED) {
        const s = tx.objectStore(store);
        for (const key of await s.getAllKeys()) await s.delete(key);
      }
      for (const store of DATED) {
        const s = tx.objectStore(store);
        for (const r of await s.getAll()) if ((r.end || r.start) < yearStart) await s.delete(r.id);
      }
      const students = tx.objectStore("students");
      for (const key of await students.getAllKeys()) await students.delete(key);
      const scripts = tx.objectStore("scripts");
      for (const s of await scripts.getAll()) if (s.date || removeClasses) await scripts.delete(s.id);
      if (removeClasses) {
        const classes = tx.objectStore("classes");
        for (const key of await classes.getAllKeys()) await classes.delete(key);
      }
      // Curves belong to one class's grades (Data → Curve).
      const items = tx.objectStore("assignments");
      for (const item of await items.getAll()) {
        if (item.curves && Object.keys(item.curves).length) await items.put({ ...item, curves: {} });
      }
      const settings = tx.objectStore(SETTINGS_STORE);
      const schedule = (await settings.get("schedule")) ?? {};
      await settings.put({ ...schedule, yearStart, yearEnd, ...(cycleStart ? { cycleStart } : {}) }, "schedule");
      // Where pages left off can point at what's gone.
      for (const name of ["studentPage", "gradesTask", ...(removeClasses ? ["currentClassId", "gradesClass", "dataClass"] : [])]) {
        await settings.delete(name);
      }
    },
    { label: "Start a new school year" },
  );
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "all" } }));
}
