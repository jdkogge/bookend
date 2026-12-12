// A student's notes, on the Students tab (side panel and full page):
//   About   one always-visible note (seating, accommodations...), autosaved
//   Notes   a dated log, newest first. Each note has a date, a time (filled
//           in when it's written), tags (Setup → Note tags), the text, and
//           an optional "What I did". A note can be marked "Check in",
//           which lists the student on the Schedule's Day view until done.
//           Any note can be edited: click it.
//
// The side panel shows the last few notes (Tags and What I did fold
// under More…); the full page shows them all, with a date range and a
// tag filter, and prints them as a log (parts/notes-log-print.js).
//
// Built once per student and kept while that student stays shown, so
// background refreshes never rebuild the boxes you're typing in. The list
// of notes redraws itself.

import { h, fill, keyed, whileConnected, enterSaves } from "../../ui/dom.js";
import { createAutosave } from "../../ui/autosave.js";
import { formatWithWeekday, todayIso } from "../../data/dates.js";
import { get } from "../../data/db.js";
import { listClassNotes, notesFor, addNote, updateNote, setCheckInDone, deleteNote, saveAbout, nowTime, timeLabel, filterNotes } from "../../data/student-notes.js";
import { listNoteTags, tagsOf } from "../../data/note-tags.js";
import { announce } from "../../ui/toolbar.js";

const PANEL_SHOWS = 10; // notes listed in the side panel

// ── About ──────────────────────────────────
export function aboutPart(student, { rows = 3 } = {}) {
  const about = h("textarea", { id: "student-about", rows, placeholder: "Seating, accommodations, who to contact…" });
  about.value = student.about ?? "";
  const autosave = createAutosave(() => saveAbout(student.id, about.value));
  about.addEventListener("input", () => autosave.changed());
  about.addEventListener("blur", () => autosave.flush());
  whileConnected(about, "datachange", async () => {
    const fresh = await get("students", student.id);
    if (fresh && document.activeElement !== about && !autosave.pending && (fresh.about ?? "") !== about.value) about.value = fresh.about ?? "";
  });
  return h(
    "div",
    { class: "student-about" },
    h("h4", { class: "label" }, h("label", { for: "student-about" }, "About ", h("span", { class: "label-aside" }, "(permanent notes)"))),
    about,
    autosave.status,
  );
}

// Tag buttons to pick tags with: pressed = on the note.
// A click keeps the cursor where it was (Safari would otherwise drop
// focus, which reads as "clicked away" while editing a note).
function tagPicker(tags, chosen, { label }) {
  if (!tags.length) return h("p", { class: "muted small" }, "No note tags yet (Setup → Note tags).");
  return h(
    "div",
    { class: "tag-picker", role: "group", "aria-label": label },
    tags.map((t) => {
      const b = h("button", { type: "button", class: "tag-chip", "aria-pressed": String(chosen.has(t.id)) }, t.name);
      b.addEventListener("mousedown", (event) => event.preventDefault());
      b.addEventListener("click", () => {
        if (chosen.has(t.id)) chosen.delete(t.id);
        else chosen.add(t.id);
        b.setAttribute("aria-pressed", String(chosen.has(t.id)));
      });
      return b;
    }),
  );
}

