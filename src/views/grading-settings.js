// Setup section: grading options. Optional rules for how scores add up in
// Data and in exported grades: what missing work counts as, and a minimum
// score. Curves are set per classwork in Data's Assignment view. The math
// is in data/grading.js. Changes save at once.

import { h, keyed, whileConnected } from "../ui/dom.js";
import { loadGrading, saveGrading, gradingChosen, DEFAULT_GRADING } from "../data/grading.js";

export function gradingSection() {
  const radio = (value, label, extra = null) =>
    h("label", { class: "check-label" }, h("input", { type: "radio", name: "grading-missing", value }), ` ${label}`, extra);
  const missingPercent = h("input", { type: "number", id: "grading-missing-percent", class: "num-input", min: "0", max: "100", step: "1", "aria-label": "Missing work counts as this percent" });
  const minimumOn = h("input", { type: "checkbox", id: "grading-minimum-on" });
  const minimum = h("input", { type: "number", id: "grading-minimum", class: "num-input", min: "0", max: "100", step: "1", "aria-label": "Minimum score, percent" });
  const keep = h("p", { class: "small" }, "Not set yet: the usual rules apply. ", h("button", { type: "button", class: "small-button", onclick: () => save() }, "Keep the usual rules"));

  const missingSet = h(
    "fieldset",
    { class: "plain-fieldset" },
    h("legend", { class: "small" }, "Missing work counts as"),
    radio("zero", "0% (usual)"),
    radio("percent", "A set percent:", [missingPercent, h("span", { "aria-hidden": "true" }, " %")]),
    radio("skip", "Not counted, like absent work"),
  );

  const section = h(
    "section",
    { class: "panel", id: "grading", "aria-labelledby": "grading-heading" },
    h("h2", { class: "label", id: "grading-heading" }, "Grading"),
    h("p", { class: "small" }, "Optional rules for how scores add up on the Data tab and in exported grades. Grading itself always shows the scores you gave."),
    missingSet,
    h(
      "fieldset",
      { class: "plain-fieldset" },
      h("legend", { class: "small" }, "Minimum score"),
      h("label", { class: "check-label" }, minimumOn, " No score counts below ", minimum, h("span", { "aria-hidden": "true" }, " %")),
      h("p", { class: "muted small" }, "Some schools use 50% so one low score can’t sink a grade. Missing work follows the rule above."),
    ),
    h("p", { class: "muted small" }, keyed("To curve one piece of classwork, open it on the Data tab (Assignment view) and press {key:data-curve}.")),
    keep,
  );

  // Read the form and save it. Saves go one after another, and a reload
  // of the form that started before an edit is dropped, so quick edits
  // (a percent, then the minimum box) never get put back to old values.
  let edits = 0;
  let saving = Promise.resolve();
  function save() {
    edits++;
    const checked = missingSet.querySelector("input:checked")?.value ?? "zero";
    const clamp = (input, fallback) => {
      const n = Math.round(Number(input.value));
      return Number.isFinite(n) && input.value !== "" ? Math.min(100, Math.max(0, n)) : fallback;
    };
    const grading = {
      missing: checked,
      missingPercent: clamp(missingPercent, DEFAULT_GRADING.missingPercent),
      minimum: minimumOn.checked ? clamp(minimum, 50) : null,
    };
    saving = saving.then(() => saveGrading(grading)).catch(() => {});
  }
  // Typing counts as an edit too (the first load can finish after it).
  section.addEventListener("input", () => edits++);
  // Typing in the percent box picks "A set percent".
  missingPercent.addEventListener("input", () => {
    missingSet.querySelector('input[value="percent"]').checked = true;
  });
  section.addEventListener("change", (event) => {
    if (event.target === missingPercent) missingSet.querySelector('input[value="percent"]').checked = true;
    if (event.target === minimum && minimum.value !== "") minimumOn.checked = true;
    save();
  });

  async function refresh() {
    const at = edits;
    await saving; // read what was just saved, not what was there before
    const [grading, chosen] = await Promise.all([loadGrading(), gradingChosen()]);
    if (at !== edits) return; // edited meanwhile: the form is newer
    for (const input of missingSet.querySelectorAll('input[type="radio"]')) input.checked = input.value === grading.missing;
    missingPercent.value = String(grading.missingPercent);
    minimumOn.checked = grading.minimum !== null;
    minimum.value = String(grading.minimum ?? 50);
    keep.hidden = chosen;
  }
  whileConnected(section, "settingschange", refresh);
  whileConnected(section, "datachange", refresh);
  refresh();
  return section;
}
