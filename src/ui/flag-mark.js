// How a flag looks: its shape (● ▲ ◆ ■ ★ ✚) in its color, and its keys.

import { h } from "./dom.js";
import { flagColor, markShape } from "../data/flags.js";

// The colored shape. Screen readers get the flag's name from the text
// around it (or `withName`), so the shape itself is hidden from them.
export const flagMark = (flag) =>
  h("span", { class: `flag-mark flag-${flagColor(flag).id}`, "aria-hidden": "true", title: flag.name }, markShape(flag));

// Several flags in a row (e.g. in the roster or the film strip), with
// their names for screen readers.
export function flagMarks(list) {
  if (!list.length) return null;
  return h(
    "span",
    { class: "flag-marks" },
    list.map(flagMark),
    h("span", { class: "visually-hidden" }, `, flagged: ${list.map((f) => f.name).join(", ")}`),
  );
}

// "F 2": the keys that toggle the flag at this position (0-based).
export const flagKeys = (index) => h("span", { class: "keys" }, h("kbd", {}, "F"), " ", h("kbd", {}, String(index + 1)));
