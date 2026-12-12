// A short, read-only school summary for one student, on their full page
// (Students tab): this grading period's overall, missing and absent
// counts, the missing work, and the last few flags. Worked out the same
// way as the Data tab (data/insights.js), with a link there for more.

import { h } from "../../ui/dom.js";
import { setSetting } from "../../data/db.js";
import { formatShort, todayIso } from "../../data/dates.js";
import { itemName } from "../../data/classwork.js";
import { loadGradeData, periodChoices, classTasks, classStudents, resultGrid, overall } from "../../data/insights.js";
import { flagMark } from "../../ui/flag-mark.js";

const RECENT_FLAGS = 3;
const pct = (n) => (n === null ? "—" : `${Math.round(n)}%`);

// Opens the Data tab on this student (data.js picks up "dataStudent").
async function openOnData(student) {
  await setSetting("dataClass", student.classId);
  try {
    localStorage.setItem("dataView", "student");
    localStorage.setItem("dataStudent", student.id);
  } catch {
    // Data opens on its last view instead
  }
  location.hash = "#/data";
}

export async function studentSummary(student) {
  const data = await loadGradeData();
  const today = todayIso();
  const choices = periodChoices(data.schedule);
  // The grading period today is in, or the whole year.
  const period = choices.find((p) => p.id.startsWith("term:") && p.start && p.start <= today && today <= p.end) ?? choices[0];
  const tasks = classTasks(data, student.classId, period);
  const grid = resultGrid(data, classStudents(data, student.classId), tasks);
  const results = [...(grid.get(student.id)?.values() ?? [])]; // oldest first
  const graded = results.filter((r) => r.percent !== null).length;
  const missing = results.filter((r) => r.status === "missing").reverse();
  const absent = results.filter((r) => r.status === "absent");
  const flagsOf = (r) => data.flags.filter((f) => r.sub?.flags?.includes(f.id));
  const flagged = results.filter((r) => flagsOf(r).length).reverse().slice(0, RECENT_FLAGS);
  const when = (r) => (r.task.date ? formatShort(r.task.date) : "no date");

  return h(
    "div",
    { class: "student-summary" },
    h("h2", { class: "label" }, period.id === "year" ? "This year" : period.label),
    results.length
      ? h(
          "dl",
          { class: "summary" },
          h("dt", {}, "Overall"),
          h("dd", { class: "num" }, h("strong", {}, pct(overall(results))), ` · ${graded} of ${results.length} graded`),
          h("dt", {}, "Missing"),
          h("dd", { class: "num" }, String(missing.length)),
          h("dt", {}, "Absent"),
          h("dd", { class: "num" }, String(absent.length)),
        )
      : h("p", { class: "muted small" }, "No graded classwork in this period yet."),
    missing.length
      ? [h("h2", { class: "label" }, "Missing"), h("ul", { class: "plain-list small" }, missing.map((r) => h("li", {}, h("span", { class: "num muted" }, when(r)), " · ", itemName(r.task.item))))]
      : null,
    flagged.length
      ? [
          h("h2", { class: "label" }, "Recent flags"),
          h(
            "ul",
            { class: "plain-list small" },
            flagged.map((r) => h("li", {}, flagsOf(r).map((f) => [flagMark(f), ` ${f.name} `]), h("span", { class: "muted" }, `· ${itemName(r.task.item)}, ${when(r)}`))),
          ),
        ]
      : null,
    h("p", { class: "small" }, h("button", { type: "button", class: "link-button", onclick: () => openOnData(student) }, "Scores over time on the Data tab ▸")),
  );
}
