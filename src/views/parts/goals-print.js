// A folder's learning goals printed to put up in the room: landscape
// pages, one each for its standards (code in bold, then the text), its
// objectives, and its learning targets (or success criteria, following
// Setup → Standards). A part with none is left out. Each page names the
// folder in small type. The text on each page is made as large as fits,
// so it fills the page (measured before printing). Always light, like all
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

// The largest type size (in points) that keeps a page's text inside it.
// The page is drawn off screen at its printed size (CSS inches are the
// same on screen and paper), then sized by halving the range each time.
function fitText(page) {
  const box = h("div", { class: "goals-print goals-measure", "aria-hidden": "true" }, page);
  document.body.append(box);
  const fits = (pt) => {
    page.style.fontSize = `${pt}pt`;
    return page.scrollHeight <= page.clientHeight && page.scrollWidth <= page.clientWidth;
  };
  let low = 10; // always used, even if a page has too much to fit
  let high = 120;
  while (high - low > 0.5) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  page.style.fontSize = `${Math.floor(low * 0.97)}pt`; // a little room for printers that measure differently
  box.remove();
  return page;
}

// One page: the folder's name, the part's name, then its lines.
// checks: a ✓ before each line (the learning targets or success criteria).
function page(title, label, items, { checks = false } = {}) {
  if (!items.length) return null;
  return h(
    "section",
    { class: "goals-page" },
    title ? h("p", { class: "goals-folder" }, title) : null,
    h("h2", { class: "goals-label" }, label),
    h("ul", { class: checks ? "goals-list is-checks" : "goals-list" }, items.map((item) => h("li", {}, checks ? h("span", { class: "goals-check", "aria-hidden": "true" }, "✓") : null, item))),
  );
}

export function printGoals(g) {
  const standard = (s) => [h("b", {}, s.code ?? ""), s.code && s.text ? " " : "", s.text ?? ""];
  const many = (n, one, more) => (n === 1 ? one : more);
  const pages = [
    page(g.title, many(g.standards.length, "Standard", "Standards"), g.standards.map((s) => h("span", {}, ...standard(s)))),
    page(g.title, many(g.objectives.length, "Objective", "Objectives"), g.objectives),
    page(g.title, many(g.targets.length, words().One, words().Many), g.targets, { checks: true }),
  ].filter(Boolean);
  const sheet = h("div", { class: "print-area goals-print" }, pages.map(fitText));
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
