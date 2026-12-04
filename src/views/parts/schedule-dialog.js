// "Schedule for classes": choose classes (tiles) and a start date for each.
//
//   const entries = await openScheduleDialog({
//     title, classes, already: Set(classIds),
//     defaultDate: (classId) => iso,
//     preview: (classId, date) => "Nov 30 – Dec 9 · 8 class days" (optional),
//   });
//   // entries is [{ classId, date }], or null if cancelled.
//
// Click a class to choose it (click again to un-choose); Shift-click
// chooses a range. Each chosen class gets its own start date.

import { h, fill } from "../../ui/dom.js";
import { createSelection } from "../../ui/selection.js";
import { classLabel } from "../../data/classes.js";
import { gradeGroups } from "../../data/grades.js";

let count = 0;

export function openScheduleDialog({ title, intro, classes, already = new Set(), defaultDate, preview = null, dateLabel = "Starts" }) {
  return new Promise((resolve) => {
    const n = ++count;
    const choosable = classes.filter((c) => !already.has(c.id));
    const dates = new Map(); // classId -> chosen date
    let finished = false;

    const tilesBox = h("div", { class: "class-tiles" });
    const datesBox = h("div", {});
    const error = h("p", { class: "form-message form-error", role: "alert" });

    // In this dialog a plain click adds or removes (like ⌘-click elsewhere).
    const sel = createSelection({ order: () => choosable.map((c) => c.id), onChange: render });
    const toggle = (id) => (event) => sel.click(id, { shiftKey: event.shiftKey, metaKey: true, ctrlKey: true });

    function render() {
      fill(
        tilesBox,
        gradeGroups(classes).map((g) =>
          h(
            "div",
            { class: "class-tile-group" },
            h("h3", { class: "label" }, g.label),
            h(
              "div",
              { class: "tile-row" },
              g.classes.map((c) =>
                already.has(c.id)
                  ? h("span", { class: "class-tile done", "aria-disabled": "true" }, classLabel(c), h("span", { class: "muted small" }, " · scheduled"))
                  : h(
                      "button",
                      { type: "button", class: "class-tile", "aria-pressed": String(sel.has(c.id)), onclick: toggle(c.id) },
                      sel.has(c.id) ? "✓ " : "",
                      classLabel(c),
                    ),
              ),
            ),
          ),
        ),
      );
      const chosen = choosable.filter((c) => sel.has(c.id));
      fill(
        datesBox,
        chosen.length
          ? h(
              "div",
              { class: "table-wrap" },
              h(
                "table",
                { class: "data-table" },
                h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Class"), h("th", { scope: "col" }, dateLabel), preview ? h("th", { scope: "col" }, "Dates") : null)),
                h(
                  "tbody",
                  {},
                  chosen.map((c) => {
                    if (!dates.has(c.id)) dates.set(c.id, defaultDate(c.id));
                    const out = h("td", { class: "small" }, preview ? preview(c.id, dates.get(c.id)) : "");
                    const input = h("input", { type: "date", id: `sched-${n}-${c.id}`, value: dates.get(c.id), "aria-label": `${dateLabel}: ${classLabel(c)}` });
                    input.addEventListener("input", () => {
                      dates.set(c.id, input.value);
                      if (preview) out.textContent = input.value ? preview(c.id, input.value) : "";
                    });
                    return h("tr", {}, h("th", { scope: "row" }, classLabel(c)), h("td", {}, input), preview ? out : null);
                  }),
                ),
              ),
            )
          : h("p", { class: "muted" }, choosable.length ? "Choose one or more classes." : "Every class already has this scheduled."),
      );
    }

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, "Schedule");
    const dialog = h(
      "dialog",
      { class: "schedule-dialog", "aria-labelledby": `sched-title-${n}` },
      h("h2", { id: `sched-title-${n}` }, title),
      h("p", { class: "muted small" }, intro ?? "Click classes to choose them (Shift-click for a range), then check each start date."),
      tilesBox,
      datesBox,
      error,
      h("div", { class: "dialog-actions" }, cancel, ok),
    );

    ok.addEventListener("click", () => {
      const chosen = choosable.filter((c) => sel.has(c.id));
      if (!chosen.length) {
        error.textContent = "Choose at least one class.";
        return;
      }
      if (chosen.some((c) => !dates.get(c.id))) {
        error.textContent = "Every chosen class needs a date.";
        return;
      }
      finished = true;
      resolve(chosen.map((c) => ({ classId: c.id, date: dates.get(c.id) })));
      dialog.close();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!finished) resolve(null);
    });

    render();
    document.body.append(dialog);
    dialog.showModal();
    tilesBox.querySelector("button")?.focus();
  });
}
