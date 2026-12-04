// Add or edit a sub day: date, whole day or some periods, a note, and for
// each class the teacher would miss: push its work later, or keep the plan.
//
//   const result = await openSubDayDialog({ existing, schedule, classes });
//   // result: the absence to save, { action: "delete" },
//   // { action: "switch", absence } (edit the one already on that date), or null.
//
// There can be only one sub day per date: picking a date that already has
// one offers to edit that one instead.

import { h, fill } from "../../ui/dom.js";
import { todayIso, formatTime, formatWithWeekday } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { missedClasses } from "../../data/absences.js";

let count = 0;

export function openSubDayDialog({ existing = null, schedule, classes, date = null }) {
  return new Promise((resolve) => {
    const n = ++count;
    let finished = false;
    const effects = { ...(existing?.effects ?? {}) };

    const dateInput = h("input", { type: "date", id: `sub-date-${n}`, value: existing?.date ?? date ?? todayIso(), required: true });
    const whole = h("input", { type: "radio", name: `sub-scope-${n}`, id: `sub-whole-${n}`, value: "whole", checked: !existing?.periodIds?.length });
    const some = h("input", { type: "radio", name: `sub-scope-${n}`, id: `sub-some-${n}`, value: "some", checked: Boolean(existing?.periodIds?.length) });
    const periodBoxes = schedule.periods.map((p) =>
      h("input", { type: "checkbox", id: `sub-p-${n}-${p.id}`, value: p.id, checked: existing?.periodIds?.includes(p.id) ?? false }),
    );
    const periodsRow = h(
      "div",
      { class: "sub-periods" },
      schedule.periods.map((p, i) =>
        h("label", { for: `sub-p-${n}-${p.id}`, class: "check-label" }, periodBoxes[i], ` ${p.name} (${formatTime(p.start)}–${formatTime(p.end)})`),
      ),
    );
    const note = h("textarea", { id: `sub-note-${n}`, rows: 3, placeholder: "e.g. where the sub plans are" }, existing?.note ?? "");
    const affected = h("div", { class: "sub-affected" });
    const clash = h("p", { class: "form-message form-error", role: "alert" });
    // Another sub day already on the chosen date (not this one).
    const otherOn = (date) => (schedule.absences ?? []).find((a) => a.date === date && a.id !== existing?.id) ?? null;
    const error = h("p", { class: "form-message form-error", role: "alert" });

    const chosenPeriods = () => (some.checked ? periodBoxes.filter((b) => b.checked).map((b) => b.value) : []);
    const className = (id) => {
      const c = classes.find((x) => x.id === id);
      return c ? classLabel(c) : "A deleted class";
    };

    function renderClash() {
      const other = dateInput.value ? otherOn(dateInput.value) : null;
      ok.disabled = Boolean(other);
      fill(
        clash,
        other
          ? [
              `There’s already a sub day on ${formatWithWeekday(other.date)}. There can be only one per day: change that one instead. `,
              h(
                "button",
                {
                  type: "button",
                  class: "small-button",
                  onclick: () => {
                    finished = true;
                    resolve({ action: "switch", absence: other });
                    dialog.close();
                  },
                },
                "Edit that one",
              ),
            ]
          : null,
      );
    }

    function renderAffected() {
      renderClash();
      periodsRow.hidden = !some.checked || !schedule.periods.length;
      const missed = dateInput.value ? missedClasses(dateInput.value, chosenPeriods(), schedule) : [];
      // Only the classes missed now keep a choice; default: push work later.
      for (const id of Object.keys(effects)) if (!missed.some((m) => m.classId === id)) delete effects[id];
      for (const m of missed) effects[m.classId] ??= "push";
      fill(
        affected,
        h("h3", { class: "label" }, "Classes you’d miss"),
        missed.length
          ? h(
              "table",
              { class: "data-table" },
              h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Period"), h("th", { scope: "col" }, "Class"), h("th", { scope: "col" }, "Their classwork"))),
              h(
                "tbody",
                {},
                missed.map(({ classId, period }) => {
                  const select = h(
                    "select",
                    { "aria-label": `Classwork for ${className(classId)}` },
                    h("option", { value: "push", selected: effects[classId] === "push" }, "Push later (this day doesn’t count)"),
                    h("option", { value: "keep", selected: effects[classId] === "keep" }, "Keep the plan (the sub teaches it)"),
                  );
                  select.addEventListener("change", () => (effects[classId] = select.value));
                  return h("tr", {}, h("td", {}, period.name), h("th", { scope: "row" }, className(classId)), h("td", {}, select));
                }),
              ),
            )
          : h("p", { class: "muted small" }, dateInput.value ? "No classes meet then, so nothing moves." : "Choose a date."),
      );
    }
    for (const el of [dateInput, whole, some, ...periodBoxes]) el.addEventListener("change", renderAffected);
    dateInput.addEventListener("input", renderAffected);

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, existing ? "Save" : "Add sub day");
    const del = existing ? h("button", { type: "button", class: "button-left" }, "Delete sub day…") : null;
    const dialog = h(
      "dialog",
      { class: "sub-dialog", "aria-labelledby": `sub-title-${n}` },
      h("h2", { id: `sub-title-${n}` }, existing ? "Edit sub day" : "Add a sub day"),
      h("p", { class: "muted small" }, "A day (or part of one) when you’re out and a sub covers. For each class you’d miss, choose whether its classwork waits for you or goes ahead."),
      h("div", { class: "form-row" }, h("label", { for: `sub-date-${n}` }, "Date"), dateInput),
      clash,
      h(
        "fieldset",
        { class: "plain-fieldset" },
        h("legend", {}, "How much of the day"),
        h("label", { for: `sub-whole-${n}`, class: "check-label" }, whole, " Whole day"),
        h("label", { for: `sub-some-${n}`, class: "check-label" }, some, " Only some periods"),
        periodsRow,
      ),
      affected,
      h("div", { class: "form-row" }, h("label", { for: `sub-note-${n}` }, "Note", h("span", { class: "muted small" }, " (optional)")), note),
      error,
      h("div", { class: "dialog-actions" }, del, cancel, ok),
    );

    ok.addEventListener("click", () => {
      if (otherOn(dateInput.value)) return renderClash();
      if (!dateInput.value) {
        error.textContent = "Choose a date.";
        return;
      }
      if (some.checked && !chosenPeriods().length) {
        error.textContent = "Choose at least one period, or pick Whole day.";
        return;
      }
      finished = true;
      resolve({ ...existing, date: dateInput.value, periodIds: chosenPeriods(), note: note.value.trim(), effects: { ...effects } });
      dialog.close();
    });
    del?.addEventListener("click", () => {
      finished = true;
      resolve({ action: "delete" });
      dialog.close();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!finished) resolve(null);
    });

    renderAffected();
    document.body.append(dialog);
    dialog.showModal();
    dateInput.focus();
  });
}
