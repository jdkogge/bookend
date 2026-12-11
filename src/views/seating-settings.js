// Setup section: seating charts. Optional, per class: a class with
// assigned seats can say who sits at which table and seat, so table jobs
// name who does them ("Reds: Table 1 Dee, Table 2 Cy"). Classes whose
// students choose their own seats need nothing here.

import { h, fill, whileConnected } from "../ui/dom.js";
import { getAll } from "../data/db.js";
import { listClasses, classLabel } from "../data/classes.js";
import { tableSeats } from "../data/jobs.js";
import { openSeatingDialog } from "./parts/seating-dialog.js";
import { cantDo } from "../ui/toolbar.js";

export function seatingSection() {
  const list = h("ul", { class: "plain-list seating-list", "aria-label": "Classes" });
  const section = h(
    "section",
    { class: "panel", id: "seating", "aria-labelledby": "seating-heading" },
    h("h2", { class: "label", id: "seating-heading" }, "Seating charts"),
    h("p", { class: "small" }, "Optional. For a class with assigned seats, give each student a table and seat, and table jobs will name who does them. Classes that choose their own seats can skip this; table jobs still work. Seats follow Setup → Table jobs."),
    list,
  );

  async function refresh() {
    const [classes, students, seats] = await Promise.all([listClasses(), getAll("students"), tableSeats()]);
    if (!classes.length) return fill(list, h("li", { class: "muted small" }, "No classes yet. Add them on the Students tab."));
    fill(
      list,
      classes.map((klass) => {
        const roster = students.filter((s) => s.classId === klass.id);
        const placed = roster.filter((s) => Number.isInteger(s.table) && Number.isInteger(s.seat)).length;
        const status = klass.seated ? `Assigned seats · ${placed} of ${roster.length} placed` : "Students choose their seats";
        const open = () =>
          roster.length ? openSeatingDialog(klass, roster, seats) : cantDo(`No students in ${klass.name} yet. Add them on the Students tab first.`);
        return h(
          "li",
          { class: "flag-row" },
          h("span", { class: "seating-class" }, classLabel(klass)),
          h("span", { class: "muted small" }, status),
          h("button", { type: "button", class: "small-button", "aria-label": `Seating chart for ${classLabel(klass)}`, onclick: open }, "Seating chart…"),
        );
      }),
    );
  }

  whileConnected(section, "datachange", () => refresh());
  whileConnected(section, "settingschange", () => refresh());
  refresh();
  return section;
}
