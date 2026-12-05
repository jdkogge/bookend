// The notes part of a student's side panel on the Classes tab:
//   About   one always-visible note (seating, accommodations...), autosaved
//   Notes   a dated log, newest first; a note can be marked "Check in",
//           which lists the student on the Schedule's Day view until done.
//
// Built once per student and kept while that student stays selected, so
// background refreshes never rebuild the boxes you're typing in. The list
// of notes redraws itself.

import { h, fill, keyText, whileConnected } from "../../ui/dom.js";
import { createAutosave } from "../../ui/autosave.js";
import { formatShort, todayIso } from "../../data/dates.js";
import { get } from "../../data/db.js";
import { listClassNotes, notesFor, addNote, setCheckInDone, deleteNote, saveAbout } from "../../data/student-notes.js";
import { announce } from "../../ui/toolbar.js";

export function studentNotesPart(student) {
  // ── About ──
  const about = h("textarea", { id: "student-about", rows: 3, placeholder: "Seating, accommodations, who to contact…" });
  about.value = student.about ?? "";
  const autosave = createAutosave(() => saveAbout(student.id, about.value));
  about.addEventListener("input", () => autosave.changed());
  about.addEventListener("blur", () => autosave.flush());

  // ── New note ──
  const text = h("textarea", { id: "new-note", rows: 2, "aria-label": "New note", placeholder: `What happened? ${keyText(/Mac|iPhone|iPad/.test(navigator.platform) ? "Meta+Enter" : "Ctrl+Enter")} adds it` });
  const date = h("input", { type: "date", value: todayIso(), "aria-label": "Note date" });
  const checkIn = h("input", { type: "checkbox", id: "new-note-check-in" });
  const add = h("button", { type: "submit" }, "Add note");
  const form = h(
    "form",
    { class: "note-form" },
    text,
    h("div", { class: "note-form-row" }, date, h("label", { class: "check-label", for: "new-note-check-in" }, checkIn, " Check-in reminder"), add),
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!text.value.trim()) return text.focus();
    await addNote({ classId: student.classId, studentId: student.id, date: date.value || todayIso(), text: text.value, checkIn: checkIn.checked });
    text.value = "";
    checkIn.checked = false;
    date.value = todayIso();
    announce("Note added.");
    text.focus();
  });
  text.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  // ── The log ──
  const list = h("ul", { class: "plain-list note-list", "aria-label": "Notes" });
  async function refresh() {
    const fresh = await get("students", student.id);
    if (fresh && document.activeElement !== about && !autosave.pending) {
      if ((fresh.about ?? "") !== about.value) about.value = fresh.about ?? "";
    }
    const notes = notesFor(await listClassNotes(student.classId), student.id);
    fill(
      list,
      notes.length
        ? notes.map((n) =>
            h(
              "li",
              { class: n.checkIn && !n.doneAt ? "note is-check-in" : "note" },
              h(
                "p",
                { class: "note-meta small" },
                h("span", { class: "num" }, formatShort(n.date)),
                n.checkIn ? h("span", { class: "note-check" }, n.doneAt ? " · ✓ checked in" : " · ● check in") : null,
              ),
              h("p", { class: "note-text" }, n.text),
              h(
                "div",
                { class: "button-row" },
                n.checkIn
                  ? h("button", { type: "button", class: "small-button", onclick: () => setCheckInDone(n, !n.doneAt) }, n.doneAt ? "Not done" : "Done")
                  : null,
                h("button", { type: "button", class: "small-button", "aria-label": `Delete note from ${formatShort(n.date)}`, onclick: () => deleteNote(n.id).then(() => announce("Note deleted. Undo brings it back.")) }, "Delete"),
              ),
            ),
          )
        : h("li", { class: "muted small" }, "No notes yet."),
    );
  }
  whileConnected(list, "datachange", () => refresh().catch(() => {}));
  refresh();

  return h(
    "div",
    { class: "student-notes" },
    h("h4", { class: "label" }, h("label", { for: "student-about" }, "About ", h("span", { class: "label-aside" }, "(permanent notes)"))),
    about,
    autosave.status,
    h("h4", { class: "label" }, "Notes ", h("span", { class: "label-aside" }, "(daily notes)")),
    form,
    list,
  );
}
