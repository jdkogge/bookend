// Notes on students: a dated log (behavior, conversations, anything), plus
// one always-visible "about" note on the student record itself.
//
// A note: { id, classId, studentId, date (YYYY-MM-DD), text,
//           time ("HH:MM", 24-hour; missing on notes from before times),
//           tags ([note tag id], see note-tags.js), did (what the teacher
//           did about it, optional),
//           reply (a family slip that came back; see family-replies.js),
//           checkIn (true = "check in with this student"), doneAt (ISO or null) }
// A note marked Check in shows on the Schedule's Day view until it's done.

import { getAllByIndex, put, remove, write } from "./db.js";
import { todayIso } from "./dates.js";

const newestFirst = (a, b) =>
  b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

// The time now, as a note stores it ("14:05").
export function nowTime(date = new Date()) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// A note's time for people: "2:05 PM" ("" when it has none).
export function timeLabel(time) {
  if (!time) return "";
  const [hh, mm] = time.split(":").map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
}

// Notes in a date range (either end may be blank) with a tag (blank = any).
export function filterNotes(notes, { from = "", to = "", tagId = "" } = {}) {
  return notes.filter((n) => (!from || n.date >= from) && (!to || n.date <= to) && (!tagId || n.tags?.includes(tagId)));
}

export async function listClassNotes(classId) {
  return (await getAllByIndex("studentNotes", "classId", classId)).sort(newestFirst);
}

export const notesFor = (notes, studentId) => notes.filter((n) => n.studentId === studentId);
export const openCheckIns = (notes) => notes.filter((n) => n.checkIn && !n.doneAt);

export function addNote({ classId, studentId, date = todayIso(), time = nowTime(), text, did = "", tags = [], checkIn = false }) {
  return put(
    "studentNotes",
    { classId, studentId, date, time, text: text.trim(), did: did.trim(), tags, checkIn, doneAt: null, createdAt: new Date().toISOString() },
    { label: "Add note" },
  );
}

export const updateNote = (note, changes, label = "Edit note") => put("studentNotes", { ...note, ...changes }, { label });

export const setCheckInDone = (note, done) =>
  updateNote(note, { doneAt: done ? new Date().toISOString() : null }, done ? "Check-in done" : "Check-in not done");

export const deleteNote = (id) => remove("studentNotes", id, { label: "Delete note" });

// The "about" note, read fresh so a rename at the same time isn't lost.
export function saveAbout(studentId, about) {
  return write(["students"], async (tx) => {
    const store = tx.objectStore("students");
    const student = await store.get(studentId);
    if (student) await store.put({ ...student, about });
  }, { label: "Edit about" });
}
