// A small form in a dialog box, e.g. "New class".
//
//   const values = await openFormDialog({
//     title: "New class",
//     fields: [{ name: "name", label: "Name", required: true }, ...],
//     submitLabel: "Add class",
//   });
//   // values is { name: ..., ... }, or null if cancelled.
//
// Enter submits, Esc cancels. `extraButton` adds one more button on the
// left (e.g. "Delete class…"); choosing it returns { action: its id }.
//
// Field types: "text" (default), "textarea", "select", "date", "time", "number",
// "checkbox" (value true = ticked; returns "yes" when ticked, nothing when not).
// `validate(values)` can return a message to show instead of closing,
// e.g. "The end date is before the start date."
// focusSubmit: start on the submit button (for a box with no fields that
// offers a choice, e.g. "Make new" or "Add existing").

import { h, keyed, nameBox } from "./dom.js";

let dialogCount = 0;

function fieldRow(field, id) {
  const common = { id, name: field.name, required: field.required || false };
  let control;
  if (field.type === "checkbox") {
    return h(
      "div",
      { class: "form-row" },
      h("label", { class: "check-label", for: id }, h("input", { ...common, type: "checkbox", value: "yes", checked: Boolean(field.value) }), ` ${field.label}`),
    );
  }
  if (field.type === "select") {
    control = h(
      "select",
      common,
      field.options.map((o) => h("option", { value: o.value, selected: o.value === field.value }, o.label)),
    );
  } else if (field.type === "textarea") {
    control = h("textarea", { ...common, rows: field.rows ?? 4, placeholder: field.placeholder }, field.value ?? "");
  } else {
    // Text boxes are nameBox()es, so Safari doesn't offer Contacts on "Name".
    control = ["date", "time", "number"].includes(field.type)
      ? h("input", { ...common, type: field.type, value: field.value ?? "", min: field.min })
      : nameBox({ ...common, value: field.value ?? "" });
  }
  return h(
    "div",
    { class: "form-row" },
    h("label", { for: id }, field.label, field.hint ? h("span", { class: "muted small" }, ` (${field.hint})`) : null),
    control,
  );
}

export function openFormDialog({ title, fields, submitLabel = "Save", extraButton = null, intro = null, validate = null, focusSubmit = false }) {
  return new Promise((resolve) => {
    const n = ++dialogCount;
    const form = h("form", { method: "dialog" });
    let result = null;

    const cancel = h("button", { type: "button" }, "Cancel");
    const submit = h("button", { type: "submit", class: "button-strong" }, submitLabel);
    const extra = extraButton
      ? h("button", { type: "button", class: "button-left" }, extraButton.label)
      : null;

    const error = h("p", { class: "form-message form-error", role: "alert" });
    // Built with h() so that empty parts (like a missing intro) are skipped.
    form.append(
      ...h(
        "div",
        {},
        h("h2", { id: `form-title-${n}` }, title),
        // intro: a sentence, or a list of lines (shown as a short list).
        // Either may name shortcuts as {key:id}; they show as key caps.
        Array.isArray(intro)
          ? h("ul", { class: "muted small form-intro-list" }, intro.map((line) => h("li", {}, keyed(line))))
          : intro
            ? h("p", { class: "muted small" }, keyed(intro))
            : null,
        fields.map((field, i) => fieldRow(field, `form-${n}-${i}`)),
        error,
        h("div", { class: "dialog-actions" }, extra, cancel, submit),
      ).childNodes,
    );
    const dialog = h("dialog", { "aria-labelledby": `form-title-${n}` }, form);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const problem = validate?.(values);
      if (problem) {
        error.textContent = problem;
        return;
      }
      result = values;
      resolve(result); // answer right away; the browser reports "close" a moment later
      dialog.close();
    });
    cancel.addEventListener("click", () => dialog.close());
    extra?.addEventListener("click", () => {
      result = { action: extraButton.id };
      resolve(result);
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });

    document.body.append(dialog);
    dialog.showModal();
    (focusSubmit ? submit : form.querySelector("input, select"))?.focus();
  });
}
