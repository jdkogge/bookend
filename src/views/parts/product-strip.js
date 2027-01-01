// The strip at the top of the rubric window: what students are making, to
// look at while writing criteria (Jesse, 2026-12-26; mockups/folder-cover.html).
// Its button unfolds the rest of the folder's Overview and its learning goals.
// Only for reading: the writing happens in the folder's own windows
// (folder-windows.js).
//
//   const strip = productStrip({ unit, standards, targets });
//   // the element, or null when there's no folder or nothing to show

import { h } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { GRASPS } from "../../data/classwork.js";

let count = 0;

export function productStrip({ unit, standards, targets }) {
  if (!unit) return null;
  const goals = goalsToRead(unit, standards, targets);
  if (!goals.length && !GRASPS.some((g) => unit.grasps[g.key]?.trim())) return null;

  const id = `product-strip-${++count}`;
  const written = (key) => unit.grasps[key]?.trim() || h("span", { class: "muted" }, "Not written yet");
  // A scrolling box takes the keyboard, so the arrow keys can scroll it.
  const more = h(
    "div",
    { class: "product-more", id, hidden: true, tabindex: "0", role: "region", "aria-label": "Overview and learning goals" },
    h("dl", {}, GRASPS.filter((g) => g.key !== "product").map((g) => [h("dt", { class: "label" }, g.label), h("dd", {}, written(g.key))])),
    h("div", {}, h("h3", { class: "label" }, "Learning goals"), goals.length ? goals : h("p", { class: "muted" }, "Not written yet")),
  );
  const button = h("button", { type: "button", class: "small-button", "aria-expanded": "false", "aria-controls": id }, "▸ All overview and goals");
  button.addEventListener("click", () => {
    more.hidden = !more.hidden;
    button.textContent = `${more.hidden ? "▸" : "▾"} All overview and goals`;
    button.setAttribute("aria-expanded", String(!more.hidden));
  });

  const product = h("div", { class: "product-text", role: "group", "aria-label": "Final work" }, written("product"));
  // A long product scrolls in its own box; only then does Tab stop on it.
  new ResizeObserver(() => {
    if (product.scrollHeight > product.clientHeight) product.tabIndex = 0;
    else product.removeAttribute("tabindex");
  }).observe(product);

  return h("div", { class: "product-strip" }, h("div", { class: "product-line" }, h("span", { class: "label", "aria-hidden": "true" }, "Final work"), product, button), more);
}

export const objectiveWords = (o) => o.text.trim() || h("span", { class: "muted" }, "Objective not written yet");

// Each standard's code, its objectives, and their targets; then whatever
// isn't under a standard or an objective yet. objectiveText(o): how an
// objective's words are drawn (Plans' left panel makes them clickable).
export function goalsToRead(unit, standards, targets, objectiveText = (o) => h("p", {}, objectiveWords(o))) {
  const known = (ids) => ids.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
  const targetList = (list) =>
    list.length ? h("ul", { class: "plain-list muted" }, list.map((t) => h("li", {}, h("span", { "aria-hidden": "true" }, "✓ "), t.text))) : null;
  const objectiveLines = (objectives) =>
    objectives.map((o) => [objectiveText(o), targetList(known(o.targetIds))]);

  const mine = unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
  const objectives = unit.objectives.filter((o) => o.text.trim() || known(o.targetIds).length); // a blank one is nothing to read
  const homeless = objectives.filter((o) => !mine.some((s) => s.id === o.standardIds[0]));
  const placed = new Set(unit.objectives.flatMap((o) => o.targetIds));
  const loose = known(unit.targetIds.filter((id) => !placed.has(id)));
  return [
    ...mine.map((s) => {
      const theirs = objectives.filter((o) => o.standardIds[0] === s.id);
      return h("div", { class: "product-goal" }, h("p", { class: "cover-code", title: s.text }, s.code), theirs.length ? objectiveLines(theirs) : h("p", { class: "muted" }, "No objectives yet"));
    }),
    homeless.length ? h("div", { class: "product-goal" }, mine.length ? h("p", { class: "muted" }, "Not under a standard") : null, objectiveLines(homeless)) : null,
    loose.length ? h("div", { class: "product-goal" }, h("p", { class: "muted" }, `${words().Many} not under an objective`), targetList(loose)) : null,
  ].filter(Boolean);
}
