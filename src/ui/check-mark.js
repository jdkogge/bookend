// The small circle for a planned class check: empty (not taken yet), half
// (taken in some classes) or full (taken). Drawn in CSS so all three are
// one size. Only decoration: the words beside it (or the button's name)
// say the same.

import { h } from "./dom.js";

// state: "none", "some" or "all"
export const checkMark = (state) => h("span", { class: `check-dot is-${state}`, "aria-hidden": "true" });
