// The Replies window: check in the parts of a family slip that came back,
// one row for each student in a class. Each reply is saved as a note on the
// student, tagged Family contact (data/family-replies.js).
//
// Ticking a box or writing in a row also marks it as back. ↑ ↓ ← → move
// around the table; Enter goes to the next student's words.
// All about single students, so it never opens in student view.

import { h, fill, nameBox, whileConnected } from "../../ui/dom.js";
import { announce } from "../../ui/toolbar.js";
import { getAppearance } from "../../ui/appearance.js";
import { listClasses, listStudents, sortStudents, currentClass, classLabel } from "../../data/classes.js";
import { listPlacements } from "../../data/scheduling.js";
import { linesOf, familySlipSettings } from "../../data/family-slip.js";
import { listReplies, saveReply } from "../../data/family-replies.js";
import { openWindow } from "./folder-windows.js";

// classId: the class to start on; null: the first the folder is scheduled for.
export async function openFamilyReplies({ unit, name, classId = null, control }) {
  const [classes, settings, placements] = await Promise.all([listClasses(), familySlipSettings(), listPlacements()]);
  const taught = new Set(placements.filter((p) => p.unitId === unit.id).map((p) => p.classId));
  const start = classes.find((c) => c.id === classId) ?? classes.find((c) => taught.has(c.id)) ?? (await currentClass(classes));

  let students = [];
  let replies = new Map(); // student id -> note
  let boxes = []; // the slip's boxes to tick: the table's columns
  let rows = new Map(); // student id -> { back, ticks: Map(text -> checkbox), comment, remind }
  const typed = new Map(); // student -> its words box, not saved yet

  // One save at a time, in the order they were made.
  let saving = Promise.resolve();
  const save = (student, changes) => (saving = saving.then(() => saveReply({ student, unitId: unit.id, unitName: name }, changes)));
  const flushTyped = () => {
    for (const [student, box] of typed) {
      // (Typed and erased again: nothing came back.)
      if (box.value.trim() || replies.has(student.id)) save(student, { comment: box.value });
    }
    typed.clear();
    return saving;
  };

  const count = h("span", { class: "small muted", role: "status" });
  const tableBox = h("div", {});
  const menu = h("select", { id: "replies-class" }, classes.map((c) => h("option", { value: c.id, selected: c.id === start?.id }, classLabel(c))));

  function row(student) {
    const check = (label, change) => {
      const box = h("input", { type: "checkbox", "aria-label": `${student.name}: ${label}` });
      box.addEventListener("change", () => change(box.checked));
      return box;
    };
    const back = check("came back", (on) => {
      if (on) return save(student, {});
      typed.delete(student);
      save(student, null);
      announce(`Took off the reply from ${student.name}, and its note. Undo brings it back.`);
    });
    const ticks = new Map(boxes.map((text) => [text, check(text, (on) => save(student, { tick: { text, on } }))]));
    const comment = nameBox({ class: "plain-box", "aria-label": `${student.name}: what they wrote` });
    comment.addEventListener("input", () => typed.set(student, comment));
    comment.addEventListener("change", flushTyped);
    const remind = check("check-in reminder", (on) => save(student, { remind: on }));
    rows.set(student.id, { back, ticks, comment, remind });
    return h("tr", {}, h("th", { scope: "row" }, student.name), [back, ...ticks.values()].map((b) => h("td", { class: "is-check" }, b)), h("td", {}, comment), h("td", { class: "is-check" }, remind));
  }

  function draw() {
    rows = new Map();
    fill(
      tableBox,
      students.length
        ? h(
            "table",
            { class: "replies-table" },
            h("thead", {}, h("tr", {}, ["Student", "Came back", ...boxes].map((t) => h("th", { scope: "col" }, t)), h("th", { scope: "col", class: "replies-words" }, "What they wrote"), h("th", { scope: "col" }, "Check-in reminder"))),
            h("tbody", {}, students.map(row)),
          )
        : h("p", { class: "muted" }, classes.length ? "No students in this class yet. Add them on the Students tab." : "No classes yet. Add one on the Students tab."),
    );
    show();
  }

  // What's saved, put in the boxes that are there (so the keyboard stays put).
  function show() {
    for (const s of students) {
      const note = replies.get(s.id);
      const r = rows.get(s.id);
      r.back.checked = Boolean(note);
      for (const [text, box] of r.ticks) box.checked = Boolean(note?.reply.ticks.includes(text));
      if (!typed.has(s)) r.comment.value = note?.reply.comment ?? "";
      r.remind.checked = Boolean(note?.checkIn);
    }
    count.textContent = students.length ? `${replies.size} of ${students.length} back` : "";
  }

  let run = 0; // only the newest reading is shown
  async function load({ again = false } = {}) {
    const mine = ++run;
    const id = menu.value;
    const [list, found] = id ? await Promise.all([listStudents(id), listReplies(unit.id, id)]) : [[], new Map()];
    if (mine !== run) return;
    replies = found;
    if (again) return show();
    students = sortStudents(list, getAppearance().nameOrder);
    // Boxes ticked before the slip's wording changed keep a column.
    boxes = [...new Set([...linesOf(settings.replies), ...[...found.values()].flatMap((n) => n.reply.ticks)])];
    draw();
  }
  menu.addEventListener("change", async () => {
    await flushTyped();
    load();
  });
  whileConnected(tableBox, "datachange", () => load({ again: true }));

  // Moving around like a spreadsheet.
  tableBox.addEventListener("keydown", (event) => {
    const box = event.target;
    const words = box.type === "search"; // nameBox() is a search box
    const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key] ?? (words && event.key === "Enter" && !event.isComposing ? [1, 0] : null);
    if (!by || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    // In the words, ← → move between the letters until they run out.
    if (words && by[1] && box.value && (box.selectionStart !== box.selectionEnd || box.selectionStart !== (by[1] < 0 ? 0 : box.value.length))) return;
    event.preventDefault();
    const line = box.closest("tr");
    const at = [...line.querySelectorAll("input")].indexOf(box);
    const next = by[0] ? (by[0] < 0 ? line.previousElementSibling : line.nextElementSibling) : line;
    const to = next?.querySelectorAll("input")[at + by[1]];
    if (to) to.focus();
    else if (event.key === "Enter") flushTyped();
  });

  await load();
  const outerFlush = control.flush;
  control.flush = async () => {
    await flushTyped();
    await outerFlush?.();
  };
  return openWindow({
    id: "u-replies",
    title: "Replies",
    name,
    hint: "Each reply is saved in the student’s notes, tagged Family contact. A check-in reminder also shows on that class’s day.",
    buttons: h("span", { class: "goals-dt-buttons" }, count, h("label", { class: "small", for: menu.id }, "Class"), menu),
    body: h("div", { class: "private" }, tableBox),
    keyId: "classwork-replies",
    control,
    reload: () => load({ again: true }),
    afterOpen: (dialog) => (dialog.querySelector("tbody input") ?? menu).focus(),
    beforeClose: flushTyped,
  });
}