// ── Notes ──────────────────────────────────
//   page: true on the full page (every note, with filters).
//   from: where the date range starts (the first day of school).
//   onOpenPage: opens the full page (from the panel's "All N notes").
// Returns { el, focusNew, filter } (filter: the range and tag shown).
export function notesPart(student, { page = false, from = "", onOpenPage = null } = {}) {
  let tags = [];
  let notes = []; // this student's, newest first

  // ── New note ──
  // Enter adds it (Shift+Enter for a new line), or the Add note button.
  const text = h("textarea", { id: "new-note", rows: 2, "aria-label": "New note", placeholder: "What happened?" });
  const did = h("textarea", { id: "new-note-did", rows: page ? 2 : 1, placeholder: "Optional: moved seat, called home…" });
  const date = h("input", { type: "date", value: todayIso(), "aria-label": "Note date" });
  // The time is "now" until it's changed by hand.
  const time = h("input", { type: "time", value: nowTime(), "aria-label": "Note time" });
  let timeTouched = false;
  time.addEventListener("input", () => (timeTouched = true));
  text.addEventListener("focus", () => timeTouched || (time.value = nowTime()));
  const checkIn = h("input", { type: "checkbox", id: "new-note-check-in" });
  const newTags = new Set();
  const pickerBox = h("div", {});
  const drawPicker = () => fill(pickerBox, tagPicker(tags, newTags, { label: "Tags" }));

  const more = h(
    "div",
    { class: page ? "note-more is-page" : "note-more" },
    h("div", {}, h("label", { class: "note-field-label", for: "new-note-did" }, "What I did ", h("span", { class: "muted" }, "(optional)")), did),
    h("div", {}, h("span", { class: "note-field-label" }, "Tags"), pickerBox),
    // The panel is narrow: its time box waits under More… (it's "now" anyway).
    page ? null : h("div", {}, h("span", { class: "note-field-label" }, "Time"), time),
  );
  let moreToggle = null;
  if (!page) {
    more.hidden = true;
    moreToggle = h("button", { type: "button", class: "small-button", "aria-expanded": "false", onclick: () => setMore(more.hidden) }, "More…");
  }
  function setMore(open) {
    more.hidden = !open;
    moreToggle?.setAttribute("aria-expanded", String(open));
    if (moreToggle) moreToggle.textContent = open ? "Less" : "More…";
  }

  const add = h("button", { type: "submit" }, "Add note");
  const form = h(
    "form",
    { class: page ? "note-form is-page" : "note-form" },
    text,
    h("p", { class: "muted small note-hint" }, keyed("Hit {key:Enter} to save.")),
    more,
    h(
      "div",
      { class: "note-form-row" },
      date,
      page ? time : null,
      h("label", { class: "check-label", for: "new-note-check-in" }, checkIn, " Check-in reminder"),
      moreToggle,
      add,
    ),
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!text.value.trim()) return text.focus();
    const note = {
      classId: student.classId,
      studentId: student.id,
      date: date.value || todayIso(),
      time: timeTouched ? time.value || null : nowTime(),
      text: text.value,
      did: did.value,
      tags: tags.filter((t) => newTags.has(t.id)).map((t) => t.id),
      checkIn: checkIn.checked,
    };
    // Cleared right away, so the next note can be typed at once.
    text.value = "";
    did.value = "";
    newTags.clear();
    drawPicker();
    checkIn.checked = false;
    date.value = todayIso();
    time.value = nowTime();
    timeTouched = false;
    if (!page) setMore(false);
    text.focus();
    await addNote(note);
    announce("Note added.");
  });
  enterSaves(text, () => form.requestSubmit());
  enterSaves(did, () => form.requestSubmit());

  // ── Filters (full page) ──
  const filter = { from, to: "", tagId: "" };
  const shownCount = h("span", { class: "muted small", role: "status" });
  const fromBox = h("input", { type: "date", value: from, "aria-label": "Notes from" });
  const toBox = h("input", { type: "date", "aria-label": "Notes to" });
  const tagSelect = h("select", { "aria-label": "Notes with the tag" });
  fromBox.addEventListener("change", () => ((filter.from = fromBox.value), drawList()));
  toBox.addEventListener("change", () => ((filter.to = toBox.value), drawList()));
  tagSelect.addEventListener("change", () => ((filter.tagId = tagSelect.value), drawList()));
  function drawTagSelect() {
    if (filter.tagId && !tags.some((t) => t.id === filter.tagId)) filter.tagId = "";
    fill(tagSelect, h("option", { value: "" }, "All tags"), tags.map((t) => h("option", { value: t.id, selected: t.id === filter.tagId }, t.name)));
  }
  const filters = page
    ? h(
        "div",
        { class: "note-filters" },
        h("h2", { class: "label" }, "Notes"),
        shownCount,
        h("label", { class: "small" }, "From ", fromBox),
        h("label", { class: "small" }, "to ", toBox),
        tagSelect,
      )
    : h("h4", { class: "label" }, "Notes ", h("span", { class: "label-aside" }, "(daily notes)"));

  // ── The log ──
  // Click a note (or Enter on it) to edit all of it. Enter or clicking
  // away saves (one Undo step), Shift+Enter is a new line, Esc puts it back.
  const list = h("ul", { class: page ? "plain-list note-list is-page" : "plain-list note-list", "aria-label": "Notes" });
  const allLink = h("p", { class: "small" });
  let editing = false;
  let stale = false; // something changed while a note was being edited

  function editNote(n, body) {
    editing = true;
    const box = h("textarea", { class: "note-edit", rows: Math.max(2, n.text.split("\n").length), "aria-label": `Edit note from ${formatWithWeekday(n.date)}` });
    box.value = n.text;
    const didBox = h("textarea", { class: "note-edit", rows: 1, "aria-label": "What I did", placeholder: "What I did (optional)" });
    didBox.value = n.did ?? "";
    const chosen = new Set(n.tags ?? []);
    const dateBox = h("input", { type: "date", value: n.date, "aria-label": "Note date" });
    const timeBox = h("input", { type: "time", value: n.time ?? "", "aria-label": "Note time" });
    const editor = h("div", { class: "note-editor" }, box, didBox, tagPicker(tags, chosen, { label: "Tags" }), h("div", { class: "note-form-row" }, dateBox, timeBox));
    body.replaceWith(editor);
    box.focus();

    let done = false;
    async function finish(save) {
      if (done) return;
      done = true;
      editing = false;
      const changes = { text: box.value.trim(), did: didBox.value.trim(), tags: tags.filter((t) => chosen.has(t.id)).map((t) => t.id), date: dateBox.value || n.date, time: timeBox.value || null };
      const before = { text: n.text, did: n.did ?? "", tags: tags.filter((t) => n.tags?.includes(t.id)).map((t) => t.id), date: n.date, time: n.time ?? null };
      if (save && !changes.text) announce("A note can’t be blank, so it was kept. Use its × to delete it.");
      else if (save && JSON.stringify(changes) !== JSON.stringify(before)) {
        await updateNote(n, changes);
        announce("Note saved.");
        if (stale) refresh();
        return;
      }
      drawList();
      if (stale) refresh();
    }
    enterSaves(box, () => finish(true));
    enterSaves(didBox, () => finish(true));
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Escape") finish(false);
    });
    editor.addEventListener("focusout", () => setTimeout(() => editor.contains(document.activeElement) || finish(true)));
  }

  function noteItem(n) {
    const noteTags = tagsOf(n, tags);
    const body = h(
      "div",
      { class: "note-body", tabindex: "0", role: "button", "aria-label": `Note from ${formatWithWeekday(n.date)}. Edit` },
      noteTags.length ? h("p", { class: "note-tags" }, noteTags.map((t) => h("span", { class: "tag-chip is-shown" }, t.name))) : null,
      h("p", { class: "note-text" }, n.text),
      n.did ? h("p", { class: "note-did small" }, h("span", { class: "muted" }, "Did: "), n.did) : null,
    );
    body.addEventListener("click", () => editNote(n, body));
    body.addEventListener("keydown", (event) => {
      if (event.target === body && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        editNote(n, body);
      }
    });
    return h(
      "li",
      { class: n.checkIn && !n.doneAt ? "note is-check-in" : "note" },
      h(
        "p",
        { class: "note-meta small" },
        h("span", { class: "num note-date" }, formatWithWeekday(n.date)),
        n.time ? h("span", { class: "num note-time" }, timeLabel(n.time)) : null,
        n.checkIn ? h("span", { class: "note-check" }, n.doneAt ? "✓ checked in" : "● check in") : null,
      ),
      // × shows when the note is hovered or the keyboard is on it.
      h("button", { type: "button", class: "note-delete", "aria-label": `Delete note from ${formatWithWeekday(n.date)}`, onclick: () => deleteNote(n.id).then(() => announce("Note deleted. Undo brings it back.")) }, h("span", { "aria-hidden": "true" }, "×")),
      body,
      n.checkIn
        ? h("div", { class: "button-row note-check-row" }, h("button", { type: "button", class: "small-button", onclick: () => setCheckInDone(n, !n.doneAt) }, n.doneAt ? "Not done" : "Done"))
        : null,
    );
  }

  function drawList() {
    if (editing) return void (stale = true);
    const shown = page ? filterNotes(notes, filter) : notes.slice(0, PANEL_SHOWS);
    if (page) shownCount.textContent = shown.length === notes.length ? `· ${notes.length}` : `· ${shown.length} shown of ${notes.length}`;
    fill(
      list,
      shown.length ? shown.map(noteItem) : h("li", { class: "muted small" }, notes.length ? "No notes in this range." : "No notes yet."),
    );
    fill(
      allLink,
      !page && notes.length > PANEL_SHOWS && onOpenPage
        ? h("button", { type: "button", class: "link-button", onclick: onOpenPage }, `All ${notes.length} notes ▸`)
        : null,
    );
  }

  async function refresh() {
    if (editing) return void (stale = true);
    stale = false;
    const [allTags, classNotes] = await Promise.all([listNoteTags(), listClassNotes(student.classId)]);
    const tagsChanged = JSON.stringify(allTags) !== JSON.stringify(tags);
    tags = allTags;
    notes = notesFor(classNotes, student.id);
    if (tagsChanged) {
      for (const id of [...newTags]) if (!tags.some((t) => t.id === id)) newTags.delete(id);
      if (!pickerBox.contains(document.activeElement)) drawPicker();
      if (page) drawTagSelect();
    }
    drawList();
  }
  whileConnected(list, "datachange", () => refresh().catch(() => {}));
  refresh();

  return {
    el: h("div", { class: page ? "student-notes is-page" : "student-notes" }, page ? null : filters, form, page ? filters : null, list, allLink),
    focusNew: () => text.focus(),
    filter: () => ({ ...filter }),
    notes: () => notes,
    tags: () => tags,
  };
}

// The side panel's notes: About, then the notes.
export function studentNotesPart(student, { onOpenPage } = {}) {
  return h("div", {}, aboutPart(student), notesPart(student, { onOpenPage }).el);
}
