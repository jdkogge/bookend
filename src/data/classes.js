// Classes and their rosters.
//
// A class: { id, name, grade, room, seated }
//   name   what you call it, e.g. "3A" or "Art I"
//   grade  a grade id from grades.js, e.g. "7" or "HSI"
//   room   optional room number or note, e.g. "12" or "14 & 15"
//   seated true when the class has assigned seats (a seating chart);
//          classes that choose their own seats leave it off
// Which period a class meets in comes from the rotation groups.
// A student: { id, classId, name, about, table, seat }
//   about  optional, always-visible notes (seating, accommodations...)
//   table  their table number (1, 2, ...) and seat, the seat's index in
//   seat   Setup → Jobs → Table seats (0 = Red or Seat 1); only used when
//          the class is seated. Missing = not set.

import { removeScansWhere } from "./scans.js";
import { removeFromTrash } from "./trash.js";
import { getAll, getAllByIndex, put, putMany, remove, write, getSetting, setSetting } from "./db.js";
import { gradeOrder } from "./grades.js";

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

// How a class is shown everywhere: "3A (Room 12)".
export function classLabel(c) {
  return c.room ? `${c.name} (${c.room})` : c.name;
}

export async function listClasses() {
  // Classes saved before "room" existed kept their note in "period".
  const classes = (await getAll("classes")).map(({ period, ...c }) => ({ ...c, room: c.room ?? period ?? "" }));
  return classes.sort((a, b) => gradeOrder(a.grade) - gradeOrder(b.grade) || byName(a, b));
}

export function saveClass(record) {
  const { period, ...rest } = record; // "period" is the old name for "room"
  return put("classes", {
    ...rest,
    name: cleanName(record.name),
    room: (record.room ?? period ?? "").trim(),
  }, { label: record.id ? "Edit class" : "New class" });
}

// Deletes the class, everyone on its roster, and where classwork was
// scheduled for it, in one step.
export async function deleteClass(classId) {
  await write(["classes", "students", "scheduled", "submissions", "scans", "scanFiles", "studentNotes", "jobWeeks", "assignments", "classChecks", "scripts", "trash"], async (tx) => {
    await removeFromTrash(tx, (r) => r.classId === classId);
    for (const store of ["studentNotes", "jobWeeks", "classChecks", "scripts"]) {
      const s = tx.objectStore(store);
      for (const r of await s.getAll()) if (r.classId === classId) await s.delete(r.id);
    }
    const students = tx.objectStore("students");
    for (const key of await students.index("classId").getAllKeys(classId)) await students.delete(key);
    await tx.objectStore("classes").delete(classId);
    const scheduled = tx.objectStore("scheduled");
    for (const p of await scheduled.getAll()) if (p.classId === classId) await scheduled.delete(p.id);
    const submissions = tx.objectStore("submissions");
    for (const s of await submissions.getAll()) if (s.classId === classId) await submissions.delete(s.id);
    await removeScansWhere(tx, (scan) => scan.classId === classId);
    // Curves on classwork for this class (Data → Curve).
    const items = tx.objectStore("assignments");
    for (const item of await items.getAll()) {
      if (!item.curves?.[classId]) continue;
      const { [classId]: _gone, ...curves } = item.curves;
      await items.put({ ...item, curves });
    }
  }, { label: "Delete class" });
  if ((await getCurrentClassId()) === classId) await setCurrentClassId(null);
}

// ── The class you're working with ──────────
// Shared by every page (Calendar, Classes...) and remembered.

export function getCurrentClassId() {
  return getSetting("currentClassId");
}

export function setCurrentClassId(classId) {
  return setSetting("currentClassId", classId);
}

// The current class, or the first class if none is chosen yet.
export async function currentClass(classes) {
  const id = await getCurrentClassId();
  return classes.find((c) => c.id === id) ?? classes[0] ?? null;
}

// ── Rosters ────────────────────────────────

export async function listStudents(classId) {
  return (await getAllByIndex("students", "classId", classId)).sort(byName);
}

// Sorts students by first or last name. Names are one field as typed:
// "Ana Ruiz" has last name Ruiz (the last word); "Ruiz, Ana" has last
// name Ruiz and first name Ana (split at the comma).
export function sortStudents(students, order = "first") {
  const parts = (name) => {
    const [before, after] = name.split(/,(.*)/s);
    if (after !== undefined) return { first: `${after.trim()} ${before.trim()}`, last: `${before.trim()} ${after.trim()}` };
    const words = name.trim().split(" ");
    return { first: name, last: words.length > 1 ? `${words.at(-1)} ${words.slice(0, -1).join(" ")}` : name };
  };
  const key = (s) => parts(s.name)[order === "last" ? "last" : "first"];
  return [...students].sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true, sensitivity: "base" }));
}

// Tidy a typed name: trim, and squeeze repeated spaces.
export function cleanName(name) {
  return String(name ?? "").replace(/\s+/g, " ").trim();
}

// Turn pasted text into names: one per line. If a line has columns
// (copied from a spreadsheet), only the first column is kept, so things
// like student ID numbers aren't stored.
export function namesFromText(text) {
  return text
    .split(/\r?\n/)
    .map((line) => cleanName(line.split("\t")[0]))
    .filter(Boolean);
}

