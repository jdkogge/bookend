// Classes and rosters.
//
// Left panel:  your classes, grouped by grade. Click one to open it.
// Main view:   the open class: its roster, and a field to add students.
// Right panel: the selected student's summary, with rename and remove.
// Full page:   one student (double-click, Shift+Enter or ⤢): their notes
//              with a date range and tag filter, Print log…, About, and a
//              short grades summary. Esc goes back to the roster.
//
// Keys on this page: N new class, E edit class, A add students,
// ↑/↓ previous/next student, Delete remove student.
// Stars (stored as merits; called "hearts" in older code) are given with buttons only.

import { h, nameBox, keyCaps, keyedText, whileConnected, fill } from "../ui/dom.js";
import { keyFor } from "../ui/keyboard.js";
import { studentNotesPart, notesPart, aboutPart } from "./parts/student-notes.js";
import { openNotesLogPrint } from "./parts/notes-log-print.js";
import { studentSummary } from "./parts/student-summary.js";
import { homeLanguagePart } from "./parts/home-language.js";
import { listLanguages } from "../data/languages.js";
import { listNoteTags } from "../data/note-tags.js";
import { createJobsBox } from "./parts/class-jobs.js";
import { listClassNotes, openCheckIns, notesFor } from "../data/student-notes.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { confirmAction } from "../ui/confirm.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick } from "../ui/selection.js";
import { GRADES, gradeLabel, gradeGroups } from "../data/grades.js";
import {
  listClasses,
  saveClass,
  deleteClass,
  currentClass,
  setCurrentClassId,
  listStudents,
  sortStudents,
  addStudents,
  namesFromText,
  renameStudent,
  removeStudents,
  classLabel as classLabelOf,
} from "../data/classes.js";
import { getSetting, setSetting } from "../data/db.js";
import { getAppearance } from "../ui/appearance.js";
import { loadSchedule } from "../data/schedule.js";
import { listMerits, addMerits, meritPeriods, meritTotals } from "../data/merits.js";
import { openHeartsSummary } from "./parts/hearts-summary.js";


// The page currently on screen (so toolbar shortcuts can reach it).
let view = null;

// ── Class form ─────────────────────────────

async function classForm(existing = null) {
  const values = await openFormDialog({
    title: existing ? "Edit class" : "New class",
    fields: [
      { name: "name", label: "Name", hint: "e.g. 7th – Ms. Rivera, 3A, or Period 2 Art", value: existing?.name, required: true },
      {
        name: "grade",
        label: "Grade level",
        type: "select",
        value: existing?.grade ?? "",
        required: true,
        options: [
          ...(existing ? [] : [{ value: "", label: "Choose a grade level" }]),
          ...(existing && !GRADES.some((g) => g.id === existing.grade)
            ? [{ value: existing.grade, label: gradeLabel(existing.grade) }]
            : []),
          ...GRADES.map((g) => ({ value: g.id, label: g.label })),
        ],
      },
      { name: "room", label: "Room or note", hint: "optional, e.g. Room 12", value: existing?.room },
    ],
    submitLabel: existing ? "Save" : "Add class",
    extraButton: existing ? { id: "delete", label: "Delete class…" } : null,
  });
  if (!values) return;

  if (values.action === "delete") return confirmDeleteClass(existing);

  if (!existing) view?.focusAddStudentsWhenReady();
  const saved = await saveClass({ ...existing, ...values });
  await setCurrentClassId(saved.id);
  announce(existing ? `Saved ${saved.name}.` : `Added ${saved.name}. Now add students.`);
}

// Delete a class after a confirmation (from Edit class, or ⌫ when no
// student is selected). The class name shows in the highlight color so
// it's clear which class is about to go.
async function confirmDeleteClass(klass) {
  const count = (await listStudents(klass.id)).length;
  const name = () => h("strong", { class: "accent-text" }, klass.name);
  const ok = await confirmAction({
    title: ["Delete ", name(), "?"],
    message: [
      h("p", {}, "This deletes ", name(), ", its roster of ", `${count} ${count === 1 ? "student" : "students"}`,
        ", and its grades, scans, notes, and schedule."),
      "You can Undo this until you close the tab. After that, only a backup brings it back.",
    ],
    confirmLabel: "Delete class",
  });
  if (ok) {
    await deleteClass(klass.id);
    announce(`Deleted ${klass.name}.`);
  }
}

