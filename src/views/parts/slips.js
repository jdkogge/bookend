// Printed slips for do-nows and exit tickets: half a letter page each, two
// on every sheet (cut along the dashed line). Each slip has blanks for the
// student's name, date and class, the question already typed in, the
// learning targets in small type under it, and writing lines filling the
// rest. Always light, like all printing.

import { h } from "../../ui/dom.js";
import { typeLabel, itemName } from "../../data/classwork.js";

export const SLIP_TYPES = ["do-now", "exit-ticket"];
const LINES = 24; // more than fit; the slip cuts off the rest

// The slips for a day: the do-nows and exit tickets of every class that
// meets (do-nows first), each once, with how many students get it.
// classDays: from data/itinerary.js classDay. students: every student.
export function slipsForDay(classDays, { students = [], targets = [] }) {
  const byId = new Map();
  for (const type of SLIP_TYPES)
    for (const c of classDays)
      for (const w of c.work) {
        if (w.item.type !== type) continue;
        const slip = byId.get(w.item.id) ?? slipFor(w.item, targets);
        slip.students += students.filter((s) => s.classId === c.classId).length;
        byId.set(w.item.id, slip);
      }
  return [...byId.values()];
}

// One slip's content: { item, question, targets [text], students }.
export function slipFor(item, targets = []) {
  const textById = new Map(targets.map((t) => [t.id, t.text?.trim()]));
  return {
    item,
    question: item.prompt?.trim() || itemName(item),
    targets: (item.targetIds ?? []).map((id) => textById.get(id)).filter(Boolean),
    students: 0,
  };
}

function slip(s) {
  const blank = (label, cls) => h("span", { class: `slip-blank ${cls}` }, h("span", { class: "slip-blank-label" }, label), h("span", { class: "slip-blank-line" }));
  return h(
    "div",
    { class: "slip" },
    h("div", { class: "slip-blanks" }, blank("Name", "is-name"), blank("Date", "is-date"), blank("Class", "is-class")),
    h("p", { class: "slip-type" }, typeLabel(s.item.type)),
    h("p", { class: "slip-question" }, s.question),
    s.targets.length ? h("p", { class: "slip-target" }, `${s.targets.length > 1 ? "Learning targets" : "Learning target"}: ${s.targets.join(" · ")}`) : null,
    h("div", { class: "slip-lines", "aria-hidden": "true" }, Array.from({ length: LINES }, () => h("div", { class: "slip-line" }))),
  );
}

// Print the slips. copies: "one" (one sheet of each, to copy) or "class"
// (enough sheets for one slip per student, at least one sheet).
export function printSlips(slips, { copies = "one" } = {}) {
  const sheet = h("div", { class: "print-area slips-print" });
  for (const s of slips) {
    const sheets = copies === "class" ? Math.max(1, Math.ceil(s.students / 2)) : 1;
    for (let i = 0; i < sheets; i++) sheet.append(h("div", { class: "slip-page" }, slip(s), slip(s)));
  }
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
}
