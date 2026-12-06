// The grade field for units and classwork: a first grade, then an
// optional last grade for work that fits several grades (6th to 8th).
// record.grade and record.gradeTo are set; onChange() runs after each change.

import { h, fill } from "../../ui/dom.js";
import { GRADES, laterGrades } from "../../data/grades.js";

// id goes on the first box (for its label); the second gets id + "-to".
export function gradeRangeControl(id, record, onChange) {
  const from = h(
    "select",
    { id },
    h("option", { value: "" }, "Choose a grade level"),
    GRADES.map((g) => h("option", { value: g.id, selected: g.id === record.grade }, g.label)),
  );
  const to = h("select", { id: `${id}-to`, "aria-label": "To grade (optional, for work that fits several grades)" });

  function fillTo() {
    const later = laterGrades(record.grade);
    if (!later.some((g) => g.id === record.gradeTo)) record.gradeTo = "";
    fill(to,
      h("option", { value: "" }, later.length ? "only this grade" : "—"),
      later.map((g) => h("option", { value: g.id, selected: g.id === record.gradeTo }, g.label)),
    );
    to.disabled = !later.length;
  }
  fillTo();

  from.addEventListener("change", () => {
    record.grade = from.value;
    fillTo();
    onChange();
  });
  to.addEventListener("change", () => {
    record.gradeTo = to.value;
    onChange();
  });
  return h("span", { class: "grade-range" }, from, h("span", { class: "muted" }, " to "), to);
}
