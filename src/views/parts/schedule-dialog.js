// "Schedule for classes": choose classes (tiles) and a start date for each.
//
//   const entries = await openScheduleDialog({
//     title, classes, already: Set(classIds),
//     defaultDate: (classId) => iso,
//     preview: (classId, date) => "Nov 30 – Dec 9 · 8 class days" (optional),
//     span: (classId, date) => [iso, ...] (optional: the days the work covers),
//     exclude: { unitId } or { itemId } (what's being scheduled, so it isn't
//              shown as already planned),
//   });
//   // entries is [{ classId, date }], or null if cancelled.
//
// Click a class to choose it (click again to un-choose); Shift-click
// chooses a range. Each chosen class gets its own start date.
//
// Under the dates, a small calendar shows when the active class (the one
// last chosen, or whose date box or name was clicked) meets, what's
// already planned those days, and the days this work would cover.
// Clicking a meeting day sets that class's date.

import { h, fill } from "../../ui/dom.js";
import { createSelection } from "../../ui/selection.js";
import { classLabel } from "../../data/classes.js";
import { gradeGroups } from "../../data/grades.js";
import { todayIso } from "../../data/dates.js";
import { loadAvailability, busyDays, meetingRuns } from "../../data/availability.js";
import { classCalendar, monthOf, addMonths, runText } from "./class-calendar.js";

let count = 0;

export function openScheduleDialog({ title, intro, classes, already = new Set(), defaultDate, preview = null, span = null, exclude = {}, dateLabel = "Starts" }) {
  return new Promise((resolve) => {
    const n = ++count;
    const choosable = classes.filter((c) => !already.has(c.id));
    const dates = new Map(); // classId -> chosen date
    let finished = false;
    let active = null; // the class whose calendar is shown
    let ctx = null; // schedule and what's planned (loaded below)
    const months = new Map(); // classId -> first month shown
    const busyCache = new Map();
    const busyFor = (id) => {
      if (!busyCache.has(id)) busyCache.set(id, busyDays(id, ctx, exclude));
      return busyCache.get(id);
    };

    const tilesBox = h("div", { class: "class-tiles" });
    const datesBox = h("div", {});
    const calendarBox = h("div", { class: "schedule-calendar", "aria-live": "off" });
    const error = h("p", { class: "form-message form-error", role: "alert" });

    // In this dialog a plain click adds or removes (like ⌘-click elsewhere).
    const sel = createSelection({
      order: () => choosable.map((c) => c.id),
      onChange: () => {
        const chosen = choosable.filter((c) => sel.has(c.id)).map((c) => c.id);
        if (!chosen.includes(active)) active = chosen[chosen.length - 1] ?? null;
        render();
      },
    });
    const toggle0 = (id) => (event) => sel.click(id, { shiftKey: event.shiftKey, metaKey: true, ctrlKey: true });
    const toggle = (id) => (event) => {
      const was = sel.has(id);
      toggle0(id)(event);
      if (!was && sel.has(id)) {
        active = id; // show the class just chosen
        renderCalendar();
        renderDates();
      }
    };

    function render() {
      renderTiles();
      renderDates();
      renderCalendar();
    }

    function renderTiles() {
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
    }

    function renderDates() {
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
                      // Turn the calendar to the date, unless it's already showing.
                      const shown = months.get(c.id);
                      if (input.value && (!shown || ![shown, addMonths(shown, 1)].includes(monthOf(input.value)))) months.set(c.id, monthOf(input.value));
                      active = c.id;
                      renderCalendar();
                      markActive();
                    });
                    input.addEventListener("focus", () => {
                      if (active === c.id) return;
                      active = c.id;
                      renderCalendar();
                      markActive();
                    });
                    const name = h(
                      "button",
                      { type: "button", class: "link-button", "aria-pressed": String(active === c.id), "aria-label": `When ${classLabel(c)} meets`, title: "Show when this class meets", onclick: () => {
                        active = c.id;
                        renderCalendar();
                        markActive();
                      } },
                      classLabel(c),
                    );
                    return h("tr", { "data-class": c.id, class: active === c.id ? "is-active" : "" }, h("th", { scope: "row" }, name), h("td", {}, input), preview ? out : null);
                  }),
                ),
              ),
            )
          : h("p", { class: "muted" }, choosable.length ? "Choose one or more classes." : "Every class already has this scheduled."),
      );
    }

    // Mark the active class's row (without rebuilding, so typing isn't lost).
    function markActive() {
      for (const row of datesBox.querySelectorAll("tr[data-class]")) {
        const on = row.dataset.class === active;
        row.classList.toggle("is-active", on);
        row.querySelector("th button")?.setAttribute("aria-pressed", String(on));
      }
    }

    function renderCalendar() {
      const c = choosable.find((k) => k.id === active && sel.has(k.id));
      if (!c || !ctx) {
        fill(calendarBox);
        return;
      }
      const date = dates.get(c.id) ?? defaultDate(c.id);
      if (!months.has(c.id)) months.set(c.id, monthOf(date || todayIso()));
      const busy = busyFor(c.id);
      const runs = meetingRuns(c.id, ctx.schedule, todayIso()).slice(0, 4);
      const covered = date ? (span ? span(c.id, date) : [date]) : [];
      fill(
        calendarBox,
        h("h3", { class: "label" }, `When ${classLabel(c)} meets`),
        runs.length
          ? h("ul", { class: "plain-list small cc-runs" }, runs.map((r) => h("li", {}, runText(r, busy))))
          : h("p", { class: "muted small" }, "No more meetings this school year."),
        classCalendar({
          classId: c.id,
          schedule: ctx.schedule,
          busy,
          span: covered,
          month: months.get(c.id),
          onPick: (d) => {
            dates.set(c.id, d);
            const input = datesBox.querySelector(`tr[data-class="${c.id}"] input`);
            if (input) {
              input.value = d;
              input.dispatchEvent(new Event("input")); // updates the preview and this calendar
            }
            calendarBox.querySelector(`[data-date="${d}"]`)?.focus();
          },
          onMonth: (m) => {
            months.set(c.id, m);
            renderCalendar();
          },
        }),
      );
    }

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, "Schedule");
    const dialog = h(
      "dialog",
      { class: "schedule-dialog", "aria-labelledby": `sched-title-${n}` },
      h("h2", { id: `sched-title-${n}` }, title),
      h("p", { class: "muted small" }, intro ?? "Click classes to choose them (Shift-click for a range), then check each start date."),
      h("div", { class: "schedule-columns" }, tilesBox, h("div", { class: "schedule-right" }, datesBox, calendarBox)),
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
    loadAvailability().then((loaded) => {
      ctx = loaded;
      renderCalendar();
    });
    document.body.append(dialog);
    dialog.showModal();
    tilesBox.querySelector("button")?.focus();
  });
}
