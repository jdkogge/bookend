// Printed slips for do-nows, exit tickets and Feedback: half a letter page each, two
// on every sheet (cut along the dashed line). Each slip has blanks for the
// student's name, date and class, the question already typed in, the
// learning targets in small type under it, and writing lines (or blank
// space, or some of the folder's vocabulary words with lines beside each,
// if the teacher chose that) filling the rest. Always light, like
// all printing.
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
import { ENGLISH_ONLY, below, beside } from "./print-language.js";
import { words } from "../../data/target-words.js";
import { typeLabel, itemName } from "../../data/classwork.js";
import { slipWords } from "../../data/vocabulary.js";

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
        const slip = byId.get(w.item.id) ?? slipFor(w.item, targets, c.units.find((u) => u.unit.id === w.item.unitId)?.unit);
        slip.students += students.filter((s) => s.classId === c.classId).length;
        slip.classes += 1;
        byId.set(w.item.id, slip);
      }
  return [...byId.values()];
}

// One slip's content: { key, item, question, targets, vocabulary, classes,
// students }. unit: the classwork's folder, for its vocabulary words.
export function slipFor(item, targets = [], unit = null) {
  const byId = new Map(targets.map((t) => [t.id, t]));
  return {
    key: item.id,
    item,
    question: item.prompt?.trim() || itemName(item),
    targets: (item.targetIds ?? []).map((id) => byId.get(id)).filter((t) => t?.text?.trim()),
    vocabulary: slipWords(item, unit),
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
      targets: ts.filter((t) => (t.standardIds ?? []).includes(id)),
    }));
    const loose = ts.filter((t) => !(t.standardIds ?? []).some((id) => stdIds.includes(id)));
    if (loose.length) groups.push({ standard: null, targets: loose });
    const title = running.length ? running.map((u) => u.title?.trim()).filter(Boolean).join(" · ") : c.work.map((w) => itemName(w.item)).join(" · ");
    // The records the title comes from, for its translation.
    const named = running.length ? running.filter((u) => u.title?.trim()) : c.work.map((w) => w.item);
    const key = JSON.stringify([title, stdIds, ts.map((t) => t.id)]);
    const slip = byKey.get(key) ?? { kind: "criteria", key: `criteria:${byKey.size}`, title, named, groups, classes: 0, students: 0 };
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

// tr: the language printed under the English (see print-language.js).
const blank = (tr, label, cls) => h("span", { class: `slip-blank ${cls}` }, h("span", { class: "slip-blank-label" }, beside(tr, label)), h("span", { class: "slip-blank-line" }));
const blanks = (tr) => h("div", { class: "slip-blanks" }, blank(tr, "Name", "is-name"), blank(tr, "Date", "is-date"), blank(tr, "Class", "is-class"));
const typeLine = (tr, label) => h("p", { class: "slip-type" }, beside(tr, label));

// Several records' translations on one line; null if none has one.
const joined = (tr, records, field) => records.map((r) => tr.of(r, field)).filter(Boolean).join(" · ") || null;

// The question (or the title, when there's no question).
const questionLine = (tr, s) => h("p", { class: "slip-question" }, s.question, below(tr, tr.of(s.item, s.item.prompt?.trim() ? "prompt" : "title")));

function targetLine(tr, s) {
  if (!s.targets.length) return null;
  const label = s.targets.length > 1 ? words().Many : words().One;
  const translated = joined(tr, s.targets, "text");
  return h(
    "p",
    { class: "slip-target" },
    `${label}: ${s.targets.map((t) => t.text.trim()).join(" · ")}`,
    below(tr, translated && [tr.word(label), translated].filter(Boolean).join(": ")),
  );
}

// A checklist slip: a box to tick beside each target. A standard with no
// targets gets the box itself, so there's always something to tick.
function criteriaSlip(s, tr) {
  const row = (...text) => h("li", { class: "slip-check" }, h("span", { class: "slip-box", "aria-hidden": "true" }), h("span", {}, ...text));
  const standard = (st) => [h("b", {}, st.code ?? ""), st.code && st.text ? " " : "", st.text ?? ""];
  return h(
    "div",
    { class: "slip" },
    blanks(tr),
    typeLine(tr, words().Many),
    s.title ? h("p", { class: "slip-question" }, s.title, below(tr, joined(tr, s.named, "title"))) : null,
    h("p", { class: "slip-target" }, "Tick each box when you can do it.", below(tr, tr.word("Tick each box when you can do it."))),
    s.groups.map((g) =>
      h(
        "div",
        { class: "slip-group" },
        g.standard && g.targets.length ? h("p", { class: "slip-standard" }, ...standard(g.standard)) : null,
        h("ul", { class: "slip-checks" }, g.targets.length ? g.targets.map((t) => row(t.text.trim(), below(tr, tr.of(t, "text")))) : row(...standard(g.standard))),
      ),
    ),
  );
}