// ── Student summary (right panel) ──────────

const NO_CLASS = "No classes yet. Press {key:classes-new} to add one.";

function studentPanel(student, klass, { onRename, onRemove, onOpenPage, hearts, classHearts, periodLabel, onHeart }) {
  return h(
    "div",
    {},
    h(
      "div",
      { class: "summary-title-row" },
      h("h3", { class: "summary-title" }, student.name),
      h("button", { type: "button", class: "small-button", title: "Full page", "aria-label": `Open ${student.name} full page`, onclick: onOpenPage }, "⤢"),
    ),
    h(
      "div",
      // Each student's stars, like their notes, hide in student view
      // (class "private"; see src/ui/student-view.js). Giving stars still works.
      { class: "heart-row private" },
      h("span", { class: "heart-count num", "aria-label": `${hearts} stars ${periodLabel.toLowerCase()}` }, `★ ${hearts}`),
      h("span", { class: "muted small" }, ` ${periodLabel.toLowerCase()}` + (classHearts ? ` (${classHearts} from class stars)` : "")),
    ),
    h(
      "div",
      { class: "heart-buttons" },
      h("button", { type: "button", class: "small-button", onclick: () => onHeart(-1), "aria-label": "Take back a star" }, "− ★"),
      h("button", { type: "button", class: "small-button", onclick: () => onHeart(1), "aria-label": "Give a star" }, "+ ★"),
    ),
    h(
      "dl",
      { class: "summary" },
      h("dt", {}, "Class"),
      h("dd", {}, klass.name),
      h("dt", {}, "Grade"),
      h("dd", {}, gradeLabel(klass.grade)),
    ),
    h("p", { class: "small private" }, h("a", { href: "#/data" }, "Grades and trends on the Data tab")),
    h(
      "div",
      { class: "button-row" },
      h("button", { type: "button", onclick: onRename }, "Rename"),
      h("button", { type: "button", onclick: onRemove }, "Remove ", keyCaps(keyFor("classes-remove-student"))),
    ),
  );
}

function renameForm(student, { onSave, onCancel }) {
  // A search box with no "name" in its attributes, so Safari doesn't offer
  // Contacts here (see pages-view.js).
  const input = h("input", { type: "search", id: "rename-student", class: "plain-search", value: student.name, autocomplete: "off", autocorrect: "off", autocapitalize: "off", spellcheck: "false" });
  const form = h(
    "form",
    { class: "rename-form" },
    h("h3", { class: "summary-title" }, "Rename student"),
    h("label", { for: "rename-student" }, "Name"),
    input,
    h(
      "div",
      { class: "button-row" },
      h("button", { type: "submit", class: "button-strong" }, "Save"),
      h("button", { type: "button", onclick: onCancel }, "Cancel"),
    ),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (input.value.trim()) onSave(input.value);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") onCancel();
  });
  queueMicrotask(() => input.select());
  return form;
}

// ── The page ───────────────────────────────