// Name suffixes that can follow a comma ("Ana Ruiz, Jr.") without the
// name being written last-name-first.
const SUFFIXES = /^(jr|sr|ii|iii|iv|v)\.?$/i;

// School systems often list names as "Last, First" ("Ruiz, Ana Maria").
// Turn those around to "First Last" ("Ana Maria Ruiz"). Names with no
// comma, more than one comma, or a suffix after the comma stay as typed.
export function firstNameFirst(name) {
  const clean = cleanName(name);
  const parts = clean.split(",");
  if (parts.length !== 2) return clean;
  const [last, first] = parts.map((p) => p.trim());
  if (!last || !first || SUFFIXES.test(first)) return clean;
  return `${first} ${last}`;
}

// Short names for one class, for lists the whole class sees (jobs on
// the board): first name only, plus the last initial when two students
// share a first name ("Ana R.", "Ana T."). If even that matches, the full
// name. Returns a Map of student id -> short name.
export function shortNames(students) {
  const words = (s) => firstNameFirst(s.name).split(/\s+/).filter(Boolean);
  const first = (s) => words(s)[0] ?? s.name;
  const withInitial = (s) => {
    const w = words(s);
    return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : s.name;
  };
  const count = (list, f) => {
    const n = new Map();
    for (const s of list) n.set(f(s).toLowerCase(), (n.get(f(s).toLowerCase()) ?? 0) + 1);
    return (s) => n.get(f(s).toLowerCase());
  };
  const firsts = count(students, first);
  const initials = count(students, withInitial);
  return new Map(students.map((s) => [s.id, firsts(s) === 1 ? first(s) : initials(s) === 1 ? withInitial(s) : s.name]));
}

// Add names to a class. "Last, First" names are turned around to
// "First Last". Names already on the roster (or repeated in the list)
// are skipped, even if one is written "Last, First" and the other not.
// Returns { added: [...], skipped: [...], flipped: number }.
export async function addStudents(classId, names) {
  const existing = new Set((await listStudents(classId)).map((s) => firstNameFirst(s.name).toLowerCase()));
  const added = [];
  const skipped = [];
  let flipped = 0;
  for (const typed of names.map(cleanName).filter(Boolean)) {
    const name = firstNameFirst(typed);
    if (name !== typed) flipped++;
    if (existing.has(name.toLowerCase())) {
      skipped.push(name);
    } else {
      existing.add(name.toLowerCase());
      added.push({ classId, name });
    }
  }
  if (added.length) await putMany("students", added, { label: added.length === 1 ? "Add student" : `Add ${added.length} students` });
  return { added: added.map((s) => s.name), skipped, flipped };
}

// A class's seating chart: assigned seats on or off, and each student's
// table and seat ({ studentId: { table, seat } }, null to clear), in one
// Undo step. Turning it off keeps the chart, in case it's turned back on.
export function saveSeating(classId, seated, chart) {
  return write(["classes", "students"], async (tx) => {
    const classes = tx.objectStore("classes");
    const klass = await classes.get(classId);
    if (klass) await classes.put({ ...klass, seated: Boolean(seated) });
    const students = tx.objectStore("students");
    for (const [id, place] of Object.entries(chart)) {
      const student = await students.get(id);
      if (!student) continue;
      const { table: _t, seat: _s, ...rest } = student;
      await students.put(place && Number.isInteger(place.table) && Number.isInteger(place.seat) ? { ...rest, table: place.table, seat: place.seat } : rest);
    }
  }, { label: "Change seating chart" });
}

export function renameStudent(student, name) {
  return put("students", { ...student, name: cleanName(name) }, { label: "Rename student" });
}

// What a student's family reads: the code of a language in Setup → Languages,
// kept as student.homeLanguage. "" (English, or not set) takes it off. For
// several students at once it's one Undo step.
export function saveHomeLanguage(ids, code) {
  return write(["students"], async (tx) => {
    const store = tx.objectStore("students");
    for (const id of ids) {
      const student = await store.get(id);
      if (!student) continue;
      const { homeLanguage: _old, ...rest } = student;
      await store.put(code ? { ...rest, homeLanguage: code } : rest);
    }
  }, { label: "Change home language" });
}

export function removeStudent(studentId) {
  return removeStudents([studentId]);
}

// Remove several students in one step.
export async function removeStudents(ids) {
  await write(["students", "submissions", "studentNotes", "scanFiles", "trash"], async (tx) => {
    await removeFromTrash(tx, (r) => ids.includes(r.studentId));
    const notes = tx.objectStore("studentNotes");
    for (const n of await notes.getAll()) if (ids.includes(n.studentId)) await notes.delete(n.id);
    for (const id of ids) await tx.objectStore("students").delete(id);
    // Their grades go too (Undo brings everything back).
    const submissions = tx.objectStore("submissions");
    for (const s of await submissions.getAll()) if (ids.includes(s.studentId)) await submissions.delete(s.id);
  }, { label: `Remove ${ids.length === 1 ? "student" : `${ids.length} students`}` });
}
