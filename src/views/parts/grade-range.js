// The grade field for units and classwork: a first grade, then an
// optional last grade for work that fits several grades (6th to 8th).
// record.grade and record.gradeTo are set; onChange() runs after each change.
//
// The teacher's grade bands (Setup) are listed first in the first box.
// Picking one fills in the band's grades and hides the "to" box; the box
// keeps showing the band whenever the record's grades are exactly a band's.
// Picking a single grade brings the "to" box back.

import { h, fill } from "../../ui/dom.js";
import { GRADES, laterGrades, gradesOf } from "../../data/grades.js";
import { listBands, bandGrades, bandRangeText } from "../../data/grade-bands.js";

const bandValue = (band) => `band:${band.id}`;

// The band whose grades are exactly the record's, if any.
function matchingBand(record, bands) {
  const mine = gradesOf(record).join(" ");
  return mine ? bands.find((b) => bandGrades(b).join(" ") === mine) ?? null : null;
}

// id goes on the first box (for its label); the second gets id + "-to".
export function gradeRangeControl(id, record, onChange) {
  const gradeOptions = () => GRADES.map((g) => h("option", { value: g.id }, g.label));
  const from = h("select", { id }, h("option", { value: "" }, "Choose a grade level"), gradeOptions());
  const to = h("select", { id: `${id}-to`, "aria-label": "To grade (optional, for work that fits several grades)" });
  const toPart = h("span", { class: "grade-range-to" }, h("span", { class: "muted" }, "to "), to);
  let bands = [];

  function fillTo() {
    const later = laterGrades(record.grade);
    if (!later.some((g) => g.id === record.gradeTo)) record.gradeTo = "";
    fill(to,
      h("option", { value: "" }, later.length ? "only this grade" : "—"),
      later.map((g) => h("option", { value: g.id, selected: g.id === record.gradeTo }, g.label)),
    );
    to.disabled = !later.length;
  }

  // Show the record's band (no "to" box) or its first grade.
  function show() {
    const band = matchingBand(record, bands);
    from.value = band ? bandValue(band) : record.grade ?? "";
    toPart.hidden = Boolean(band);
    if (!band) fillTo();
  }
  show();

  // Bands are added once they're read (only if there are any).
  listBands().then((found) => {
    bands = found;
    if (!bands.length) return;
    fill(from,
      h("option", { value: "" }, "Choose a grade level"),
      h("optgroup", { label: "Grade bands" },
        bands.map((b) => h("option", { value: bandValue(b) }, b.name ? `${b.name} (${bandRangeText(b)})` : bandRangeText(b)))),
      h("optgroup", { label: "Grades" }, gradeOptions()),
    );
    show();
  });

  from.addEventListener("change", () => {
    const band = bands.find((b) => bandValue(b) === from.value);
    if (band) {
      record.grade = band.from;
      record.gradeTo = band.to === band.from ? "" : band.to;
    } else {
      // Leaving a band starts over at one grade; otherwise "to" stays if it still fits.
      if (matchingBand(record, bands)) record.gradeTo = "";
      record.grade = from.value;
    }
    show();
    onChange();
  });
  to.addEventListener("change", () => {
    record.gradeTo = to.value;
    show(); // a range that is exactly a band shows as that band
    if (toPart.hidden) from.focus();
    onChange();
  });
  return h("span", { class: "grade-range" }, from, toPart);
}
