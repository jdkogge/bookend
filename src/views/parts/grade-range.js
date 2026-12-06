// The grade field for units and classwork: a first grade, then an
// optional last grade for work that fits several grades (6th to 8th).
// record.grade and record.gradeTo are set; onChange() runs after each change.
// The teacher's grade bands (Setup) are listed first in the first box:
// picking one fills in both boxes with its grades.

import { h, fill } from "../../ui/dom.js";
import { GRADES, laterGrades } from "../../data/grades.js";
import { listBands, bandRangeText } from "../../data/grade-bands.js";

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

  // Bands are added once they're read (only if there are any).
  let bands = [];
  listBands().then((found) => {
    bands = found;
    if (!bands.length) return;
    from.insertBefore(
      h("optgroup", { label: "Grade bands" },
        bands.map((b) => h("option", { value: `band:${b.id}` }, b.name ? `${b.name} (${bandRangeText(b)})` : bandRangeText(b)))),
      from.options[1] ?? null,
    );
    from.value = record.grade; // keeps showing the record's grade
  });

  from.addEventListener("change", () => {
    const band = bands.find((b) => `band:${b.id}` === from.value);
    if (band) {
      record.grade = band.from;
      record.gradeTo = band.to === band.from ? "" : band.to;
      from.value = record.grade;
    } else {
      record.grade = from.value;
    }
    fillTo();
    onChange();
  });
  to.addEventListener("change", () => {
    record.gradeTo = to.value;
    onChange();
  });
  return h("span", { class: "grade-range" }, from, h("span", { class: "muted" }, " to "), to);
}
