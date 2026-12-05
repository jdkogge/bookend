// The Curve box (Data → Assignment view, Shift+C): curve one piece of
// classwork for one class. Shows the class average and range now and with
// the curve, as the choice changes. The math is in data/grading.js.
//
//   const curve = await openCurveDialog({ title, results, current, grading })
//   -> { kind: "add", amount } | { kind: "top" } | null (no curve),
//      or undefined if cancelled.

import { h } from "../../ui/dom.js";
import { adjustPercent } from "../../data/grading.js";

const pct = (n) => `${Math.round(n)}%`;

// "average 64% · 25–90%" for a list of percents.
function describe(percents) {
  if (!percents.length) return "no one fully scored yet";
  const avg = percents.reduce((a, b) => a + b, 0) / percents.length;
  return `average ${pct(avg)} · range ${pct(Math.min(...percents))}–${pct(Math.max(...percents))}`;
}

export function openCurveDialog({ title, results, current, grading }) {
  return new Promise((resolve) => {
    const scored = results.filter((r) => r.rawPercent !== null);
    const top = Math.max(0, ...scored.map((r) => r.rawPercent));
    let result;

    const radio = (value, label, extra = null) =>
      h("label", { class: "check-label" }, h("input", { type: "radio", name: "curve-kind", value, checked: (current?.kind ?? "none") === value || null }), ` ${label}`, extra);
    const amount = h("input", { type: "number", class: "num-input", min: "1", max: "100", step: "1", value: String(current?.kind === "add" ? current.amount : 5), "aria-label": "Points to add" });
    const now = h("dd", { class: "num" });
    const after = h("dd", { class: "num" });
    const error = h("p", { class: "form-message form-error", role: "alert" });
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "submit", class: "button-strong" }, "Save");

    const form = h(
      "form",
      { method: "dialog" },
      h("h2", { id: "curve-title" }, "Curve"),
      h("p", { class: "small" }, title),
      h(
        "fieldset",
        { class: "plain-fieldset" },
        h("legend", { class: "visually-hidden" }, "Curve"),
        radio("none", "No curve"),
        radio("add", "Add", [" ", amount, " percentage points to each score"]),
        radio("top", top > 0 ? `Scale so the top score (${pct(top)}) becomes 100%` : "Scale so the top score becomes 100%"),
      ),
      h("dl", { class: "summary" }, h("dt", {}, "Now"), now, h("dt", {}, "With this curve"), after),
      h("p", { class: "muted small" }, "Curved scores stop at 100%. The scores you gave stay as they are; Data and exported grades use the curve."),
      error,
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    const dialog = h("dialog", { class: "curve-dialog", "aria-labelledby": "curve-title" }, form);

    function chosen() {
      const kind = form.querySelector('input[name="curve-kind"]:checked')?.value ?? "none";
      if (kind === "add") return { kind, amount: Math.round(Number(amount.value)) };
      return kind === "top" ? { kind } : null;
    }
    function preview() {
      const curve = chosen();
      now.textContent = describe(scored.map((r) => r.percent));
      after.textContent = describe(scored.map((r) => adjustPercent(r.rawPercent, { curve, top, grading }).percent));
      error.textContent = "";
    }

    amount.addEventListener("input", () => {
      form.querySelector('input[value="add"]').checked = true;
      preview();
    });
    form.addEventListener("change", preview);
    form.addEventListener("submit", (event) => {
      const curve = chosen();
      if (curve?.kind === "add" && !(curve.amount >= 1 && curve.amount <= 100)) {
        event.preventDefault();
        error.textContent = "Add between 1 and 100 points.";
        amount.focus();
        return;
      }
      result = curve;
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });

    document.body.append(dialog);
    dialog.showModal();
    preview();
    form.querySelector('input[name="curve-kind"]:checked')?.focus();
  });
}
