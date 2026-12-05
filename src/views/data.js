// Data: how a class and each student are doing.
//
// Left panel:  the class, the period (whole year, a grading period, the last
//              4 weeks), then "Class overview" and the roster.
// Main view:   the class overview: every student × graded classwork, with
//              overall and class averages; or one student's page: scores
//              over time, by standard, flags and notes, missing and absent.
// Right panel: a short summary of the selected student.
//
// How grades add up is in data/insights.js.

import { h, fill, whileConnected } from "../ui/dom.js";
import { getSetting, setSetting } from "../data/db.js";
import { classLabel } from "../data/classes.js";
import { itemName } from "../data/classwork.js";
import { formatShort } from "../data/dates.js";
import {
  loadGradeData,
  periodChoices,
  classTasks,
  classStudents,
  resultGrid,
  overall,
  taskAverage,
  countStatus,
  standardScores,
  slippingStudents,
  missingStreaks,
  oftenAbsent,
  hardestSpots,
  flagPatterns,
  SLIPPING,
  STREAK,
  HARD_BELOW,
} from "../data/insights.js";
import { scoreChart } from "../ui/score-chart.js";
import { buildGradebook, downloadCsv } from "../data/gradebook-export.js";
import { inPeriod } from "../data/insights.js";
import { todayIso } from "../data/dates.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { flagMark } from "../ui/flag-mark.js";

let view = null;

