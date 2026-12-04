// Notes on students: a dated log (behavior, conversations, anything), plus
// one always-visible "about" note on the student record itself.
//
// A note: { id, classId, studentId, date (YYYY-MM-DD), text,
//           checkIn (true = "check in with this student"), doneAt (ISO or null) }
// A note marked Check in shows on the Schedule's Day view until it's done.

import { getAllByIndex, put, remove, write } from "./db.js";
import { todayIso } from "./dates.js";

const newestFirst = (a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

export async function listClassNotes(classId) {
  return (await getAllByIndex("studentNotes", "classId", classId)).sort(newestFirst);
}

export const notesFor = (notes, studentId) => notes.filter((n) => n.studentId === studentId);
export const openCheckIns = (notes) => notes.filter((n) => n.checkIn && !n.doneAt);

export function addNote({ classId, studentId, date = todayIso(), text, checkIn = false }) {
  return put(
    "studentNotes",
    { classId, studentId, date, text: text.trim(), checkIn, doneAt: null, createdAt: new Date().toISOString() },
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