function createView(showDetail, setPanels) {
  const classList = h("div", {});
  // The main area shows the roster, or one student full page.
  const rosterBox = h("div", {});
  const pageBox = h("div", { class: "private" }); // all about one student
  const main = h("div", {}, rosterBox, pageBox);

  let classes = [];
  let klass = null; // the open class
  let students = [];
  // Roster selection: click, Shift-click, ⌘-click, Shift+↑/↓, ⌘A.
  const sel = createSelection({
    order: () => students.map((s) => s.id),
    onChange: () => {
      renderMain();
      renderDetail();
    },
  });
  const single = () => (sel.size === 1 ? students.find((s) => s.id === sel.list()[0]) ?? null : null);

  // Notes: the open check-ins mark roster tiles; the panel part is kept
  // while the same student stays selected (see parts/student-notes.js).
  let checkIns = new Set();
  let languages = []; // Setup → Languages, for home languages
  const languageName = (student) => languages.find((l) => l.code === student.homeLanguage)?.name;
  let detailBox = null; // { el, top, studentId }
  const jobsBox = createJobsBox();

  // Full page: the student shown (remembered as the setting "studentPage").
  let pageId = null;
  let pageView = null; // { el, studentId, top, side, notes }
  let yearStart = "";
  let pageRead = false; // the remembered full page has been read
  const pageStudent = () => (pageId ? students.find((s) => s.id === pageId) ?? null : null);

  // Hearts: a dated log, totalled over the chosen period.
  let merits = [];
  let periods = meritPeriods(null);
  let periodId = "block";
  let heartBar = null;
  const period = () => periods.find((p) => p.id === periodId) ?? periods.find((p) => p.id === "week");
  const totals = () => meritTotals(merits, period());

  async function giveHearts(delta, { toClass = false } = {}) {
    if (!klass) return;
    const ids = toClass ? [null] : sel.list();
    if (!ids.length) {
      cantDo("Select one or more students first.");
      return;
    }
    await addMerits(klass.id, ids, delta);
    const who = toClass ? "the class" : ids.length === 1 ? students.find((s) => s.id === ids[0])?.name : `${ids.length} students`;
    announce(delta > 0 ? `Star for ${who}.` : `Took back a star from ${who}.`);
  }

  function renderHeartBar() {
    if (!heartBar) return;
    const select = h("select", { id: "heart-period", "aria-label": "Count stars for" }, periods.map((p) => h("option", { value: p.id, selected: p.id === period().id }, p.label)));
    select.addEventListener("change", () => {
      periodId = select.value;
      setSetting("heartPeriod", periodId);
      renderHeartBar();
      renderMain();
      renderDetail();
    });
    const { classTotal } = totals();
    fill(
      heartBar,
      h("label", { for: "heart-period", class: "label-inline" }, "Stars"),
      select,
      h("span", { class: "heart-count num class-hearts", "aria-label": `Class stars: ${classTotal}` }, `Class ★ ${classTotal}`),
      h("button", { type: "button", class: "small-button", "aria-label": "Take back a class star", onclick: () => giveHearts(-1, { toClass: true }) }, "− ★"),
      h("button", { type: "button", class: "small-button", "aria-label": "Give the class a star", onclick: () => giveHearts(1, { toClass: true }) }, "+ ★"),
      h(
        "button",
        { type: "button", class: "small-button private", onclick: () => openHeartsSummary({ classId: klass.id, className: classLabelOf(klass), students, periods, periodId: period().id }) },
        "Star summary…",
      ),
    );
  }
  let shownClassId = undefined; // which class the main view was built for
  let focusAddWhenReady = false; // put the cursor in "Add students" once drawn

  // Parts of the main view that stay put while typing names.
  let heading, details, rosterHeading, roster, addInput, addMessage;

  function emptyDetail() {
    showDetail(h("p", { class: "muted" }, klass ? "Select a student to see their summary." : "Add a class first."));
  }

  // Left panel: classes grouped by grade.
  function renderClassList() {
    if (!classes.length) {
      fill(classList, h("p", { class: "muted" }, "No classes yet."));
      return;
    }
    const groups = [];
    for (const { label, classes: inGrade } of gradeGroups(classes)) {
      groups.push(
        h("h3", { class: "label" }, label),
        h(
          "ul",
          { class: "plain-list" },
          inGrade.map((c) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  type: "button",
                  class: "list-item",
                  "aria-pressed": String(c.id === klass?.id),
                  // Choosing a class lets go of selected students, so ⌫
                  // then acts on the class.
                  onclick: () => {
                    sel.only(null);
                    setCurrentClassId(c.id);
                  },
                },
                c.name,
                c.room ? h("span", { class: "muted small" }, ` (${c.room})`) : null,
              ),
            ),
          ),
        ),
      );
    }
    fill(classList, ...groups);
  }

  // Main view, built once per class.
  function buildMain() {
    shownClassId = klass?.id ?? null;
    if (!klass) {
      fill(rosterBox,
        h("h1", { class: "visually-hidden" }, "Students"), // the tab already says it
        h("p", {}, "No classes yet. Add your first class to start a roster."),
        h("button", { type: "button", onclick: () => classForm() }, "+ New class ", keyCaps(keyFor("classes-new"))),
      );
      return;
    }

    heading = h("h1", {});
    details = h("p", { class: "muted" });
    addMessage = h("p", { class: "form-message", role: "status" });
    addInput = nameBox({
      id: "add-students",
      class: "wide-input",
      autocomplete: "off",
      placeholder: keyedText("Type a name and press {key:Enter}, or paste a list"),
    });
    addInput.addEventListener("keydown", async (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        // Take the name and clear the field right away, so typing the
        // next name can start immediately.
        const names = namesFromText(addInput.value);
        addInput.value = "";
        await add(names);
      } else if (event.key === "Escape") {
        addInput.blur();
      }
    });
    // Pasting several lines adds them all at once.
    addInput.addEventListener("paste", async (event) => {
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!/\r?\n/.test(text.trim())) return; // one name: paste normally
      event.preventDefault();
      await add(namesFromText(text));
    });

    rosterHeading = h("h2", { class: "label" });
    heartBar = h("div", { class: "heart-bar" });
    roster = h("ul", { class: "plain-list roster", "aria-label": "Roster" });
    attachListKeys(roster, sel, { onDelete: () => deleteKey() });
    if (focusAddWhenReady) {
      focusAddWhenReady = false;
      queueMicrotask(() => addInput.focus());
    }

    fill(rosterBox,
      h("div", { class: "page-heading" }, h("div", {}, heading, details)),
      h(
        "div",
        { class: "add-students" },
        h("label", { for: "add-students" }, "Add students ", keyCaps(keyFor("classes-add-students"))),
        addInput,
        h("p", { class: "muted small" }, "One name per line when pasting. If a line has columns, only the first is kept. \"Last, First\" names become \"First Last\"."),
        addMessage,
      ),
      rosterHeading,
      heartBar,
      roster,
      jobsBox.el,
    );
    renderHeartBar();
  }

  // Saves run one after another, in the order typed, so the duplicate
  // check always sees the names saved just before.
  let saving = Promise.resolve();
  function add(names) {
    if (!names.length) return saving;
    const classId = klass.id;
    saving = saving.then(() => addAndReport(classId, names));
    return saving;
  }

  async function addAndReport(classId, names) {
    const { added, skipped, flipped } = await addStudents(classId, names);
    const parts = [];
    if (added.length) parts.push(`Added ${added.length} ${added.length === 1 ? "student" : "students"}.`);
    if (flipped) parts.push(`Turned ${flipped} "Last, First" ${flipped === 1 ? "name" : "names"} into "First Last".`);
    if (skipped.length) parts.push(`Skipped ${skipped.length} already on the roster: ${skipped.join(", ")}.`);
    addMessage.textContent = parts.join(" ");
  }

  // Update the parts of the main view that show data.
  function renderMain() {
    if ((klass?.id ?? null) !== shownClassId) buildMain();
    const shown = pageStudent();
    rosterBox.hidden = Boolean(shown);
    pageBox.hidden = !shown;
    setPanels?.({ left: !shown, right: !shown });
    updateToolbar(Boolean(shown));
    if (shown) renderPage(shown);
    else if (pageView) {
      fill(pageBox);
      pageView = null;
    }
    if (!klass) return;

    heading.textContent = klass.name;
    details.textContent = [gradeLabel(klass.grade), klass.room && `Room ${klass.room}`].filter(Boolean).join(" · ");
    rosterHeading.textContent = `Roster · ${students.length} ${students.length === 1 ? "student" : "students"}`;

    const hadFocus = roster.contains(document.activeElement);
    fill(roster,
      ...students.map((student) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "list-item",
              "data-id": student.id,
              "aria-pressed": String(sel.has(student.id)),
              onclick: selectOnClick(sel, student.id),
              ondblclick: () => openPage(student.id),
            },
            h("span", { class: "student-name" }, student.name),
            languageName(student) ? h("span", { class: "home-language-mark muted small private" }, languageName(student)) : null,
            checkIns.has(student.id) ? h("span", { class: "check-in-mark private", title: "Check in" }, h("span", { "aria-hidden": "true" }, "●"), h("span", { class: "visually-hidden" }, ", check in")) : null,
            (() => {
              const n = totals().studentTotal(student.id);
              return n ? h("span", { class: "heart-count num private", "aria-label": `, ${n} stars` }, `★ ${n}`) : null;
            })(),
          ),
        ),
      ),
    );
    if (!students.length) roster.append(h("li", { class: "muted" }, "No students yet."));
    if (hadFocus) focusSelected();
  }

  function focusSelected() {
    restoreFocus(roster, sel);
  }

  // ── Full page ──
  // The roster's toolbar buttons, or the full page's.
  function updateToolbar(onPage) {
    const show = (id, on) => document.querySelector(`.toolbar [data-action="${id}"]`)?.toggleAttribute("hidden", !on);
    for (const id of ["classes-new", "classes-edit", "classes-add-students", "classes-jobs", "classes-open-student"]) show(id, !onPage);
    for (const id of ["classes-new-note", "classes-print-log", "classes-back"]) show(id, onPage);
  }

  // Built once per student, so the notes being typed stay put; the top
  // (name, stars) and the summary redraw with the data.
  function renderPage(student) {
    if (!pageView || pageView.studentId !== student.id || !pageView.el.isConnected) {
      const top = h("div", {});
      const side = h("div", { class: "student-page-summary" });
      const notes = notesPart(student, { page: true, from: yearStart });
      const el = h(
        "div",
        { class: "student-page" },
        h("div", { class: "student-page-main" }, top, notes.el),
        h("aside", { class: "student-page-side", "aria-label": "About and grades" }, homeLanguagePart([student]), aboutPart(student, { rows: 4 }), side),
      );
      pageView = { el, studentId: student.id, top, side, notes, summaries: 0 };
      fill(pageBox, el);
    }
    const index = students.findIndex((s) => s.id === student.id);
    const { classTotal } = totals();
    const hearts = totals().studentTotal(student.id);
    fill(
      pageView.top,
      h(
        "p",
        { class: "student-page-path small" },
        h("button", { type: "button", class: "link-button", onclick: () => closePage() }, "Students"),
        h("span", { "aria-hidden": "true" }, " ▸ "),
        h("button", { type: "button", class: "link-button", onclick: () => closePage() }, classLabelOf(klass)),
        h("span", { "aria-hidden": "true" }, " ▸ "),
        h("span", { "aria-current": "page" }, student.name),
        h("span", { class: "muted num" }, ` · ${index + 1} of ${students.length}`),
        h("button", { type: "button", class: "student-page-close", "aria-label": "Back to the roster", title: "Back to the roster", onclick: () => closePage() }, "✕"),
      ),
      h(
        "div",
        { class: "student-page-name" },
        h("h1", { tabindex: "-1" }, student.name),
        h("span", { class: "heart-count num", "aria-label": `${hearts} stars ${period().label.toLowerCase()}` }, `★ ${hearts}`),
        h("span", { class: "muted small" }, ` ${period().label.toLowerCase()}` + (classTotal ? ` (${classTotal} from class stars)` : "")),
        h("button", { type: "button", class: "small-button", onclick: () => giveHearts(-1), "aria-label": "Take back a star" }, "− ★"),
        h("button", { type: "button", class: "small-button", onclick: () => giveHearts(1), "aria-label": "Give a star" }, "+ ★"),
      ),
    );
    // Only the newest summary counts (they load one after another).
    const n = ++pageView.summaries;
    const view = pageView;
    studentSummary(student).then((box) => view === pageView && n === view.summaries && fill(view.side, box)).catch(() => {});
  }

  function openPage(id = single()?.id) {
    if (!klass) return cantDo(NO_CLASS);
    if (pageStudent()) return cantDo("This student is open full page already. {key:classes-back} goes back to the roster.");
    if (!id) return cantDo(sel.size > 1 ? "Select one student to open full page." : "Select a student first (click a name, or use ↑ ↓).");
    pageId = id;
    sel.only(id, { silent: true });
    setSetting("studentPage", id);
    renderMain();
    renderDetail();
    pageBox.querySelector("h1")?.focus();
  }

  function closePage() {
    if (!pageStudent()) return sel.size ? sel.clear() : cantDo("Nothing to go back from. Double-click a student to open them full page.");
    pageId = null;
    setSetting("studentPage", null);
    renderMain();
    renderDetail();
    focusSelected();
  }

  function newNote() {
    const shown = pageStudent();
    if (shown) return pageView?.notes.focusNew();
    const box = document.getElementById("new-note");
    if (single() && box) return box.focus();
    return cantDo("Select a student first (click a name, or use ↑ ↓).");
  }

  // The Home language menu, for the selected students (or the full page's).
  function focusLanguage() {
    if (!klass) return cantDo(NO_CLASS);
    if (!sel.size) return cantDo("Select one or more students first (click a name, or use ↑ ↓).");
    const menu = document.getElementById("home-language");
    if (!menu || menu.closest("[hidden]")) return cantDo("No languages yet. Add the ones your families read in Setup → Languages.");
    menu.focus();
  }

  async function printLog() {
    const student = pageStudent() ?? single();
    if (!student) return cantDo("Select a student first (click a name, or use ↑ ↓).");
    const [notes, tags] = await Promise.all([listClassNotes(student.classId), listNoteTags()]);
    const filter = pageView?.studentId === student.id ? pageView.notes.filter() : { from: yearStart, to: "", tagId: "" };
    await openNotesLogPrint({ student, className: classLabelOf(klass), notes: notesFor(notes, student.id), tags, filter });
  }

  function renderDetail() {
    // Full page: the right panel is off. Nothing is built there, so the
    // page's note boxes are the only ones.
    if (pageStudent()) {
      detailBox = null;
      showDetail(h("p", { class: "muted" }, "Shown full page."));
      return;
    }
    if (sel.size > 1) {
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, `${sel.size} students selected`),
          h("p", { class: "muted small" }, "Shift-click selects a range; ⌘-click (Ctrl-click) adds or removes one."),
          homeLanguagePart(students.filter((s) => sel.has(s.id)), { onSaved: focusSelected }),
          h(
            "div",
            { class: "button-row group-actions" },
            h("button", { type: "button", onclick: () => giveHearts(1) }, `+ ★ for ${sel.size}`),
            h("button", { type: "button", onclick: () => removeSelected() }, `Remove ${sel.size}… `, keyCaps(keyFor("classes-remove-student"))),
            h("button", { type: "button", onclick: () => sel.clear() }, "Clear selection ", keyCaps("Escape")),
          ),
        ),
      );
      return;
    }
    const student = single();
    if (!student) return emptyDetail();
    const top = studentPanel(student, klass, {
      onRename: () => startRename(student),
      onRemove: () => removeSelected(),
      onOpenPage: () => openPage(student.id),
      hearts: totals().studentTotal(student.id),
      classHearts: totals().classTotal,
      periodLabel: period().label,
      onHeart: (delta) => giveHearts(delta),
    });
    // Same student still shown: update the top only, so the notes (and
    // whatever is being typed there) stay put.
    if (detailBox?.el.isConnected && detailBox.studentId === student.id) {
      fill(detailBox.top, top);
      return;
    }
    const topBox = h("div", {}, top);
    detailBox = { el: h("div", {}, topBox, homeLanguagePart([student], { onSaved: focusSelected }), h("div", { class: "private" }, studentNotesPart(student, { onOpenPage: () => openPage(student.id) }))), top: topBox, studentId: student.id };
    showDetail(detailBox.el);
  }


  function startRename(student) {
    showDetail(
      renameForm(student, {
        onSave: async (name) => {
          await renameStudent(student, name);
          announce(`Renamed to ${name.trim()}.`);
          focusSelected();
        },
        onCancel: () => {
          renderDetail();
          focusSelected();
        },
      }),
    );
  }

  // ⌫: removes the selected students; with no student selected (or
  // from the class list on the left), deletes the open class.
  function deleteKey() {
    if (!klass) return cantDo(NO_CLASS);
    if (pageStudent()) return cantDo(`To remove ${pageStudent().name}, go back to the roster ({key:classes-back}) first.`);
    if (sel.size && !classList.contains(document.activeElement)) return removeSelected();
    return confirmDeleteClass(klass);
  }

  // Remove every selected student, with one confirmation.
  async function removeSelected() {
    const ids = sel.list();
    if (!ids.length) return cantDo(students.length ? "Select a student first (click a name, or use ↑ ↓)." : "No students to remove.");
    const one = ids.length === 1 ? students.find((s) => s.id === ids[0]) : null;
    const who = one ? one.name : `${ids.length} students`;
    const ok = await confirmAction({
      title: `Remove ${who}?`,
      message: [`${who} will be removed from ${klass.name}.`],
      confirmLabel: one ? "Remove student" : `Remove ${ids.length} students`,
    });
    if (!ok) return;
    // Select the student after the removed ones, to keep going with the keyboard.
    const last = students.findIndex((s) => s.id === ids[ids.length - 1]);
    const first = students.findIndex((s) => s.id === ids[0]);
    const next = students.slice(last + 1).find((s) => !ids.includes(s.id)) ?? students[first - 1];
    await removeStudents(ids);
    sel.only(next?.id ?? null, { silent: true });
    announce(`Removed ${who}.`);
    renderDetail();
    focusSelected();
  }

  function step(direction) {
    if (!klass) return cantDo(NO_CLASS);
    if (!students.length) return cantDo("No students in this class yet. Press {key:classes-add-students} to add them.");
    sel.step(direction);
    // Full page: show the next student full page.
    if (pageStudent() && single() && single().id !== pageId) {
      pageId = single().id;
      setSetting("studentPage", pageId);
      renderMain();
      return;
    }
    focusSelected();
  }

  // Redraw from saved data. Several changes can arrive at once (saving a
  // class also selects it), so redraws run one at a time, and a change
  // that arrives mid-redraw triggers one more.
  let refreshing = null;
  let again = false;
  function refresh() {
    if (refreshing) {
      again = true;
      return refreshing;
    }
    refreshing = (async () => {
      do {
        again = false;
        await load();
      } while (again);
      refreshing = null;
    })();
    return refreshing;
  }

  async function load() {
    classes = await listClasses();
    const nextClass = await currentClass(classes);
    if (nextClass?.id !== klass?.id) sel.only(null, { silent: true }); // new class: clear selection
    klass = nextClass;
    students = klass ? sortStudents(await listStudents(klass.id), getAppearance().nameOrder) : [];
    sel.prune();
    const [schedule, savedPeriod, savedPage] = await Promise.all([loadSchedule(), getSetting("heartPeriod"), getSetting("studentPage")]);
    languages = await listLanguages();
    yearStart = schedule.settings?.yearStart ?? "";
    // The full page stays open across visits (read on the first load only,
    // so a save in progress can't close it), while that student is in the
    // open class.
    if (!pageRead) {
      pageRead = true;
      pageId = savedPage ?? null;
    }
    if (pageId && !students.some((s) => s.id === pageId)) {
      pageId = null;
      setSetting("studentPage", null);
    }
    if (pageId && !(sel.size === 1 && sel.has(pageId))) sel.only(pageId, { silent: true });
    periods = meritPeriods(schedule);
    periodId = savedPeriod ?? (periods.some((p) => p.id === "block") ? "block" : "week");
    merits = klass ? await listMerits(klass.id) : [];
    checkIns = new Set(klass ? openCheckIns(await listClassNotes(klass.id)).map((n) => n.studentId) : []);
    renderClassList();
    renderMain();
    renderHeartBar();
    renderDetail();
    await jobsBox.show(klass, students);
  }

  whileConnected(main, "datachange", refresh);
  whileConnected(main, "settingschange", refresh);

  return {
    classList,
    main,
    refresh,
    newClass: () => classForm(),
    editClass: () => (klass ? classForm(klass) : cantDo(NO_CLASS)),
    focusAddStudents: () => (addInput?.isConnected ? addInput.focus() : cantDo(NO_CLASS)),
    focusAddStudentsWhenReady: () => (focusAddWhenReady = true),
    step,
    removeSelected,
    deleteKey,
    editJobs: () => (klass ? jobsBox.edit() : cantDo(NO_CLASS)),
    giveHearts,
    openPage: () => openPage(),
    closePage,
    newNote,
    focusLanguage,
    printLog,
    // Move to the previous or next class in the left panel's order.
    async stepClass(direction) {
      if (!classes.length) return cantDo(NO_CLASS);
      if (classes.length === 1) return cantDo("This is your only class.");
      const index = classes.findIndex((c) => c.id === klass?.id);
      const next = classes[(index + direction + classes.length) % classes.length];
      await setCurrentClassId(next.id);
    },
  };
}

