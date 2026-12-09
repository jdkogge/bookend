// A folder's learning goals printed as one landscape page to put up in
// the room: the folder's title, then its standards (code in bold, then
// the text), its objectives, and its learning targets (or success
// criteria, following Setup → Standards). The text gets smaller as there
// is more of it, so it always fits on one page. Always light, like all
// printing.

import { h } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";

// What goes on the page: { title, standards [{code, text}], objectives [text], targets [text] }.
export function goalsFor(unit, { standards = [], targets = [] }) {
  const standardById = new Map(standards.map((s) => [s.id, s]));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  return {
    title: unit.title?.trim() ?? "",
    standards: (unit.standardIds ?? []).map((id) => standardById.get(id)).filter(Boolean),
    objectives: (unit.objectives ?? []).map((o) => o.text?.trim()).filter(Boolean),
    targets: (unit.targetIds ?? []).map((id) => targetById.get(id)?.text?.trim()).filter(Boolean),
  };
}

export const hasGoals = (g) => Boolean(g.standards.length || g.objectives.length || g.targets.length);

// Bigger type for less text: about the size read from across a room when
// there's little, smaller when a folder has many standards.
function sizeFor(g) {
  const chars = [...g.standards.map((s) => `${s.code ?? ""} ${s.text ?? ""}`), ...g.objectives, ...g.targets].join(" ").length;
  const lines = g.standards.length + g.objectives.length + g.targets.length;
  const load = chars + lines * 40; // each line break takes room too
  if (load <= 400) return "is-huge";
  if (load <= 750) return "is-big";
  if (load <= 1200) return "is-medium";
  if (load <= 1800) return "is-small";
  return "is-tiny";
}

function section(label, items) {
  if (!items.length) return null;
  return h("section", { class: "goals-section" }, h("h2", { class: "goals-label" }, label), h("ul", { class: "goals-list" }, items.map((item) => h("li", {}, item))));
}

export function printGoals(g) {
  const standard = (s) => [h("b", {}, s.code ?? ""), s.code && s.text ? " " : "", s.text ?? ""];
  const many = (n, one, more) => (n === 1 ? one : more);
  const sheet = h(
    "div",
    { class: "print-area goals-print" },
    h(
      "div",
      { class: `goals-page ${sizeFor(g)}` },
      g.title ? h("h1", { class: "goals-title" }, g.title) : null,
      section(many(g.standards.length, "Standard", "Standards"), g.standards.map((s) => h("span", {}, ...standard(s)))),
      section(many(g.objectives.length, "Objective", "Objectives"), g.objectives),
      section(many(g.targets.length, words().One, words().Many), g.targets),
    ),
  );
  const pageSize = h("style", {}, "@page { size: letter landscape; margin: 0.4in; }");
  document.head.append(pageSize);
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    pageSize.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000); // in case afterprint doesn't fire
}
