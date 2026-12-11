// Calendar → Print week… and Print month…: a classes × days grid on
// landscape letter paper. Each week is one table: the classes that meet
// that week down the side (in bell order), Monday to Friday across, and in
// each cell the folder and day, the classwork (type first), SUB and the
// day's note. A month prints week by week, as many weeks per page as fit.

import { h } from "../../ui/dom.js";
import { formatTime, formatWithWeekday } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { itemName, unitName, typeLabel } from "../../data/classwork.js";

// One class on one day (from data/itinerary.js classDay).
function cell(c) {
  return [
    c.sub ? h("p", { class: "cal-sub" }, c.sub.effect === "push" ? "SUB · work waits" : "SUB · sub teaches") : null,
    c.units.map((u) => h("p", { class: "gp-folder" }, `${unitName(u.unit)} · ${u.paused ? "paused" : `day ${u.day} of ${u.total}`}`)),
    c.work.length
      ? h(
          "ul",
          { class: "plain-list" },
          c.work.map((w) => h("li", {}, h("strong", {}, typeLabel(w.item.type)), w.part ? ` (${w.part})` : "", `: ${itemName(w.item)}`)),
        )
      : h("p", { class: "gp-muted" }, "—"),
    c.note ? h("p", { class: "gp-note" }, c.note) : null,
  ];
}

// week = { title, days: [{ date, closed, list (class days in bell order), outside }] }
// outside: a day that isn't in the month being printed (shown gray).
function weekTable(week) {
  // Every class that meets this week, ordered by its earliest start time.
  const rows = new Map();
  for (const d of week.days)
    for (const c of d.list) {
      const start = c.period?.start ?? "99";
      const row = rows.get(c.classId);
      const time = c.period ? `${formatTime(c.period.start)}–${formatTime(c.period.end)}` : "";
      if (!row) rows.set(c.classId, { classId: c.classId, klass: c.klass, start, periods: new Set(c.period ? [c.period.name] : []), times: new Set([time]) });
      else {
        if (start < row.start) row.start = start;
        if (c.period) row.periods.add(c.period.name);
        row.times.add(time);
      }
    }
  const ordered = [...rows.values()].sort((a, b) => a.start.localeCompare(b.start) || (a.klass ? classLabel(a.klass) : "").localeCompare(b.klass ? classLabel(b.klass) : ""));
  return h(
    "section",
    { class: "gp-week" },
    h("h2", { class: "gp-title" }, week.title),
    h(
      "table",
      { class: "gp-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col", class: "gp-corner" }, "Class"),
          week.days.map((d) => h("th", { scope: "col", class: d.outside ? "gp-outside" : null }, formatWithWeekday(d.date), d.closed ? h("span", { class: "gp-muted" }, ` · ${d.closed}`) : null)),
        ),
      ),
      h(
        "tbody",
        {},
        ordered.length
          ? ordered.map((row) =>
              h(
                "tr",
                {},
                h(
                  "th",
                  { scope: "row" },
                  row.klass ? classLabel(row.klass) : "A deleted class",
                  row.periods.size ? h("span", { class: "gp-muted" }, ` · ${[...row.periods].join(", ")}`) : null,
                  // The same time all week: once here instead of in every cell.
                  row.times.size === 1 && [...row.times][0] ? h("p", { class: "gp-time num" }, [...row.times][0]) : null,
                ),
                week.days.map((d) => {
                  const c = d.list.find((x) => x.classId === row.classId);
                  return h(
                    "td",
                    { class: [d.closed ? "gp-closed" : "", d.outside ? "gp-outside" : ""].join(" ").trim() || null },
                    c ? [c.period && row.times.size > 1 ? h("p", { class: "gp-time num" }, `${formatTime(c.period.start)}–${formatTime(c.period.end)}`) : null, cell(c)] : null,
                  );
                }),
              ),
            )
          : h("tr", {}, h("td", { colspan: String(week.days.length + 1), class: "gp-muted" }, "No classes meet this week.")),
      ),
    ),
  );
}

// Print the weeks (see weekTable) on landscape letter paper. heading: the
// month's name, printed once above its weeks (none for a single week).
export function printGrid(weeks, { heading = null } = {}) {
  const sheet = h("div", { class: "print-area grid-print" }, heading ? h("h1", { class: "gp-heading" }, heading) : null, weeks.map(weekTable));
  // Landscape only for this print (the app's other printouts are portrait).
  const pageSize = h("style", {}, "@page { size: letter landscape; margin: 0.4in; }");
  document.head.append(pageSize);
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    pageSize.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
}