// The Students page (first called Classes; its path and file keep the old
// name). All of it is about students, so the whole tab hides in student view.
export const classesPage = {
  path: "classes",
  aliases: ["students"],
  private: true, // hidden in student view (src/ui/student-view.js)
  cheatSheet: [
    {
      title: "Classes",
      rows: [
        { ids: ["classes-prev-class", "classes-next-class"], text: "Previous / next" },
        { ids: ["classes-new", "classes-edit"], text: "New / edit" },
        { ids: ["classes-jobs"], text: "This week’s jobs" },
      ],
    },
    {
      title: "Students",
      rows: [
        { ids: ["classes-prev-student", "classes-next-student"], text: "Previous / next" },
        { ids: ["classes-add-students"], text: "Add students" },
        { ids: ["classes-remove-student"], text: "Remove (none selected: delete the class)" },
        { ids: ["classes-open-student", "classes-back"], text: "Full page / back" },
        { ids: ["classes-new-note"], text: "New note" },
        { ids: ["classes-language"], text: "Home language" },
        { ids: ["classes-print-log"], text: "Print notes" },
      ],
    },
  ],
  title: "Students",
  glyph: "☷",
  shortcut: "s",
  actions: [
    { id: "classes-new", key: "n", label: "+ New class", description: "New class", run: () => view?.newClass() },
    { id: "classes-edit", key: "e", label: "Edit class", description: "Edit the open class", run: () => view?.editClass() },
    {
      id: "classes-add-students",
      key: "a",
      label: "Add students",
      description: "Add students (type or paste names)",
      run: () => view?.focusAddStudents(),
    },
    { id: "classes-jobs", key: "j", label: "Jobs…", description: "Change this week’s jobs", run: () => view?.editJobs() },
    { id: "classes-open-student", key: "Shift+Enter", label: "Full page", description: "Open the selected student full page", run: () => view?.openPage() },
    { id: "classes-new-note", key: "Shift+N", label: "+ New note", description: "Write a note on the selected student", run: () => view?.newNote() },
    { id: "classes-language", key: "l", description: "Home language of the selected students", run: () => view?.focusLanguage(), toolbar: false },
    { id: "classes-print-log", key: "Shift+P", label: "Print log…", description: "Print the student’s notes as a dated log", run: () => view?.printLog() },
    { id: "classes-back", key: "Escape", label: "Back", description: "Back to the roster (or let go of the selected students)", run: () => view?.closePage() },
    { id: "classes-next-student", key: "ArrowDown", description: "Next student", run: () => view?.step(1), toolbar: false },
    { id: "classes-prev-student", key: "ArrowUp", description: "Previous student", run: () => view?.step(-1), toolbar: false },
    { id: "classes-prev-class", key: "Shift+ArrowUp", description: "Previous class", run: () => view?.stepClass(-1), toolbar: false },
    { id: "classes-next-class", key: "Shift+ArrowDown", description: "Next class", run: () => view?.stepClass(1), toolbar: false },
    {
      id: "classes-remove-student",
      key: "Backspace",
      description: "Remove the selected students (none selected: delete the class)",
      run: () => view?.deleteKey(),
      toolbar: false,
    },
  ],
  render: ({ showDetail, setPanels }) => {
    view = createView(showDetail, setPanels);
    view.refresh();
    return {
      leftTitle: "Classes",
      left: view.classList,
      main: view.main,
      rightTitle: "Student",
      right: h("p", { class: "muted" }, "Select a student to see their summary."),
    };
  },
};
