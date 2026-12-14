// Printed slips for do-nows, exit tickets and Feedback: half a letter page each, two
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
//
// Feedback worksheets (Feedback classwork, stored type "critique") have
// the blanks, the title and targets, lines for Partner A and Partner B (a
// group of 3 has two A's, written on the same line), then Glow, Grow and
// Change sections with writing lines: notes on the feedback received, and
// what the student will change because of it.

import { h } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { typeLabel, itemName } from "../../data/classwork.js";

export const SLIP_TYPES = ["do-now", "critique", "exit-ticket"]; // printing order
const LINES = 24; // more than fit; the slip cuts off the rest

// The slips for a day: the do-nows, Feedback and exit tickets of every
// class that meets (in that order), each once, with how many classes and
// students get it.
// classDays: from data/itinerary.js classDay. students: every student.
export function slipsForDay(classDays, { students = [], targets = [] }) {
  const byId = new Map();
  for (const type of SLIP_TYPES)
    for (const c of classDays)
      for (const w of c.work) {
        if (w.item.type !== type) continue;
        const slip = byId.get(w.item.id) ?? slipFor(w.item, targets);
        slip.students += students.filter((s) => s.classId === c.classId).length;
        slip.classes += 1;
        byId.set(w.item.id, slip);
      }
  return [...byId.values()];
}

// One slip's content: { key, item, question, targets [text], classes, students }.
export function slipFor(item, targets = []) {
  const textById = new Map(targets.map((t) => [t.id, t.text?.trim()]));
  return {
    key: item.id,
    item,
    question: item.prompt?.trim() || itemName(item),
    targets: (item.targetIds ?? []).map((id) => textById.get(id)).filter(Boolean),
    classes: 0,
    students: 0,
  };
}

// The checklist slips for a day: one for each class that meets with
// standards or targets that day, the same slip shared by classes that
// would get the same one. Standards and targets come from the day's
// classwork, or if it has none, from the folders running that day (like
// the Slides). A target goes under the standards it's linked to.
// Standards for another grade than the class's are left off (a target
// shared with another grade's folder can be linked to that grade's
// standard); its targets still print, with no standard heading.
export function criteriaSlipsForDay(classDays, { students = [], standards = [], targets = [], classes = [] }) {
  const standardById = new Map(standards.map((s) => [s.id, s]));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  const byKey = new Map();
  for (const c of classDays) {
    const grade = classes.find((k) => k.id === c.classId)?.grade;
    const fits = (id) => !grade || grade === "other" || !standardById.get(id).grades?.length || standardById.get(id).grades.includes(grade);
    const running = c.units.filter((u) => !u.paused).map((u) => u.unit);
    const idsOf = (key) => {
      const fromWork = [...new Set(c.work.flatMap((w) => w.item[key] ?? []))];
      return fromWork.length ? fromWork : [...new Set(running.flatMap((u) => u[key] ?? []))];
    };
    const ts = idsOf("targetIds").map((id) => targetById.get(id)).filter((t) => t?.text?.trim());
    const stdIds = [...new Set([...idsOf("standardIds"), ...ts.flatMap((t) => t.standardIds ?? [])])].filter((id) => standardById.has(id) && fits(id));
    if (!ts.length && !stdIds.length) continue;
    const groups = stdIds.map((id) => ({
      standard: standardById.get(id),
      targets: ts.filter((t) => (t.standardIds ?? []).includes(id)).map((t) => t.text.trim()),
    }));
    const loose = ts.filter((t) => !(t.standardIds ?? []).some((id) => stdIds.includes(id))).map((t) => t.text.trim());
    if (loose.length) groups.push({ standard: null, targets: loose });
    const title = running.length ? running.map((u) => u.title?.trim()).filter(Boolean).join(" · ") : c.work.map((w) => itemName(w.item)).join(" · ");
    const key = JSON.stringify([title, stdIds, ts.map((t) => t.id)]);
    const slip = byKey.get(key) ?? { kind: "criteria", key: `criteria:${byKey.size}`, title, groups, classes: 0, students: 0 };
    slip.students += students.filter((s) => s.classId === c.classId).length;
    slip.classes += 1;
    byKey.set(key, slip);
  }
  return [...byKey.values()];
}

// Everything printable for a day, in printing order: do-nows, Feedback,
// exit tickets, then each class's checklist.
export const allSlipsForDay = (classDays, data) => [...slipsForDay(classDays, data), ...criteriaSlipsForDay(classDays, data)];

// How many sheets give every student a slip: two slips on a sheet,
// rounded up (a half sheet over, never one short). At least one.
export const sheetsFor = (slip) => Math.max(1, Math.ceil(slip.students / 2));

// What a slip is called in a list: "Exit ticket: What is slip?".
export const slipLabel = (slip) =>
  slip.kind === "criteria" ? `${words().One} checklist${slip.title ? `: ${slip.title}` : ""}` : `${typeLabel(slip.item.type)}: ${slip.item.type === "critique" ? itemName(slip.item) : slip.question}`;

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

const writingLines = () => h("div", { class: "slip-lines", "aria-hidden": "true" }, Array.from({ length: LINES }, () => h("div", { class: "slip-line" })));

// A Feedback worksheet: partners, then Glow, Grow and Change to write in.
function feedbackSlip(s) {
  const blank = (label, cls) => h("span", { class: `slip-blank ${cls}` }, h("span", { class: "slip-blank-label" }, label), h("span", { class: "slip-blank-line" }));
  const section = (name, detail) =>
    h("div", { class: "slip-section" }, h("p", { class: "slip-section-head" }, h("b", {}, name), ` · ${detail}`), writingLines());
  return h(
    "div",
    { class: "slip is-feedback" },
    blanks(),
    h("p", { class: "slip-type" }, typeLabel(s.item.type)),
    h("p", { class: "slip-question" }, s.question),
    s.targets.length ? h("p", { class: "slip-target" }, `${s.targets.length > 1 ? words().Many : words().One}: ${s.targets.join(" · ")}`) : null,
    h("div", { class: "slip-blanks slip-partners" }, blank("Partner A", "is-partner-a"), blank("Partner B", "is-partner-b")),
    section("Glow", "what I did well"),
    section("Grow", "what I can do better"),
    section("Change", "what I will change"),
  );
}

function slip(s) {
  if (s.kind === "criteria") return criteriaSlip(s);
  if (s.item.type === "critique") return feedbackSlip(s);
  return h(
    "div",
    { class: "slip" },
    blanks(),
    h("p", { class: "slip-type" }, typeLabel(s.item.type)),
    h("p", { class: "slip-question" }, s.question),
    s.targets.length ? h("p", { class: "slip-target" }, `${s.targets.length > 1 ? words().Many : words().One}: ${s.targets.join(" · ")}`) : null,
    writingLines(),
  );
}

// Print one sheet (two slips) of each. The teacher types how many copies
// into the print window (Print the day shows the count for each).
export function printSlips(slips) {
  const sheet = h("div", { class: "print-area slips-print" });
  for (const s of slips) sheet.append(h("div", { class: "slip-page" }, slip(s), slip(s)));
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
