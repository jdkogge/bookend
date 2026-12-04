// A small two-month calendar of one class's school days, for choosing
// dates: the days it meets are buttons (click one to choose it), days
// that already have work show a • (hover or focus for what), and the
// days the work being scheduled would cover are outlined in the accent.
//
//   classCalendar({ classId, schedule, busy, span, month, onPick, onMonth })
//     busy:  Map(date -> [labels])   from data/availability.js
//     span:  dates the work would cover (e.g. a unit's class days)
//     month: "2026-12" (the first of the two months shown)

import { h } from "../../ui/dom.js";
import { addDays, formatRange, formatWithWeekday, weekday } from "../../data/dates.js";
import { isSchoolDay } from "../../data/schedule.js";
import { teachesOn } from "../../data/scheduling.js";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export const monthOf = (iso) => iso.slice(0, 7);

export function addMonths(month, n) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthName(month) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function monthGrid({ classId, schedule, busy, span, month, onPick }) {
  const first = `${month}-01`;
  const days = [];
  for (let d = first; monthOf(d) === month; d = addDays(d, 1)) {
    const wd = weekday(d); // 0 = Sunday
    if (wd !== 0 && wd !== 6) days.push(d);
  }
  // Blank cells before the first weekday (Monday = column 1).
  const lead = (weekday(days[0]) + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h("span", { class: "cc-day cc-blank", "aria-hidden": "true" }));
  for (const d of days) {
    const n = Number(d.slice(8));
    const work = busy.get(d) ?? [];
    const inSpan = span.has(d);
    if (!isSchoolDay(d, schedule.closed)) {
      const why = schedule.closed.get(d) ?? "No school";
      cells.push(h("span", { class: "cc-day cc-closed", title: why }, String(n), h("span", { class: "visually-hidden" }, `, ${why}`)));
    } else if (!teachesOn(classId, d, schedule)) {
      cells.push(h("span", { class: "cc-day cc-off", title: "Doesn’t meet" }, String(n)));
    } else {
      const what = work.length ? work.join(", ") : "Nothing planned";
      cells.push(
        h(
          "button",
          {
            type: "button",
            class: "cc-day cc-meets" + (inSpan ? " cc-span" : "") + (work.length ? " cc-busy" : ""),
            "data-date": d,
            title: `${formatWithWeekday(d)}: ${what}`,
            "aria-label": `${formatWithWeekday(d)}, ${what}${inSpan ? ", chosen" : ""}`,
            onclick: () => onPick(d),
          },
          String(n),
          work.length ? h("span", { class: "cc-dot", "aria-hidden": "true" }, "•") : null,
        ),
      );
    }
  }
  return h(
    "div",
    { class: "cc-month" },
    h("h4", { class: "label" }, monthName(month)),
    h("div", { class: "cc-grid" }, WEEKDAYS.map((w) => h("span", { class: "cc-head", "aria-hidden": "true" }, w)), cells),
  );
}

export function classCalendar({ classId, schedule, busy, span = [], month, onPick, onMonth }) {
  const spanSet = new Set(span);
  const opts = { classId, schedule, busy, span: spanSet, onPick };
  return h(
    "div",
    { class: "class-calendar" },
    h(
      "div",
      { class: "cc-nav" },
      h("button", { type: "button", class: "small-button", "aria-label": "Earlier months", onclick: () => onMonth(addMonths(month, -1)) }, "‹"),
      h("button", { type: "button", class: "small-button", "aria-label": "Later months", onclick: () => onMonth(addMonths(month, 1)) }, "›"),
      h(
        "span",
        { class: "muted small cc-legend" },
        h("span", { class: "cc-key cc-meets", "aria-hidden": "true" }, "12"),
        " meets  ",
        h("span", { class: "cc-key cc-meets cc-span", "aria-hidden": "true" }, "12"),
        " this work  ",
        h("span", { class: "cc-key cc-off", "aria-hidden": "true" }, "12"),
        " no class  • has work",
      ),
    ),
    h("div", { class: "cc-months" }, monthGrid({ ...opts, month }), monthGrid({ ...opts, month: addMonths(month, 1) })),
  );
}

// "Nov 30 – Dec 18 · 15 days, 7 free"
export function runText(run, busy) {
  const free = run.days.filter((d) => !busy.has(d)).length;
  const n = run.days.length;
  return `${formatRange(run.start, run.end)} · ${n} ${n === 1 ? "day" : "days"}${free < n ? `, ${free} free` : ""}`;
}