// Cuts long text to about `max` characters (the full text goes in a title).
const shorten = (text, max = 40) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n)}%`);

// What a grid cell shows for one result.
function cellText(r) {
  if (r.status === "missing") return "M";
  if (r.status === "absent") return "A";
  if (r.percent !== null) return pct(r.percent);
  return r.started ? "…" : "·";
}

function cellLabel(r) {
  if (r.status === "missing") return "missing";
  if (r.status === "absent") return "absent";
  if (r.percent !== null) return pct(r.percent);
  return r.started ? "partly scored" : "not graded";
}

function createView(showDetail) {
  const left = h("div", {});
  const main = h("div", { class: "data-view" });

  let data = null;
  let classId = null;
  let periodId = "year";
  let studentId = null; // null = class overview
  let hardestShows = "classwork"; // what "Hardest for the class" lists

  // Worked out from the data for the current class and period.
  let students = [];
  let tasks = [];
  let grid = new Map();

  async function load() {
    const [d, savedClass, savedPeriod, savedHardest] = await Promise.all([loadGradeData(), getSetting("dataClass"), getSetting("dataPeriod", "year"), getSetting("dataHardest", "classwork")]);
    data = d;
    hardestShows = ["classwork", "targets", "standards"].includes(savedHardest) ? savedHardest : "classwork";
    data.classes.sort((a, b) => classLabel(a).localeCompare(classLabel(b)));
    if (!data.classes.some((k) => k.id === classId)) classId = data.classes.some((k) => k.id === savedClass) ? savedClass : data.classes[0]?.id ?? null;
    periodId = periodChoices(data.schedule).some((p) => p.id === savedPeriod) ? savedPeriod : "year";
    compute();
    render();
  }

  const period = () => periodChoices(data.schedule).find((p) => p.id === periodId) ?? periodChoices(data.schedule)[0];

  function compute() {
    students = classId ? classStudents(data, classId) : [];
    tasks = classId ? classTasks(data, classId, period()) : [];
    grid = resultGrid(data, students, tasks);
    if (studentId && !students.some((s) => s.id === studentId)) studentId = null;
  }

  const resultsOf = (id) => [...(grid.get(id)?.values() ?? [])];

  function render() {
    renderLeft();
    renderMain();
    renderDetail();
  }

  // ── Left panel ───────────────────────────

  function renderLeft() {
    if (!data.classes.length) {
      fill(left, h("p", { class: "muted small" }, "No classes yet. Add them in the Classes tab."));
      return;
    }
    const classSelect = h(
      "select",
      { id: "data-class", "aria-label": "Class" },
      data.classes.map((k) => h("option", { value: k.id, selected: k.id === classId }, classLabel(k))),
    );
    classSelect.addEventListener("change", () => setClass(classSelect.value));
    const periodSelect = h(
      "select",
      { id: "data-period", "aria-label": "Period" },
      periodChoices(data.schedule).map((p) => h("option", { value: p.id, selected: p.id === periodId }, p.label)),
    );
    periodSelect.addEventListener("change", () => {
      periodId = periodSelect.value;
      setSetting("dataPeriod", periodId);
      compute();
      render();
    });

    const entry = (id, label, detail) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: "list-item", "aria-pressed": String(studentId === id), "data-id": id ?? "", onclick: () => select(id) },
          h("span", {}, label),
          detail ? h("span", { class: "list-detail muted small num" }, detail) : null,
        ),
      );

    fill(
      left,
      h("div", { class: "filter-row data-filters" }, classSelect, periodSelect),
      h(
        "ul",
        { class: "plain-list data-list", "aria-label": "Class and students" },
        entry(null, "Class overview", null),
        students.map((st) => {
          const results = resultsOf(st.id);
          const missing = countStatus(results, "missing");
          return entry(st.id, st.name, [pct(overall(results)), missing ? ` · ${missing} missing` : ""].join(""));
        }),
      ),
    );
  }

  function setClass(id) {
    classId = id;
    studentId = null;
    setSetting("dataClass", id);
    compute();
    render();
  }

  function select(id) {
    studentId = id;
    renderLeft();
    renderMain();
    renderDetail();
    left.querySelector(`[data-id="${CSS.escape(id ?? "")}"]`)?.scrollIntoView({ block: "nearest" });
  }

  // ↑/↓ through "Class overview" and the roster.
  function step(by) {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Classes tab.");
    if (!students.length) return cantDo("This class has no students yet. Add them on the Classes tab.");
    const ids = [null, ...students.map((s) => s.id)];
    const i = ids.indexOf(studentId);
    select(ids[Math.max(0, Math.min(ids.length - 1, i + by))]);
  }

  function stepClass(by) {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Classes tab.");
    if (data.classes.length === 1) return cantDo("This is your only class.");
    const i = data.classes.findIndex((k) => k.id === classId);
    const next = data.classes[Math.max(0, Math.min(data.classes.length - 1, i + by))];
    if (next && next.id !== classId) setClass(next.id);
  }

  // ── Main: class overview ─────────────────

  function renderMain() {
    if (studentId && students.some((s) => s.id === studentId)) {
      renderStudent(students.find((s) => s.id === studentId));
      return;
    }
    if (!data.classes.length) {
      fill(main, h("h1", {}, "Data"), h("p", { class: "muted" }, "Add classes and grade some work to see data here."));
      return;
    }
    const klass = data.classes.find((k) => k.id === classId);
    const all = students.flatMap((s) => resultsOf(s.id));
    const head = h(
      "div",
      { class: "page-heading" },
      h(
        "div",
        {},
        h("h1", {}, classLabel(klass)),
        h(
          "p",
          { class: "muted small" },
          [
            period().label,
            `${students.length} ${students.length === 1 ? "student" : "students"}`,
            `${tasks.length} graded ${tasks.length === 1 ? "piece" : "pieces"} of work`,
          ].join(" · "),
        ),
      ),
    );

    if (!students.length || !tasks.length) {
      fill(main, head, h("p", { class: "muted" }, !students.length ? "This class has no students yet." : "No graded work in this period yet."));
      return;
    }

    const missing = countStatus(all, "missing");
    const absent = countStatus(all, "absent");
    const classOverall = overall(all);

    const table = h(
      "table",
      { class: "data-table data-grid", "aria-label": "Class overview" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, "Student"),
          h("th", { scope: "col", class: "num" }, "Overall"),
          tasks.map((t) =>
            h(
              "th",
              { scope: "col", class: "num data-task-head", title: `${itemName(t.item)}${t.date ? ` · due ${formatShort(t.date)}` : ""}` },
              h("span", { class: "data-task-name" }, itemName(t.item)),
              h("span", { class: "muted small" }, t.date ? formatShort(t.date) : "no date"),
            ),
          ),
        ),
      ),
      h(
        "tbody",
        {},
        students.map((st) => {
          const row = grid.get(st.id);
          return h(
            "tr",
            { class: st.id === studentId ? "is-current" : null },
            h("th", { scope: "row" }, h("button", { type: "button", class: "link-button", onclick: () => select(st.id) }, st.name)),
            h("td", { class: "num data-overall" }, pct(overall([...row.values()]))),
            tasks.map((t) => {
              const r = row.get(t.key);
              return h("td", { class: ["num", r.status ? `is-${r.status}` : ""].join(" ").trim(), "aria-label": cellLabel(r) }, cellText(r));
            }),
          );
        }),
      ),
      h(
        "tfoot",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "row" }, "Class average"),
          h("td", { class: "num data-overall" }, pct(classOverall)),
          tasks.map((t) => h("td", { class: "num" }, pct(taskAverage(students.map((s) => grid.get(s.id).get(t.key)))))),
        ),
      ),
    );

    fill(
      main,
      head,
      h(
        "p",
        { class: "data-summary" },
        "Class overall ",
        h("strong", { class: "num" }, pct(classOverall)),
        missing ? [" · ", h("span", { class: "num" }, String(missing)), " missing"] : null,
        absent ? [" · ", h("span", { class: "num" }, String(absent)), " absent"] : null,
      ),
      insightsSection(all),
      h("h2", { class: "label data-grid-title" }, "Every student"),
      h("div", { class: "grade-grid-wrap" }, table),
      h(
        "ul",
        { class: "plain-list muted small insight-notes" },
        h("li", {}, "Overall = all points ÷ all possible points."),
        h("li", {}, "Missing (M) counts as 0; absent (A) doesn’t count."),
        h("li", {}, "· not graded yet, … partly scored."),
      ),
    );
  }

  // ── Insights ─────────────────────────────

  const studentLink = (student) => h("button", { type: "button", class: "link-button", onclick: () => select(student.id) }, student.name);

  // "Hardest for the class" shows classwork (rubric criteria and whole
  // pieces), learning targets, or standards; the choice is remembered.
  // Long labels are cut short; hovering shows the full text.
  function hardestBlock(hard) {
    const pieces = (n) => ` · ${n} ${n === 1 ? "piece" : "pieces"}`;
    const shown = {
      classwork: () =>
        [
          ...hard.criteria.map((x) => ({ percent: x.percent, li: h("li", { title: `${x.name} in ${itemName(x.task.item)}` }, shorten(x.name), h("span", { class: "muted small num" }, ` in ${shorten(itemName(x.task.item))} · ${pct(x.percent)}`)) })),
          ...hard.pieces.map((x) => ({ percent: x.percent, li: h("li", { title: itemName(x.task.item) }, shorten(itemName(x.task.item)), h("span", { class: "muted small num" }, ` · ${pct(x.percent)}`)) })),
        ]
          .sort((a, b) => a.percent - b.percent)
          .map((x) => x.li),
      targets: () => hard.targets.map((x) => h("li", { title: x.target.text }, shorten(x.target.text), h("span", { class: "muted small num" }, ` ${pct(x.percent)}${pieces(x.pieces)}`))),
      standards: () =>
        hard.standards.map((x) => h("li", { title: `${x.standard.code}: ${x.standard.text}` }, h("strong", {}, x.standard.code), " ", shorten(x.standard.text, 30), h("span", { class: "muted small num" }, ` ${pct(x.percent)}${pieces(x.pieces)}`))),
    };
    const show = h(
      "select",
      { class: "insight-show", "aria-label": "Hardest for the class: show" },
      [["classwork", "Classwork"], ["targets", "Learning targets"], ["standards", "Standards"]].map(([v, label]) => h("option", { value: v, selected: v === hardestShows }, label)),
    );
    show.addEventListener("change", () => {
      hardestShows = show.value;
      setSetting("dataHardest", hardestShows);
      renderMain();
      main.querySelector(".insight-show")?.focus();
    });
    const items = shown[hardestShows]().slice(0, 6);
    return h(
      "div",
      { class: "insight", role: "group", "aria-label": "Hardest for the class" },
      h("h3", { class: "insight-title insight-title-row" }, "Hardest for the class", show),
      items.length ? h("ul", { class: "plain-list" }, items) : h("p", { class: "muted small" }, `Nothing under ${HARD_BELOW}%.`),
    );
  }

  function insightsSection(all) {
    const slipping = slippingStudents(students, grid);
    const streaks = missingStreaks(students, grid);
    const absent = oftenAbsent(students, grid);
    const hard = hardestSpots(data, all);
    const flagged = flagPatterns(data, students, all);
    const block = (title, items, empty) =>
      h("div", { class: "insight", role: "group", "aria-label": title }, h("h3", { class: "insight-title" }, title), items.length ? h("ul", { class: "plain-list" }, items) : h("p", { class: "muted small" }, empty));

    return h(
      "section",
      { class: "data-insights", "aria-label": "Insights" },
      h("h2", { class: "label" }, "Insights"),
      h(
        "div",
        { class: "insight-grid" },
        block(
          "Slipping",
          slipping.map((x) => h("li", {}, studentLink(x.student), h("span", { class: "muted small num" }, ` ${pct(x.earlier)} → ${pct(x.recent)} lately`))),
          "No one’s recent scores have dropped.",
        ),
        block(
          "Missing in a row",
          [
            ...streaks.map((x) => h("li", {}, studentLink(x.student), h("span", { class: "muted small" }, ` ${x.count} missing in a row: ${x.items.map((t) => itemName(t.item)).join(", ")}`))),
            ...absent.map((x) => h("li", {}, studentLink(x.student), h("span", { class: "muted small" }, ` absent ${x.count} times`))),
          ],
          "No missing streaks.",
        ),
        hardestBlock(hard),
        block(
          "Flags",
          flagged.map((x) =>
            h(
              "li",
              {},
              flagMark(x.flag),
              ` ${x.flag.name} `,
              h("span", { class: "muted small num" }, `×${x.total}`),
              h(
                "p",
                { class: "small insight-detail" },
                "Most: ",
                x.students.slice(0, 3).map((y, i) => [i ? ", " : "", studentLink(y.student), h("span", { class: "num" }, ` (${y.count})`)]),
                x.units.length ? h("span", { class: "muted" }, ` · in ${x.units.slice(0, 2).map((u) => `${u.name} (${u.count})`).join(", ")}`) : null,
              ),
            ),
          ),
          "No flags yet in this period.",
        ),
      ),
      h(
        "ul",
        { class: "plain-list muted small insight-notes" },
        h("li", {}, `Slipping: the last ${SLIPPING.recent} scores average ${SLIPPING.drop}+ points below earlier ones (with ${SLIPPING.minScored}+ scored).`),
        h("li", {}, `Missing in a row: the latest ${STREAK}+ graded pieces are missing.`),
        h("li", {}, `Hardest: class average under ${HARD_BELOW}%.`),
      ),
    );
  }

  // ── Main: one student ────────────────────

  const scoreText = (r) => {
    if (r.status === "missing") return "Missing";
    if (r.status === "absent") return "Absent";
    if (r.percent !== null) return `${Math.round(r.points * 10) / 10}/${r.max} · ${pct(r.percent)}`;
    return r.started ? "Partly scored" : "Not graded";
  };
  const flagsOf = (r) => data.flags.filter((f) => r.sub?.flags?.includes(f.id));
  const when = (r) => (r.task.date ? formatShort(r.task.date) : "no date");

  function renderStudent(st) {
    const klass = data.classes.find((k) => k.id === classId);
    const results = resultsOf(st.id); // oldest first
    const graded = results.filter((r) => r.percent !== null).length;
    const mine = overall(results);
    const missing = results.filter((r) => r.status === "missing");
    const absent = results.filter((r) => r.status === "absent");
    const noted = [...results].reverse().filter((r) => flagsOf(r).length || r.sub?.note?.trim());
    const { standards, targets } = standardScores(data, results);

    const section = (title, ...content) => h("section", { class: "data-section", "aria-label": title }, h("h2", { class: "label" }, title), ...content);
    const bars = (rows, name) =>
      h(
        "ul",
        { class: "plain-list standard-bars", "aria-label": name },
        rows.map(({ label, detail, percent, pieces }) =>
          h(
            "li",
            { class: "standard-bar" },
            h("span", { class: "standard-bar-label" }, h("strong", {}, label), detail ? h("span", { class: "muted small" }, ` ${detail}`) : null),
            h("span", { class: "bar-track", "aria-hidden": "true" }, h("span", { class: "bar-fill", style: `width: ${Math.max(0, Math.min(100, percent))}%` })),
            h("span", { class: "num small" }, `${pct(percent)} · ${pieces} ${pieces === 1 ? "piece" : "pieces"}`),
          ),
        ),
      );

    fill(
      main,
      h(
        "div",
        { class: "page-heading" },
        h(
          "div",
          {},
          h("h1", {}, st.name),
          h("p", { class: "muted small" }, [classLabel(klass), period().label].join(" · "), " · ", h("button", { type: "button", class: "link-button", onclick: () => select(null) }, "Class overview")),
        ),
      ),
      h(
        "p",
        { class: "data-summary" },
        "Overall ",
        h("strong", { class: "num" }, pct(mine)),
        ` · ${graded} of ${results.length} graded`,
        missing.length ? ` · ${missing.length} missing` : "",
        absent.length ? ` · ${absent.length} absent` : "",
      ),
      section(
        "Scores over time",
        results.length
          ? [
              scoreChart(
                results.map((r) => ({ label: itemName(r.task.item), date: when(r), percent: r.percent, status: r.status })),
                { overall: mine },
              ),
              h(
                "table",
                { class: "data-table data-student-table", "aria-label": "Scores" },
                h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Due"), h("th", { scope: "col" }, "Classwork"), h("th", { scope: "col", class: "num" }, "Score"), h("th", { scope: "col" }, "Flags"))),
                h(
                  "tbody",
                  {},
                  [...results].reverse().map((r) =>
                    h(
                      "tr",
                      { class: r.status ? `is-${r.status}` : null },
                      h("td", { class: "num" }, when(r)),
                      h("td", {}, itemName(r.task.item)),
                      h("td", { class: "num" }, scoreText(r)),
                      h("td", {}, flagsOf(r).map((f) => [flagMark(f), h("span", { class: "visually-hidden" }, ` ${f.name}`)])),
                    ),
                  ),
                ),
              ),
            ]
          : h("p", { class: "muted" }, "No graded work in this period."),
      ),
      section(
        "By standard",
        standards.length || targets.length
          ? [
              standards.length
                ? bars(standards.map(({ standard, percent, pieces }) => ({ label: standard.code, detail: standard.text, percent, pieces })), "Standards")
                : null,
              targets.length
                ? [h("h3", { class: "label" }, "Learning targets"), bars(targets.map(({ target, percent, pieces }) => ({ label: target.text, detail: "", percent, pieces })), "Learning targets")]
                : null,
            ]
          : h(
              "p",
              { class: "muted small" },
              "Nothing yet. Scores count toward a standard when the classwork (or a rubric criterion’s learning target) is linked to it in Plans.",
            ),
      ),
      section(
        "Flags and notes",
        noted.length
          ? h(
              "ul",
              { class: "plain-list data-notes" },
              noted.map((r) =>
                h(
                  "li",
                  {},
                  h("p", { class: "small" }, h("span", { class: "num" }, when(r)), " · ", itemName(r.task.item), flagsOf(r).map((f) => [" · ", flagMark(f), ` ${f.name}`])),
                  r.sub?.note?.trim() ? h("p", { class: "data-note" }, r.sub.note) : null,
                ),
              ),
            )
          : h("p", { class: "muted small" }, "No flags or notes."),
      ),
      section(
        "Missing and absent",
        missing.length || absent.length
          ? h(
              "ul",
              { class: "plain-list data-missing" },
              [...missing, ...absent]
                .sort((a, b) => (b.task.date ?? "").localeCompare(a.task.date ?? ""))
                .map((r) => h("li", {}, h("span", { class: "num" }, when(r)), " · ", itemName(r.task.item), " · ", h("strong", {}, r.status === "missing" ? "Missing" : "Absent"))),
            )
          : h("p", { class: "muted small" }, "Nothing missing."),
      ),
    );
  }

  // ── Right panel ──────────────────────────

  function renderDetail() {
    const st = students.find((s) => s.id === studentId);
    if (!st) {
      showDetail(h("p", { class: "muted" }, "Choose a student for a summary."));
      return;
    }
    const results = resultsOf(st.id);
    const graded = results.filter((r) => r.percent !== null).length;
    showDetail(
      h(
        "div",
        {},
        h("h3", { class: "summary-title" }, st.name),
        h(
          "dl",
          { class: "summary" },
          h("dt", {}, "Overall"),
          h("dd", { class: "num" }, pct(overall(results))),
          h("dt", {}, "Graded"),
          h("dd", { class: "num" }, `${graded} of ${results.length}`),
          h("dt", {}, "Missing"),
          h("dd", { class: "num" }, String(countStatus(results, "missing"))),
          h("dt", {}, "Absent"),
          h("dd", { class: "num" }, String(countStatus(results, "absent"))),
        ),
      ),
    );
  }

  // ── Export grades ────────────────────────

  function openExport() {
    if (!data?.classes.length) {
      cantDo("Add classes first.");
      return;
    }
    let prefs = {};
    try {
      prefs = JSON.parse(localStorage.getItem("exportPrefs") ?? "{}");
    } catch {
      // defaults
    }
    const radio = (name, value, label, checked, extra = null) =>
      h(
        "label",
        { class: "check-label" },
        h("input", { type: "radio", name, value, checked: checked || null }),
        ` ${label}`,
        extra,
      );

    const classBoxes = data.classes.map((k) =>
      h("label", { class: "check-label" }, h("input", { type: "checkbox", value: k.id, checked: k.id === classId || null }), ` ${classLabel(k)}`),
    );
    const periodSelect = h(
      "select",
      { "aria-label": "Period to export" },
      periodChoices(data.schedule).map((p) => h("option", { value: p.id, selected: p.id === periodId || null }, p.label)),
    );
    const unitSelect = h("select", { "aria-label": "Unit" });
    const pickList = h("div", { class: "export-pick", role: "group", "aria-label": "Classwork to export" });
    const preview = h("p", { class: "small", role: "status" });
    const exportButton = h("button", { type: "button", class: "button-strong" }, "Export CSV");
    const cancel = h("button", { type: "button" }, "Cancel");

    const fieldset = (legend, ...content) => h("fieldset", { class: "export-fieldset" }, h("legend", { class: "label" }, legend), ...content);
    const dialog = h(
      "dialog",
      { class: "export-dialog", "aria-labelledby": "export-title" },
      h("h2", { id: "export-title" }, "Export grades"),
      fieldset("Classes", h("div", { class: "export-classes" }, classBoxes)),
      fieldset(
        "Which work",
        radio("export-which", "all", "All graded work in ", true, periodSelect),
        radio("export-which", "unit", "One unit: ", false, unitSelect),
        radio("export-which", "pick", "Pick classwork", false),
        pickList,
      ),
      fieldset(
        "Scores as",
        radio("export-scores", "points", "Points (e.g. 3, with an “Out of” row)", (prefs.scores ?? "points") === "points"),
        radio("export-scores", "percent", "Percent (e.g. 75)", prefs.scores === "percent"),
      ),
      fieldset(
        "Shape",
        radio("export-shape", "grid", "Grid: a row per student, a column per piece of work", (prefs.shape ?? "grid") === "grid"),
        radio("export-shape", "long", "Long list: a row per student per piece of work", prefs.shape === "long"),
      ),
      h("p", { class: "muted small" }, "Missing work is M and absent is A; work not graded yet is blank. Students are listed by name."),
      preview,
      h("div", { class: "dialog-actions" }, cancel, exportButton),
    );

    const value = (name) => dialog.querySelector(`input[name="${name}"]:checked`)?.value;
    const chosenClasses = () => classBoxes.map((l) => l.querySelector("input")).filter((b) => b.checked).map((b) => b.value);
    const picked = new Set();

    // The tasks the choices add up to.
    function chosenTasks() {
      const ids = chosenClasses();
      const all = data.tasks.filter((t) => ids.includes(t.classId));
      const which = value("export-which");
      if (which === "unit") return all.filter((t) => t.item.unitId && t.item.unitId === unitSelect.value);
      if (which === "pick") return all.filter((t) => picked.has(t.itemId));
      const p = periodChoices(data.schedule).find((x) => x.id === periodSelect.value);
      return all.filter((t) => inPeriod(t, p));
    }

    function refresh() {
      const ids = chosenClasses();
      const inClasses = data.tasks.filter((t) => ids.includes(t.classId));
      // Units with graded work in these classes.
      const units = new Map();
      for (const t of inClasses) if (t.unit) units.set(t.unit.id, t.unit);
      const keepUnit = unitSelect.value;
      fill(
        unitSelect,
        units.size
          ? [...units.values()].sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "")).map((u) => h("option", { value: u.id, selected: u.id === keepUnit || null }, u.title || "Untitled unit"))
          : h("option", { value: "" }, "No units with graded work"),
      );
      // Classwork to pick from (each item once).
      const items = new Map();
      for (const t of [...inClasses].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))) if (!items.has(t.itemId)) items.set(t.itemId, t);
      pickList.hidden = value("export-which") !== "pick";
      fill(
        pickList,
        items.size
          ? [...items.values()].map((t) => {
              const box = h("input", { type: "checkbox", value: t.itemId, checked: picked.has(t.itemId) || null });
              box.addEventListener("change", () => {
                if (box.checked) picked.add(t.itemId);
                else picked.delete(t.itemId);
                updatePreview();
              });
              return h("label", { class: "check-label" }, box, ` ${itemName(t.item)}`, h("span", { class: "muted small" }, t.date ? ` · ${formatShort(t.date)}` : ""));
            })
          : h("p", { class: "muted small" }, "No graded work in these classes."),
      );
      updatePreview();
    }

    function updatePreview() {
      const ids = chosenClasses();
      const tasks = chosenTasks();
      const pieces = new Set(tasks.map((t) => t.itemId)).size;
      const studentCount = data.students.filter((s) => ids.includes(s.classId)).length;
      preview.textContent = !ids.length
        ? "Choose at least one class."
        : `${ids.length} ${ids.length === 1 ? "class" : "classes"} · ${studentCount} ${studentCount === 1 ? "student" : "students"} · ${pieces} ${pieces === 1 ? "piece" : "pieces"} of work`;
      exportButton.disabled = !ids.length || !pieces;
    }

    dialog.addEventListener("change", (event) => {
      if (event.target.closest(".export-pick")) return;
      // Choosing a period or unit picks its option too.
      if (event.target === periodSelect) dialog.querySelector('input[name="export-which"][value="all"]').checked = true;
      if (event.target === unitSelect) dialog.querySelector('input[name="export-which"][value="unit"]').checked = true;
      refresh();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    exportButton.addEventListener("click", () => {
      const ids = chosenClasses();
      const scores = value("export-scores");
      const shape = value("export-shape");
      try {
        localStorage.setItem("exportPrefs", JSON.stringify({ scores, shape }));
      } catch {
        // not remembered
      }
      const { csv, students: n, pieces } = buildGradebook(data, { classIds: ids, tasks: chosenTasks(), scores, shape });
      const name = ids.length === 1 ? classLabel(data.classes.find((k) => k.id === ids[0])) : "classes";
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "classes";
      downloadCsv(`grades-${slug}-${todayIso()}.csv`, csv);
      dialog.close();
      announce(`Exported ${pieces} ${pieces === 1 ? "piece" : "pieces"} of work for ${n} ${n === 1 ? "student" : "students"}.`);
    });

    document.body.append(dialog);
    dialog.showModal();
    refresh();
    exportButton.focus();
  }

  whileConnected(main, "datachange", () => load().catch(() => {}));

  return { left, main, load, step, stepClass, overview: () => select(null), openExport };
}

export const dataPage = {
  path: "data",
  title: "Data",
  glyph: "▥",
  shortcut: "d",
  cheatSheet: [
    { title: "Export", rows: [{ ids: ["data-export"], text: "Export grades (CSV for a gradebook)" }] },
    {
      title: "Moving around",
      rows: [
        { ids: ["data-up", "data-down"], text: "Previous / next student" },
        { ids: ["data-prev-class", "data-next-class"], text: "Previous / next class" },
        { ids: ["data-overview"], text: "Back to the class overview" },
      ],
    },
  ],
  actions: [
    { id: "data-export", key: "e", label: "Export grades…", description: "Export grades as a spreadsheet (CSV)", run: () => view?.openExport() },
    { id: "data-up", key: "ArrowUp", description: "Previous student", run: () => view?.step(-1), toolbar: false },
    { id: "data-down", key: "ArrowDown", description: "Next student", run: () => view?.step(1), toolbar: false },
    { id: "data-prev-class", key: "Shift+ArrowUp", description: "Previous class", run: () => view?.stepClass(-1), toolbar: false },
    { id: "data-next-class", key: "Shift+ArrowDown", description: "Next class", run: () => view?.stepClass(1), toolbar: false },
    { id: "data-overview", key: "Escape", description: "Back to the class overview", run: () => view?.overview(), toolbar: false },
  ],
  render: ({ showDetail }) => {
    view = createView(showDetail);
    view.load().catch(() => {});
    return {
      leftTitle: "Class",
      left: view.left,
      main: view.main,
      rightTitle: "Summary",
      right: h("p", { class: "muted" }, "Loading…"),
    };
  },
};
