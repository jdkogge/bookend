// The notes part of a student's side panel on the Classes tab:
//   About   one always-visible note (seating, accommodations...), autosaved
//   Notes   a dated log, newest first; a note can be marked "Check in",
//           which lists the student on the Schedule's Day view until done.
//           A new note saves when you click away; any note can be edited.
//
// Built once per student and kept while that student stays selected, so
// background refreshes never rebuild the boxes you're typing in. The list
// of notes redraws itself.

import { h, fill, whileConnected } from "../../ui/dom.js";
import { createAutosave } from "../../ui/autosave.js";
import { formatShort, todayIso } from "../../data/dates.js";
import { get } from "../../data/db.js";
import { listClassNotes, notesFor, addNote, updateNote, setCheckInDone, deleteNote, saveAbout } from "../../data/student-notes.js";
import { announce } from "../../ui/toolbar.js";

export function studentNotesPart(student) {
  // ── About ──
  const about = h("textarea", { id: "student-about", rows: 3, placeholder: "Seating, accommodations, who to contact…" });
  about.value = student.about ?? "";
  const autosave = createAutosave(() => saveAbout(student.id, about.value));
  about.addEventListener("input", () => autosave.changed());
  about.addEventListener("blur", () => autosave.flush());

  // ── New note ──
  // Saves when you click or tab away from it (blank = nothing saved), or
  // with Add note. The date and check-in boxes belong with it, so moving
  // to them doesn't save yet. ⌘/Ctrl+Enter also adds it.
  const text = h("textarea", { id: "new-note", rows: 2, "aria-label": "New note", placeholder: "What happened? Saves when you click away." });
  const date = h("input", { type: "date", value: todayIso(), "aria-label": "Note date" });
  const checkIn = h("input", { type: "checkbox", id: "new-note-check-in" });
  const add = h("button", { type: "submit" }, "Add note");
  const form = h(
    "form",
    { class: "note-form" },
    text,
    h("div", { class: "note-form-row" }, date, h("label", { class: "check-label", for: "new-note-check-in" }, checkIn, " Check-in reminder"), add),
  );
  let saving = null;
  async function saveNew({ keepFocus = false } = {}) {
    if (saving) return saving;
    if (!text.value.trim()) return;
    saving = addNote({ classId: student.classId, studentId: student.id, date: date.value || todayIso(), text: text.value, checkIn: checkIn.checked });
    // Cleared right away, so typing a next note can start at once.
    text.value = "";
    checkIn.checked = false;
    date.value = todayIso();
    try {
      await saving;
    } finally {
      saving = null;
    }
    announce("Note added.");
    if (keepFocus) text.focus();
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!text.value.trim()) return text.focus();
    saveNew({ keepFocus: true });
  });
  // Safari doesn't focus a checkbox or button when it's clicked, so a
  // press inside the form counts as staying in it.
  let pressing = false;
  form.addEventListener("pointerdown", (event) => {
    if (event.target !== text) pressing = true;
  });
  whileConnected(form, "pointerup", () => setTimeout(() => (pressing = false)));
  checkIn.addEventListener("change", () => {
    if (!form.contains(document.activeElement)) text.focus(); // so clicking away later still saves
  });
  form.addEventListener("focusout", (event) => {
    if (pressing || form.contains(event.relatedTarget)) return;
    saveNew();
  });
  text.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  // ── The log ──
  // Click a note (or Enter on it) to edit it; clicking away saves (one
  // Undo step), Esc puts it back as it was.
  const list = h("ul", { class: "plain-list note-list", "aria-label": "Notes" });
  let editing = false;
  let stale = false; // something changed while a note was being edited

  function editNote(n, shown) {
    const box = h("textarea", { class: "note-edit", rows: Math.max(2, n.text.split("\n").length), "aria-label": `Edit note from ${formatShort(n.date)}` });
    box.value = n.text;
    editing = true;
    shown.replaceWith(box);
    box.focus();
    box.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        box.value = n.text;
        box.blur();
      }
    });
    box.addEventListener("blur", async () => {
      editing = false;
      const next = box.value.trim();
      if (next && next !== n.text) {
        await updateNote(n, { text: next });
        announce("Note saved.");
      } else if (!next) {
        announce("A note can’t be blank, so it was kept. Use its Delete button to remove it.");
        refresh();
      } else refresh();
      if (stale) refresh();
    });
  }

  async function refresh() {
    if (editing) {
      stale = true;
      return;
    }
    stale = false;
    const fresh = await get("students", student.id);
    if (fresh && document.activeElement !== about && !autosave.pending) {
      if ((fresh.about ?? "") !== about.value) about.value = fresh.about ?? "";
    }
    const notes = notesFor(await listClassNotes(student.classId), student.id);
    if (editing) return void (stale = true); // started editing while loading
    fill(
      list,
      notes.length
        ? notes.map((n) => {
            const shown = h("p", { class: "note-text", tabindex: "0", role: "button", title: "Click to edit" }, n.text);
            shown.addEventListener("click", () => editNote(n, shown));
            shown.addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                editNote(n, shown);
              }
            });
            return h(
              "li",
              { class: n.checkIn && !n.doneAt ? "note is-check-in" : "note" },
              h(
                "p",
                { class: "note-meta small" },
                h("span", { class: "num" }, formatShort(n.date)),
                n.checkIn ? h("span", { class: "note-check" }, n.doneAt ? " · ✓ checked in" : " · ● check in") : null,
              ),
              shown,
              h(
                "div",
                { class: "button-row" },
                n.checkIn
                  ? h("button", { type: "button", class: "small-button", onclick: () => setCheckInDone(n, !n.doneAt) }, n.doneAt ? "Not done" : "Done")
                  : null,
                h("button", { type: "button", class: "small-button", "aria-label": `Delete note from ${formatShort(n.date)}`, onclick: () => deleteNote(n.id).then(() => announce("Note deleted. Undo brings it back.")) }, "Delete"),
              ),
            );
          })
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
