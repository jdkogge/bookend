// How a color label looks on classwork: its shape (● ▲ ◆ ■ ★ ✚) in its
// color, with its name for screen readers and on hover.

import { h } from "./dom.js";
import { labelColor, labelsOf } from "../data/labels.js";
import { markShape } from "../data/flags.js";

export const labelMark = (label) =>
  h("span", { class: `flag-mark label-mark flag-${labelColor(label).id}`, "aria-hidden": "true", title: label.name }, markShape(label));

// An item's labels in a row, or null if it has none.
export function labelMarks(item, labels) {
  const list = labelsOf(item, labels);
  if (!list.length) return null;
  return h(
    "span",
    { class: "label-marks", title: list.map((l) => l.name).join(", ") },
    list.map(labelMark),
    h("span", { class: "visually-hidden" }, ` (${list.map((l) => l.name).join(", ")})`),
  );
}

// "L 2": the keys that toggle the label at this position (0-based).
export const labelKeys = (index) => h("span", { class: "keys" }, h("kbd", {}, "L"), " ", h("kbd", {}, String(index + 1)));

// After L: the next key, if it's a number, is handed to onDigit (and goes
// no further). Any other key or a click cancels and works as usual.
export function waitForDigit(onDigit) {
  const done = () => {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("pointerdown", done, true);
  };
  const onKey = (event) => {
    if (["Shift", "Meta", "Control", "Alt", "CapsLock"].includes(event.key)) return;
    done();
    const typing = event.target instanceof Element && event.target.matches("input, textarea, select, [contenteditable]");
    if (/^[1-9]$/.test(event.key) && !typing && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      onDigit(Number(event.key));
    }
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", done, true);
  return done;
}
