// "Go to…" on Teach: choose any class and any day it meets, past or
// future, on a small two-month calendar. The class's stretches of
// meetings (one per rotation, for example) are buttons that turn the
// calendar to them. Clicking a day goes there.
//
//   const spot = await openGoToDay({ classes, schedule, classId, date, scriptsFor });
//     scriptsFor(classId, dates) -> Map(date -> [script title]), for the dots
//   // { classId, date }, or null if cancelled

import { h, fill } from "../../ui/dom.js";
import { classLabel } from "../../data/classes.js";
import { addDays, formatRange, todayIso } from "../../data/dates.js";
import { meetingRuns } from "../../data/availability.js";
import { meetsOn } from "../../data/scheduling.js";
import { classCalendar, monthOf, addMonths, monthDays } from "./class-calendar.js";

export function openGoToDay({ classes, schedule, classId, date, scriptsFor }) {
  return new Promise((resolve) => {
    let id = classId;
    let month = null; // the first of the two months shown
    let runs = [];
    let result = null;

    const pick = h("select", { id: "go-to-class" }, classes.map((c) => h("option", { value: c.id, selected: c.id === id }, classLabel(c))));
    const runsBox = h("div", { class: "go-to-runs" });
    const calendarBox = h("div", {});

    // Starts the calendar at the class's stretch of meetings nearest the day on screen.
    function showClass() {
      const today = todayIso();
      runs = meetingRuns(id, schedule, schedule.settings.yearStart || addDays(today, -200));
      const daysAway = (r) => (date < r.start ? Date.parse(r.start) - Date.parse(date) : date > r.end ? Date.parse(date) - Date.parse(r.end) : 0);
      const nearest = [...runs].sort((a, b) => daysAway(a) - daysAway(b))[0];
      month = monthOf(!nearest || daysAway(nearest) === 0 ? date : date < nearest.start ? nearest.start : nearest.end);
      fill(
        runsBox,
        runs.length
          ? runs.map((r) => h("button", { type: "button", class: "small-button num", onclick: () => showMonth(monthOf(r.start)) }, formatRange(r.start, r.end)))
          : h("p", { class: "muted small" }, "No meetings found this school year. Class schedules are in Setup."),
      );
      draw();
    }
    function showMonth(m) {
      month = m;
      draw();
    }
    function draw() {
      // Keep the focus on ‹ or › while turning months from the keyboard.
      const focused = document.activeElement?.closest(".cc-nav") ? document.activeElement.getAttribute("aria-label") : null;
      fill(
        calendarBox,
        classCalendar({
          classId: id,
          schedule,
          busy: scriptsFor(id, [...monthDays(month), ...monthDays(addMonths(month, 1))]),
          span: id === classId ? [date] : [],
          month,
          meets: meetsOn, // sub days too: the sub may teach from the script
          words: { span: "on screen", busy: "has a script", none: "No script yet" },
          onPick: (d) => {
            result = { classId: id, date: d };
            dialog.close();
          },
          onMonth: showMonth,
        }),
      );
      if (focused) calendarBox.querySelector(`[aria-label="${focused}"]`)?.focus();
    }
    pick.addEventListener("change", () => {
      id = pick.value;
      showClass();
    });

    const cancel = h("button", { type: "button", onclick: () => dialog.close() }, "Cancel");
    const dialog = h(
      "dialog",
      { class: "go-to-dialog", "aria-labelledby": "go-to-title" },
      h("h2", { id: "go-to-title" }, "Go to a class’s day"),
      h("div", { class: "go-to-top" }, h("label", { for: "go-to-class" }, "Class"), pick, runsBox),
      calendarBox,
      h("div", { class: "dialog-actions" }, cancel),
    );
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    showClass();
    document.body.append(dialog);
    dialog.showModal();
    pick.focus();
  });
}
