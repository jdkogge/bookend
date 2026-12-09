// Printed slips for do-nows and exit tickets: half a letter page each, two
// on every sheet (cut along the dashed line). Each slip has blanks for the
// student's name, date and class, the question already typed in, the
// learning targets in small type under it, and writing lines filling the
// rest. Always light, like all printing.
//
// Success criteria slips (checklists) look the same: the blanks, then the
// folder (or classwork) the class is working on, then each standard with
// its learning targets (or success criteria) under it, each with a box for
// students to tick as they reach it (big enough for dry erase in a
// sleeve), and no writing lines.

import { h } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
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

// The checklist slips for a day: one for each class that meets with
// standards or targets that day, the same slip shared by classes that
// would get the same one. Standards and targets come from the day's
// classwork, or if it has none, from the folders running that day (like
// the Slides). A target goes under the standards it's linked to.
export function criteriaSlipsForDay(classDays, { students = [], standards = [], targets = [] }) {
  const standardById = new Map(standards.map((s) => [s.id, s]));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  const byKey = new Map();
  for (const c of classDays) {
    const running = c.units.filter((u) => !u.paused).map((u) => u.unit);
    const idsOf = (key) => {
      const fromWork = [...new Set(c.work.flatMap((w) => w.item[key] ?? []))];
      return fromWork.length ? fromWork : [...new Set(running.flatMap((u) => u[key] ?? []))];
    };
    const ts = idsOf("targetIds").map((id) => targetById.get(id)).filter((t) => t?.text?.trim());
    const stdIds = [...new Set([...idsOf("standardIds"), ...ts.flatMap((t) => t.standardIds ?? [])])].filter((id) => standardById.has(id));
    if (!ts.length && !stdIds.length) continue;
    const groups = stdIds.map((id) => ({
      standard: standardById.get(id),
      targets: ts.filter((t) => (t.standardIds ?? []).includes(id)).map((t) => t.text.trim()),
    }));
    const loose = ts.filter((t) => !(t.standardIds ?? []).some((id) => stdIds.includes(id))).map((t) => t.text.trim());
    if (loose.length) groups.push({ standard: null, targets: loose });
    const title = running.length ? running.map((u) => u.title?.trim()).filter(Boolean).join(" · ") : c.work.map((w) => itemName(w.item)).join(" · ");
    const key = JSON.stringify([title, stdIds, ts.map((t) => t.id)]);
    const slip = byKey.get(key) ?? { kind: "criteria", title, groups, students: 0 };
    slip.students += students.filter((s) => s.classId === c.classId).length;
    byKey.set(key, slip);
  }
  return [...byKey.values()];
}

const blanks = () => {
  const blank = (label, cls) => h("span", { class: `slip-blank ${cls}` }, h("span", { class: "slip-blank-label" }, label), h("span", { class: "slip-blank-line" }));
  return h("div", { class: "slip-blanks" }, blank("Name", "is-name"), blank("Date", "is-date"), blank("Class", "is-class"));
};

// A checklist slip: a box to tick beside each target. A standard with no
// targets gets the box itself, so there's always something to tick.
function criteriaSlip(s) {
  const row = (...text) => h("li", { class: "slip-check" }, h("span", { class: "slip-box", "aria-hidden": "true" }), h("span", {}, ...text));
  const standard = (st) => [h("b", {}, st.code ?? ""), st.code && st.text ? " " : "", st.text ?? ""];
  return h(
    "div",
    { class: "slip" },
    blanks(),
    h("p", { class: "slip-type" }, words().Many),
    s.title ? h("p", { class: "slip-question" }, s.title) : null,
    h("p", { class: "slip-target" }, "Tick each box when you can do it."),
    s.groups.map((g) =>
      h(
        "div",
        { class: "slip-group" },
        g.standard && g.targets.length ? h("p", { class: "slip-standard" }, ...standard(g.standard)) : null,
        h("ul", { class: "slip-checks" }, g.targets.length ? g.targets.map((t) => row(t)) : row(...standard(g.standard))),
      ),
    ),
  );
}

function slip(s) {
  if (s.kind === "criteria") return criteriaSlip(s);
  return h(
    "div",
    { class: "slip" },
    blanks(),
    h("p", { class: "slip-type" }, typeLabel(s.item.type)),
    h("p", { class: "slip-question" }, s.question),
    s.targets.length ? h("p", { class: "slip-target" }, `${s.targets.length > 1 ? words().Many : words().One}: ${s.targets.join(" · ")}`) : null,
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
