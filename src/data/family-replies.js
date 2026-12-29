// Replies to a folder's family slip: the part families cut off and send
// back, checked in by the teacher (views/parts/family-replies.js).
//
// A reply is one of the student's notes (student-notes.js), tagged Family
// contact, so it shows in their log and prints with it. It also keeps what
// was ticked, so it can be changed in the Replies window:
//   note.reply = { unitId, ticks: [the box's English text], comment }
// One for each student and folder. Its text is written from those; words
// the teacher adds to the note on the Students tab are kept.

import { write, newId } from "./db.js";
import { todayIso } from "./dates.js";
import { nowTime, listClassNotes } from "./student-notes.js";
import { listNoteTags, STARTER_NOTE_TAGS } from "./note-tags.js";

const FAMILY_CONTACT = STARTER_NOTE_TAGS.find((t) => t.name === "Family contact");

// "Family slip back: Coil pots", then what was ticked and written.
export const replyText = (unitName, { ticks, comment }) => [`Family slip back: ${unitName}`, ...ticks.map((t) => `✓ ${t}`), ...(comment ? [`“${comment}”`] : [])].join("\n");

// This folder's replies from one class: a Map of student id -> note.
export async function listReplies(unitId, classId) {
  return new Map((await listClassNotes(classId)).filter((n) => n.reply?.unitId === unitId).map((n) => [n.studentId, n]));
}

// Save part of one student's reply; the note is made the first time.
// changes: { tick: { text, on }, comment, remind } (any of them), or
// null: it didn't come back after all, so the note goes.
export async function saveReply({ student, unitId, unitName }, changes) {
  // The tag may have been renamed, or deleted (then the note has none).
  const tags = await listNoteTags();
  const tag = tags.find((t) => t.id === FAMILY_CONTACT.id) ?? tags.find((t) => t.name.trim().toLowerCase() === FAMILY_CONTACT.name.toLowerCase());
  return write(["studentNotes"], async (tx) => {
    const store = tx.objectStore("studentNotes");
    const old = (await store.getAll()).find((n) => n.studentId === student.id && n.reply?.unitId === unitId);
    if (!changes) return old && store.delete(old.id);
    const at = new Date().toISOString();
    const before = old?.reply ?? { unitId, ticks: [], comment: "" };
    const { tick, comment = before.comment, remind } = changes;
    const reply = { ...before, comment: comment.trim(), ticks: tick ? [...before.ticks.filter((t) => t !== tick.text), ...(tick.on ? [tick.text] : [])] : before.ticks };
    const written = replyText(unitName, reply);
    // The folder's name may have changed since: look for the text as it was.
    const was = old && replyText(old.reply.unitName ?? unitName, before);
    const note = old ?? { id: newId(), classId: student.classId, studentId: student.id, date: todayIso(), time: nowTime(), did: "", tags: tag ? [tag.id] : [], checkIn: false, doneAt: null, createdAt: at };
    await store.put({
      ...note,
      text: old ? old.text.replace(was, () => written) : written,
      reply: { ...reply, unitName },
      ...(remind === undefined ? {} : { checkIn: remind, doneAt: null }),
      updatedAt: at,
    });
  }, { label: changes ? "Family reply" : "Remove family reply" });
}