const writingLines = () => h("div", { class: "slip-lines", "aria-hidden": "true" }, Array.from({ length: LINES }, () => h("div", { class: "slip-line" })));

// Empty paper to sketch, diagram or brainstorm on: the same room, no lines.
const blankSpace = () => h("div", { class: "slip-lines is-blank", "aria-hidden": "true" });

// Vocabulary: a box for each word. The word starts the first line and
// students write right after it, so a long word only uses the room it needs;
// the lines under it run the whole width. How many lines each gets depends
// on how many words share the room.
const LINES_EACH = [9, 5, 3, 2, 2]; // for 1, 2, 3, 4 or 5 words
function wordLines(list, tr) {
  const more = (LINES_EACH[list.length - 1] ?? 2) - 1;
  const word = (w) => {
    const other = tr.of(w, "word");
    return h("p", { class: "slip-word" }, w.word.trim(), other ? [" / ", h("span", { class: "tr-beside", lang: tr.code?.startsWith("x-") ? null : tr.code, dir: "auto" }, other)] : null);
  };
  return h("div", { class: "slip-words" }, list.map((w) => h("div", { class: "slip-word-box" }, word(w), Array.from({ length: more }, () => h("div", { class: "slip-word-line", "aria-hidden": "true" })))));
}

// A Feedback worksheet: partners, then Glow, Grow and Change to write in.
function feedbackSlip(s, tr) {
  const section = (name, detail) =>
    h("div", { class: "slip-section" }, h("p", { class: "slip-section-head" }, h("b", {}, name), " · ", beside(tr, detail)), writingLines());
  return h(
    "div",
    { class: "slip is-feedback" },
    blanks(tr),
    typeLine(tr, typeLabel(s.item.type)),
    questionLine(tr, s),
    targetLine(tr, s),
    h("div", { class: "slip-blanks slip-partners" }, blank(tr, "Partner A", "is-partner-a"), blank(tr, "Partner B", "is-partner-b")),
    section("Glow", "what I did well"),
    section("Grow", "what I can do better"),
    section("Change", "what I will change"),
  );
}

function slip(s, tr) {
  if (s.kind === "criteria") return criteriaSlip(s, tr);
  if (s.item.type === "critique") return feedbackSlip(s, tr);
  const room = s.vocabulary?.length ? wordLines(s.vocabulary, tr) : s.item.space === "blank" ? blankSpace() : writingLines();
  return h("div", { class: "slip" }, blanks(tr), typeLine(tr, typeLabel(s.item.type)), questionLine(tr, s), targetLine(tr, s), room);
}

// Make a sheet's type smaller, only as much as needed, when its text
// wouldn't fit the half page (a long checklist, or two languages), so
// nothing is cut off. Measured off screen at the printed size.
function fitSlips(pages, cls) {
  const box = h("div", { class: `${cls} slips-measure`, "aria-hidden": "true" }, pages);
  document.body.append(box);
  for (const page of pages) {
    const fits = () => [...page.children].every((s) => s.scrollHeight <= s.clientHeight + 1);
    for (let percent = 100; percent >= 50; percent -= 5) {
      page.style.setProperty("--slip-scale", percent / 100);
      if (fits()) break;
    }
  }
  box.remove();
  return pages;
}

// Print one sheet (two slips) of each. The teacher types how many copies
// into the print window (Print the day shows the count for each).
export function printSlips(slips, tr = ENGLISH_ONLY) {
  const cls = `slips-print${tr.code ? " is-bilingual" : ""}`;
  const pages = fitSlips(slips.map((s) => h("div", { class: "slip-page" }, slip(s, tr), slip(s, tr))), cls);
  const sheet = h("div", { class: `print-area ${cls}` }, pages);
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
