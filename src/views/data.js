// Data: how a class and each student are doing.
//
// Left panel:  the class, the period (whole year, a grading period, the last
//              4 weeks), then "Class overview" and the roster.
// Main view:   three views, V cycles them (remembered on this computer):
//              Class overview: every student × graded classwork, with
//                overall and class averages, and insights; then, once
//                Setup has gradebook categories, every student × category.
//              Student: the last picked student's page: scores over time,
//                by category, by standard, flags and notes, missing and absent.
//              Assignment: one piece of classwork: the spread of scores,
//                the average on each rubric criterion, missing and absent,
//                and each student's score. ←/→ flip classwork. An
//                assessment scored by question shows the share of points
//                the class earned on each question (as written, or most
//                missed first), by content area and by level of thinking.
//              Progress: a folder's class checks over time as a graph
//                (data/progress.js, ui/progress-chart.js), with what the
//                class did well and where it's growing. Class-wide, so it
//                stays in student view. ←/→ flip folders.
//              ↑/↓ flip students in every view (the left list stays).
// Right panel: a short summary of the selected student.
//
// How grades add up is in data/insights.js.

import { h, fill, keyed, keyCaps, whileConnected } from "../ui/dom.js";
import { words } from "../data/target-words.js";
import { getSetting, setSetting } from "../data/db.js";
import { classLabel } from "../data/classes.js";
import { itemName, unitName } from "../data/classwork.js";
import { itemScoring } from "../data/scores.js";
import { categoryScores, categoriesUsed } from "../data/categories.js";
import { formatShort, formatWithWeekday, formatLong } from "../data/dates.js";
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
import { confirmAction } from "../ui/confirm.js";
import { flagMark } from "../ui/flag-mark.js";
import { curveFor, curveWords, saveCurve } from "../data/grading.js";
import { openCurveDialog } from "./parts/curve-dialog.js";
import { deleteClassChecks, deleteTargetCounts, classChecksIn, notThereYet, checksForFolder, folderCheckTable, LOW_GOT, handsIn } from "../data/class-checks.js";
import { progressFolders, folderProgress, levelLines, gradedByTarget, wellAndGrowing, LEVELS, DID_WELL } from "../data/progress.js";
import { progressChart } from "../ui/progress-chart.js";
import { taskKey as keyOf } from "../data/scores.js";
import { isStudentView } from "../ui/student-view.js";
import { questionLine } from "../data/questions.js";
import { THINKING, blueprintAreas } from "../data/blueprint.js";

let view = null;

// Cuts long text to about `max` characters (the full text goes in a title).
const shorten = (text, max = 40) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n)}%`);

// A grade changed by the grading options (Setup → Grading) gets a * and
// says why on hover: "Raw 62% · curved +10".
const isAdjusted = (r) => r.adjusted?.length > 0;
const adjustNote = (r) => (isAdjusted(r) ? [`Raw ${pct(r.rawPercent)}`, ...r.adjusted].join(" · ") : null);
const star = (r) => (isAdjusted(r) ? "*" : "");

// What a grid cell shows for one result.
function cellText(r) {
  if (r.status === "missing") return "M";
  if (r.status === "absent") return "A";
  if (r.percent !== null) return pct(r.percent) + star(r);
  return r.started ? "…" : "·";
}

function cellLabel(r) {
  if (r.status === "missing") return "missing";
  if (r.status === "absent") return "absent";
  if (r.percent !== null) return isAdjusted(r) ? `${pct(r.percent)}, ${adjustNote(r)}` : pct(r.percent);
  return r.started ? "partly scored" : "not graded";
}

// The footnote on how missing work counts, from the grading options.
function missingNote(grading) {
  if (grading?.missing === "skip") return "Missing (M) and absent (A) don’t count.";
  if (grading?.missing === "percent") return `Missing (M) counts as ${grading.missingPercent}%; absent (A) doesn’t count.`;
  return "Missing (M) counts as 0; absent (A) doesn’t count.";
}

// Which view the main area shows: "class", "student" or "assignment".
const VIEWS = ["class", "student", "assignment", "progress"];
const VIEW_NAMES = { class: "Class overview", student: "Student", assignment: "Assignment", progress: "Progress" };
function savedView() {
  try {
    const v = localStorage.getItem("dataView");
    return VIEWS.includes(v) ? v : "class";
  } catch {
    return "class";
  }
}
function saveView(v) {
  try {
    localStorage.setItem("dataView", v);
  } catch {
    // not remembered
  }
}

// The order of "By question": "written" or "missed" (most missed first).
function savedQuestionOrder() {
  try {
    return localStorage.getItem("dataQuestionOrder") === "missed" ? "missed" : "written";
  } catch {
    return "written";
  }
}

// A student to open on, from "Scores over time on the Data tab" on a
// student's full page (Students tab). Used once.
function takeOpenStudent() {
  try {
    const id = localStorage.getItem("dataStudent");
    localStorage.removeItem("dataStudent");
    return id || null;
  } catch {
    return null;
  }
}

function createView(showDetail) {
  const left = h("div", {});
  const main = h("div", { class: "data-view" });

  let data = null;
  let classId = null;
  let periodId = "year";
  let mode = savedView();
  let studentId = takeOpenStudent(); // the last picked student
  let taskKey = null; // the classwork the Assignment view shows
  let hardestShows = "classwork"; // what "Hardest for the class" lists
  let questionOrder = savedQuestionOrder(); // "By question": as written or most missed first

  // Worked out from the data for the current class and period.
  let students = [];
  let tasks = [];
  let grid = new Map();
  let checks = []; // this class's class checks in the period, newest first
  let folders = []; // folders this class was checked on in the period: [{ unit, checks }]
  // The Progress view's choices (setting "dataProgress"): include graded
  // work, the folder shown, and per folder the graph mode and the line
  // (or target) kept highlighted.
  let progress = { graded: false, unitId: null, folders: {} };

  // Only the newest load counts (two can overlap, and the older one
  // could finish last with old numbers).
  let loads = 0;
  async function load() {
    const n = ++loads;
    const [d, savedClass, savedPeriod, savedHardest, savedProgress] = await Promise.all([
      loadGradeData(),
      getSetting("dataClass"),
      getSetting("dataPeriod", "year"),
      getSetting("dataHardest", "classwork"),
      getSetting("dataProgress", null),
    ]);
    if (n !== loads) return;
    data = d;
    progress = { graded: false, unitId: null, ...(savedProgress ?? {}) };
    progress.folders ??= {};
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
    checks = classId ? classChecksIn(data.classChecks, classId, period()) : [];
    folders = progressFolders(checks, data.units, data.items);
    if (studentId && !students.some((s) => s.id === studentId)) studentId = null;
    if (!tasks.some((t) => t.key === taskKey)) taskKey = latestGraded()?.key ?? null;
  }

  // The newest classwork with any grade (or the newest of all).
  function latestGraded() {
    const done = tasks.filter((t) => students.some((s) => grid.get(s.id).get(t.key).done));
    return done[done.length - 1] ?? tasks[tasks.length - 1] ?? null;
  }

  // The student the Student and Assignment views show: the last picked, or the first.
  const currentStudent = () => students.find((s) => s.id === studentId) ?? null;
  const currentTask = () => tasks.find((t) => t.key === taskKey) ?? null;
  const chosenId = () => (mode === "class" ? null : studentId);

  const resultsOf = (id) => [...(grid.get(id)?.values() ?? [])];

  function render() {
    // Student view shows class-wide data only: no Student view.
    if (isStudentView() && mode === "student") mode = "class";
    renderLeft();
    renderMain();
    renderDetail();
    showCurveButton();
  }

  // ── Left panel ───────────────────────────

  function renderLeft() {
    if (!data.classes.length) {
      fill(left, h("p", { class: "muted small" }, "No classes yet. Add them in the Students tab."));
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
          { type: "button", class: "list-item", "aria-pressed": String(chosenId() === id), "data-id": id ?? "", onclick: () => select(id) },
          h("span", {}, label),
          detail ? h("span", { class: "list-detail muted small num" }, detail) : null,
        ),
      );

    if (mode === "progress") {
      fill(left, h("div", { class: "filter-row data-filters" }, classSelect, periodSelect), progressLeft());
      return;
    }
    fill(
      left,
      h("div", { class: "filter-row data-filters" }, classSelect, periodSelect),
      h(
        "ul",
        { class: "plain-list data-list", "aria-label": "Class and students" },
        entry(null, "Class overview", null),
        isStudentView()
          ? h("li", { class: "muted small" }, "Student names and scores are hidden in student view.")
          : students.map((st) => {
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
    taskKey = null;
    setSetting("dataClass", id);
    compute();
    render();
  }

  // The toolbar's Curve… button only shows in the Assignment view
  // (curves belong to one piece of classwork).
  function showCurveButton() {
    document.querySelector('.toolbar [data-action="data-curve"]')?.toggleAttribute("hidden", mode !== "assignment");
  }

  function setMode(next) {
    mode = next;
    saveView(mode);
    if (mode === "student" && !currentStudent() && students.length) studentId = students[0].id;
    render();
  }

  // Picking a student: from the class overview this opens their page; in
  // the Student and Assignment views the view stays and shows them.
  // null = back to the class overview.
  function select(id) {
    if (id !== null && isStudentView()) return;
    if (id === null) {
      if (mode !== "class") setMode("class");
      else render();
    } else {
      studentId = id;
      if (mode === "class") setMode("student");
      else render();
    }
    left.querySelector(`[data-id="${CSS.escape(id ?? "")}"]`)?.scrollIntoView({ block: "nearest" });
  }

  // ↑/↓ through "Class overview" and the roster. In the Assignment view
  // only through the roster, so the classwork stays in view.
  function step(by) {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.");
    if (mode === "progress") return cantDo("The Progress view is for the whole class. Press {key:data-overview} for the class overview, then {key:data-down} for a student.");
    if (!students.length) return cantDo("This class has no students yet. Add them on the Students tab.");
    const ids = [...(mode === "assignment" ? [] : [null]), ...students.map((s) => s.id)];
    const i = ids.indexOf(chosenId());
    select(ids[Math.max(0, Math.min(ids.length - 1, i < 0 ? (by > 0 ? 0 : ids.length - 1) : i + by))]);
  }

  // V: Class overview → Student → Assignment → Class overview.
  function cycleView() {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.");
    // (Student view skips the Student view: class overview ⇄ assignment.)
    const views = isStudentView() ? VIEWS.filter((v) => v !== "student") : VIEWS;
    const next = views[(views.indexOf(mode) + 1) % views.length];
    setMode(next);
    announce(`${VIEW_NAMES[next]} view`);
  }

  // ←/→ through the classwork (oldest to newest). From another view they
  // open the Assignment view first.
  function stepTask(by) {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.");
    if (mode === "progress") return stepFolder(by);
    if (!tasks.length) return cantDo("No graded work in this period yet. Grade some work, or choose a longer period.");
    if (mode !== "assignment") return setMode("assignment");
    const i = tasks.findIndex((t) => t.key === taskKey);
    const next = tasks[i + by];
    if (!next) return cantDo(by < 0 ? "This is the first graded classwork in this period." : "This is the last graded classwork in this period.");
    taskKey = next.key;
    render();
  }

  function openTask(key) {
    taskKey = key;
    setMode("assignment");
  }

  function stepClass(by) {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.");
    if (data.classes.length === 1) return cantDo("This is your only class.");
    const i = data.classes.findIndex((k) => k.id === classId);
    const next = data.classes[Math.max(0, Math.min(data.classes.length - 1, i + by))];
    if (next && next.id !== classId) setClass(next.id);
  }

  // ── Main: class overview ─────────────────

  function renderMain() {
    if (!data.classes.length) {
      fill(main, h("h1", {}, "Data"), h("p", { class: "muted" }, "Add classes and grade some work to see data here."));
      return;
    }
    const klass = data.classes.find((k) => k.id === classId);
    if (mode === "student") {
      if (!currentStudent() && students.length) studentId = students[0].id;
      if (currentStudent()) return renderStudent(currentStudent());
      fill(main, h("h1", {}, classLabel(klass)), h("p", { class: "muted" }, "This class has no students yet."));
      return;
    }
    if (mode === "assignment") return renderAssignment(klass);
    if (mode === "progress") return renderProgress(klass);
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
      // Class checks need no grades, so they still show.
      const onlyChecks = checks.length
        ? [h("section", { class: "data-insights", "aria-label": "Insights" }, h("h2", { class: "label" }, "Insights"), h("div", { class: "insight-grid" }, checkInsight()), checkNote()), folderChecksSection()]
        : null;
      fill(main, head, h("p", { class: "muted" }, !students.length ? "This class has no students yet." : "No graded work in this period yet."), onlyChecks);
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
              h(
                "button",
                { type: "button", class: "link-button data-task-link", onclick: () => openTask(t.key) },
                h("span", { class: "data-task-name" }, itemName(t.item)),
                h("span", { class: "muted small" }, t.date ? formatShort(t.date) : "no date"),
              ),
            ),
          ),
        ),
      ),
      isStudentView()
        ? null
        : h(
            "tbody",
            {},
            students.map((st) => {
              const row = grid.get(st.id);
              return h(
                "tr",
                { class: st.id === chosenId() ? "is-current" : null },
                h("th", { scope: "row" }, h("button", { type: "button", class: "link-button", onclick: () => select(st.id) }, st.name)),
                h("td", { class: "num data-overall" }, pct(overall([...row.values()]))),
                tasks.map((t) => {
                  const r = row.get(t.key);
                  return h("td", { class: ["num", r.status ? `is-${r.status}` : ""].join(" ").trim(), "aria-label": cellLabel(r), title: adjustNote(r) }, cellText(r));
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
      folderChecksSection(),
      h("h2", { class: "label data-grid-title" }, isStudentView() ? "Class average by classwork" : "Every student"),
      h("div", { class: "grade-grid-wrap" }, table),
      h(
        "ul",
        { class: "plain-list muted small insight-notes" },
        h("li", {}, "Overall = all points ÷ all possible points."),
        h("li", {}, missingNote(data.grading)),
        h("li", {}, "· not graded yet, … partly scored."),
        all.some(isAdjusted) ? h("li", {}, "* changed by a curve or the minimum score (Setup → Grading); point at it to see the score as given.") : null,
      ),
      categoryTable(),
    );
  }

  // ── Gradebook categories ─────────────────
  // Every student × category (only once Setup has categories): each
  // student's average in the category, each piece counting the same.
  function categoryTable() {
    if (!data.categories.list.length) return null;
    const columns = categoriesUsed(tasks, data.categories);
    const scoresOf = (st) => new Map(categoryScores(resultsOf(st.id), data.categories).map((c) => [c.id, c]));
    const rows = students.map((st) => ({ st, scores: scoresOf(st) }));
    const average = (id) => {
      const ps = rows.map((r) => r.scores.get(id)?.percent).filter((p) => p !== null && p !== undefined);
      return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
    };
    const piecesText = (c) => (c ? `${c.pieces} of ${c.total} ${c.total === 1 ? "piece" : "pieces"} counted` : null);
    return h(
      "section",
      { class: "data-section data-categories", "aria-label": "By gradebook category" },
      h("h2", { class: "label data-grid-title" }, isStudentView() ? "Class average by gradebook category" : "By gradebook category"),
      h(
        "div",
        { class: "grade-grid-wrap" },
        h(
          "table",
          { class: "data-table data-grid", "aria-label": "By gradebook category" },
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Student"), columns.map((c) => h("th", { scope: "col", class: "num" }, c.name)))),
          isStudentView()
            ? null
            : h(
                "tbody",
                { class: "private" },
                rows.map(({ st, scores }) =>
                  h(
                    "tr",
                    { class: st.id === chosenId() ? "is-current" : null },
                    h("th", { scope: "row" }, h("button", { type: "button", class: "link-button", onclick: () => select(st.id) }, st.name)),
                    columns.map((c) => h("td", { class: "num", title: piecesText(scores.get(c.id)) }, pct(scores.get(c.id)?.percent))),
                  ),
                ),
              ),
          h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Class average"), columns.map((c) => h("td", { class: "num" }, pct(average(c.id)))))),
        ),
      ),
      h(
        "ul",
        { class: "plain-list muted small insight-notes" },
        h("li", {}, "Each category: the average of a student’s scores in it, each piece counting the same. Missing work follows the rule above; absent and ungraded work don’t count."),
        h("li", {}, "Categories are set in Setup → Gradebook categories, and for one piece of classwork in Plans."),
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
      [["classwork", "Classwork"], ["targets", words().Many], ["standards", "Standards"]].map(([v, label]) => h("option", { value: v, selected: v === hardestShows }, label)),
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
    // Student view: only the class-wide insights (no names).
    if (isStudentView()) {
      return h(
        "section",
        { class: "data-insights", "aria-label": "Insights" },
        h("h2", { class: "label" }, "Insights"),
        h("div", { class: "insight-grid" }, hardestBlock(hard), checkInsight()),
        h("ul", { class: "plain-list muted small insight-notes" }, h("li", {}, `Hardest: class average under ${HARD_BELOW}%.`), h("li", {}, checkNoteText())),
      );
    }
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
        checkInsight(),
      ),
      h(
        "ul",
        { class: "plain-list muted small insight-notes" },
        h("li", {}, `Slipping: the last ${SLIPPING.recent} scores average ${SLIPPING.drop}+ points below earlier ones (with ${SLIPPING.minScored}+ scored).`),
        h("li", {}, `Missing in a row: the latest ${STREAK}+ graded pieces are missing.`),
        h("li", {}, `Hardest: class average under ${HARD_BELOW}%.`),
        h("li", {}, checkNoteText()),
      ),
    );
  }

  // ── Class checks ─────────────────────────

  // What a check went with: its folder, or (older checks) the classwork,
  // a link to the Assignment view when it's graded, plain text when it
  // isn't (a lesson, say).
  function checkWork(check) {
    if (check.unitId) {
      const unit = data.units.find((u) => u.id === check.unitId);
      return unit ? shorten(unitName(unit), 30) : "deleted folder";
    }
    if (!check.itemId) return "nothing planned";
    const item = data.items.find((i) => i.id === check.itemId);
    if (!item) return "deleted classwork";
    const key = keyOf(item.id, check.classId);
    const name = shorten(itemName(item), 30);
    return tasks.some((t) => t.key === key) ? h("button", { type: "button", class: "link-button", onclick: () => openTask(key) }, name) : name;
  }

  // Criteria where under half the hands said "got it", newest first.
  function checkInsight() {
    const low = notThereYet(checks).slice(0, 6);
    const title = "Class checks: not there yet";
    return h(
      "div",
      { class: "insight", role: "group", "aria-label": title },
      h("h3", { class: "insight-title" }, title),
      low.length
        ? h(
            "ul",
            { class: "plain-list" },
            low.map(({ check, row, percent }) =>
              h(
                "li",
                { title: row.text },
                shorten(row.text || "Untitled"),
                h("span", { class: "muted small num" }, ` ${pct(percent)} got it · ${formatShort(check.date)} · `),
                h("span", { class: "muted small" }, checkWork(check)),
              ),
            ),
          )
        : h("p", { class: "muted small" }, checks.length ? `Every ${words().short} checked: half or more got it.` : keyed("No class checks in this period. Take one in Teach with {key:teach-class-check}.")),
    );
  }

  const checkNoteText = () => `Class checks: ${words().shorts} where under ${LOW_GOT}% of the hands said Got it.`;
  const checkNote = () => h("ul", { class: "plain-list muted small insight-notes" }, h("li", {}, checkNoteText()));

  // Each folder this class was checked on (in the period): its targets
  // down the side, each check's date across (oldest first), Got it % in
  // each cell, so the class's progress through the folder reads left to
  // right. Newest folder first. Checks on no folder (older ones on
  // classwork not in a folder) only count in the insight above.
  function folderChecksSection() {
    const folders = data.units
      .map((unit) => ({ unit, mine: checksForFolder(checks, unit, data.items) }))
      .filter((f) => f.mine.length)
      .sort((a, b) => b.mine[0].date.localeCompare(a.mine[0].date)); // checks are newest first
    if (!folders.length) return null;
    return section(
      "Class checks by folder",
      folders.map(({ unit, mine }) => {
        const t = folderCheckTable(mine, unit, data.targets);
        return h(
          "div",
          { class: "data-check" },
          h("h3", { class: "data-check-title" }, unitName(unit)),
          h(
            "div",
            { class: "data-check-scroll" },
            h(
              "table",
              { class: "data-table data-check-table", "aria-label": `Class checks: ${unitName(unit)}` },
              h(
                "thead",
                {},
                h(
                  "tr",
                  {},
                  h("th", { scope: "col" }, words().One),
                  t.dates.map((d, i) => h("th", { scope: "col", class: "num", title: `${t.hands[i]} ${t.hands[i] === 1 ? "hand" : "hands"} of ${students.length}` }, formatShort(d))),
                ),
              ),
              h(
                "tbody",
                {},
                t.rows.map((row) =>
                  h(
                    "tr",
                    {},
                    h("th", { scope: "row" }, row.text),
                    row.cells.map((p) => h("td", { class: `num${p !== null && p < LOW_GOT ? " data-check-low" : ""}` }, p === null ? "–" : pct(p))),
                  ),
                ),
              ),
            ),
          ),
        );
      }),
      h("p", { class: "muted small data-check-key" }, `Got it %: the share of hands that said Got it. Under ${LOW_GOT}% is in bold; – not checked that day.`),
    );
  }

  // ── Progress: class checks over time ─────

  const currentFolder = () => folders.find((f) => f.unit.id === progress.unitId) ?? folders[0] ?? null;
  const folderState = (unitId) => ({ mode: "criterion", pinned: null, ...(progress.folders[unitId] ?? {}) });
  function saveProgress(change = {}) {
    const folder = currentFolder();
    if (folder) progress.folders = { ...progress.folders, [folder.unit.id]: { ...folderState(folder.unit.id), ...change } };
    setSetting("dataProgress", progress);
  }
  const checkDays = (f) => new Set(f.checks.map((c) => c.date)).size;

  // What the Progress view draws for the folder shown, or null with no
  // class checks: { folder, fp, st, shown, series, dates, graded }.
  function progressModel() {
    const folder = currentFolder();
    if (!folder) return null;
    const fp = folderProgress(folder.checks, folder.unit, data.targets);
    const st = folderState(folder.unit.id);
    const shown = st.mode === "level" ? fp.rows.filter((r) => r.checked) : fp.rows;
    const graded =
      st.mode === "criterion" && progress.graded
        ? gradedByTarget(data, tasks, (t) => students.map((s) => grid.get(s.id).get(t.key)), (t) => itemName(t.item))
        : new Map();
    const gradedOf = (row) => (row.targetId ? graded.get(row.targetId) ?? [] : []);
    // Across the bottom: the check dates, plus graded work's due dates.
    const iso = [...new Set([...fp.dates, ...shown.flatMap((r) => gradedOf(r).map((g) => g.date))])].sort();
    const fromChecks = (values) => iso.map((d) => (fp.dates.includes(d) ? values[fp.dates.indexOf(d)] : null));
    const dates = iso.map((d) => ({ label: formatShort(d), hands: fp.dates.includes(d) ? fp.hands[fp.dates.indexOf(d)] : null }));
    let series;
    if (st.mode === "level") {
      const lines = levelLines(shown, fp.dates.length);
      series = LEVELS.map(({ key, label }) => {
        const points = fromChecks(lines[key]);
        return { key, name: label, short: label, points, tips: points.map((p, i) => (p === null ? null : `${label} · ${dates[i].label} · ${pct(p)} of the hands`)), marks: [] };
      });
    } else {
      series = shown.filter((r) => r.checked || gradedOf(r).length).map((row) => {
        const counts = fromChecks(row.counts);
        return {
          key: row.key,
          name: row.text,
          short: row.letter,
          points: fromChecks(row.percents),
          tips: counts.map((c, i) => (c ? `${row.letter} · ${dates[i].label} · ${c.got} of ${handsIn(c)} hands said Got it (${pct((100 * c.got) / handsIn(c))})` : null)),
          marks: gradedOf(row).map((g) => ({ index: iso.indexOf(g.date), percent: g.percent, tip: `${row.letter} · ${g.name}, due ${formatShort(g.date)}: class average ${pct(g.percent)}` })),
        };
      });
    }
    return { folder, fp, st, shown, series, dates, graded: (row) => gradedOf(row) };
  }

  // The line or target kept highlighted, if it's still there. (By level,
  // a target has no line of its own but can still be picked in the tree.)
  const pinnedKey = () => {
    const m = progressModel();
    return m?.series.some((s) => s.key === m.st.pinned) || m?.fp.rows.some((r) => r.checked && r.key === m.st.pinned) ? m.st.pinned : null;
  };

  // Bring one line forward (and its name in the tree and key); null = none.
  function highlight(key) {
    const lines = [...main.querySelectorAll(".progress-chart [data-series]")];
    main.querySelector(".progress-chart")?.classList.toggle("has-highlight", lines.some((l) => l.dataset.series === key));
    for (const root of [left, main]) for (const el of root.querySelectorAll("[data-series]")) el.classList.toggle("is-on", !!key && el.dataset.series === key);
  }

  // Click a line, its key entry or its name in the tree to keep it
  // highlighted; click it again (or Esc) to let go.
  function pin(key) {
    const next = pinnedKey() === key ? null : key;
    saveProgress({ pinned: next });
    for (const b of main.querySelectorAll("button[data-series]")) b.setAttribute("aria-pressed", String(b.dataset.series === next));
    highlight(next);
  }

  // Hovering (or focusing) a line, key entry or tree entry highlights it
  // for as long as the pointer stays.
  for (const root of [left, main]) {
    const over = (e) => mode === "progress" && highlight(e.target.closest?.("[data-series]")?.dataset.series ?? pinnedKey());
    root.addEventListener("mouseover", over);
    root.addEventListener("focusin", over);
    root.addEventListener("mouseleave", () => mode === "progress" && highlight(pinnedKey()));
    root.addEventListener("focusout", () => mode === "progress" && highlight(pinnedKey()));
    root.addEventListener("click", (e) => {
      if (mode !== "progress" || e.target.closest("input, select, .note-delete")) return;
      const t = e.target.closest("[data-series]");
      if (t) pin(t.dataset.series);
    });
  }

  // ←/→ in the Progress view: the folders in the list (newest first).
  function stepFolder(by) {
    if (!folders.length) return cantDo("No class checks in this period. Take one in Teach with {key:teach-class-check}.");
    const i = folders.indexOf(currentFolder());
    const next = folders[i + by];
    if (!next) return cantDo(folders.length === 1 ? "This class was checked on one folder in this period." : by < 0 ? "This is the first folder in the list." : "This is the last folder in the list.");
    progress.unitId = next.unit.id;
    saveProgress();
    render();
    announce(unitName(next.unit));
  }

  // From another view, L or I open the Progress view first.
  function progressReady() {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.") ?? false;
    if (mode !== "progress") {
      setMode("progress");
      return false;
    }
    if (!folders.length) return cantDo("No class checks in this period. Take one in Teach with {key:teach-class-check}.") ?? false;
    return true;
  }

  // L: By target ⇄ By level.
  function toggleProgressMode() {
    if (!progressReady()) return;
    const next = folderState(currentFolder().unit.id).mode === "level" ? "criterion" : "level";
    saveProgress({ mode: next });
    render();
    announce(next === "level" ? "Lines by level" : `Lines by ${words().short}`);
  }

  // I: include graded work (By target only).
  function toggleGraded() {
    if (!progressReady()) return;
    if (folderState(currentFolder().unit.id).mode === "level") return cantDo("Graded work has no Got it / Almost / Not yet. Press {key:data-progress-mode} for lines by " + words().short + " first.");
    progress.graded = !progress.graded;
    saveProgress();
    render();
    announce(progress.graded ? "Graded work included" : "Graded work left out");
  }

  // Left panel in the Progress view: folder, graph mode, the folder's
  // Learning goals tree (click a target to pick it, ⌫ or its × to delete
  // its hand counts), and Include graded work.
  function progressLeft() {
    const m = progressModel();
    if (!m) return null; // the main area says why
    const level = m.st.mode === "level";
    const folderSelect = h(
      "select",
      { id: "data-progress-folder", "aria-label": "Folder" },
      folders.map((f) => h("option", { value: f.unit.id, selected: f === m.folder }, `${unitName(f.unit)} · ${checkDays(f)} ${checkDays(f) === 1 ? "check" : "checks"}`)),
    );
    folderSelect.addEventListener("change", () => {
      progress.unitId = folderSelect.value;
      saveProgress();
      render();
    });
    const modeButton = (value, label) =>
      h("button", { type: "button", "aria-pressed": String(m.st.mode === value), onclick: () => m.st.mode !== value && toggleProgressMode() }, label);
    const byKey = new Map(m.fp.rows.map((r) => [r.key, r]));
    const tree = h(
      "ul",
      { class: "plain-list progress-tree", "aria-label": "Learning goals" },
      m.fp.groups.map((g) =>
        h(
          "li",
          {},
          h("span", { class: "progress-group" }, g.text ?? `Other ${words().shorts}`),
          h(
            "ul",
            { class: "plain-list progress-kids" },
            g.keys.map((k) => {
              const row = byKey.get(k);
              if (!row.checked) return h("li", { class: level ? "muted" : null }, h("span", { class: "progress-row" }, row.text), h("span", { class: "progress-letter small" }, "not checked"));
              return h(
                "li",
                { "data-series": row.key },
                h("span", { class: "progress-row" }, row.text),
                level ? null : h("span", { class: "progress-letter small" }, row.letter),
                h("button", { type: "button", class: "note-delete", title: "Delete its hand counts", "aria-label": `Delete the hand counts on ${row.text}`, onclick: () => deleteCounts(row) }, h("span", { "aria-hidden": "true" }, "×")),
              );
            }),
          ),
        ),
      ),
    );
    const gradedBox = h("input", { type: "checkbox", id: "data-progress-graded", checked: progress.graded && !level, disabled: level });
    gradedBox.addEventListener("change", () => {
      toggleGraded();
      document.getElementById("data-progress-graded")?.focus();
    });
    return h(
      "div",
      { class: "progress-left" },
      h("h2", { class: "label" }, "Folder ", keyCaps("data-prev-task"), " ", keyCaps("data-next-task")),
      folderSelect,
      h("h2", { class: "label" }, "Lines ", keyCaps("data-progress-mode")),
      h("div", { class: "progress-modes", role: "group", "aria-label": "Lines" }, modeButton("criterion", `By ${words().short}`), modeButton("level", "By level")),
      tree,
      h("p", { class: "muted small progress-note" }, keyed(`Click a ${words().short}, then {key:data-progress-delete} to delete its hand counts.`)),
      h("label", { class: "progress-tick progress-graded" }, gradedBox, " Include graded work ", keyCaps("data-progress-graded")),
      checkList(m.folder),
    );
  }

  // ⌫: delete the picked line's hand counts (an old wording, say).
  function deletePicked() {
    if (mode !== "progress") return cantDo("Nothing to delete here. In the Progress view ({key:data-progress-mode}), click a line first.");
    const m = progressModel();
    if (!m) return cantDo("No class checks in this period, so there’s nothing to delete.");
    const key = pinnedKey();
    const row = m.fp.rows.find((r) => r.key === key);
    if (!row) return cantDo(`Click a ${words().short} in the list on the left first, then press {key:data-progress-delete}.`);
    if (!row.checked) return cantDo("This line is graded work only, so it has no hand counts to delete. Press {key:data-progress-graded} to leave graded work out.");
    return deleteCounts(row);
  }
  async function deleteCounts(row) {
    const folder = currentFolder();
    const days = row.counts.filter(Boolean).length;
    const ok = await confirmAction({
      title: `Delete the hand counts on “${row.text}”?`,
      message: `${classLabel(data.classes.find((k) => k.id === classId))} · ${unitName(folder.unit)} · ${period().label} · ${days} class ${days === 1 ? "check" : "checks"}. They leave this graph, the class overview and the folder’s cover. The ${words().short} itself and other ${words().shorts}’ counts stay. Undo brings them back.`,
      confirmLabel: "Delete",
    });
    if (!ok) return;
    await deleteTargetCounts(folder.checks.map((c) => c.id), row.key);
    announce("Deleted the hand counts.");
  }

  // The folder's class checks, newest first, each with a × to take it off
  // the graph for good (an old try-out, say).
  function checkList(folder) {
    const dates = [...new Set(folder.checks.map((c) => c.date))].sort().reverse();
    return [
      h("h2", { class: "label" }, "Class checks"),
      h(
        "ul",
        { class: "plain-list progress-checks", "aria-label": "Class checks" },
        dates.map((date) =>
          h(
            "li",
            {},
            h("span", { class: "num" }, formatWithWeekday(date)),
            h("button", { type: "button", class: "note-delete", title: "Delete", "aria-label": `Delete the class check on ${formatShort(date)}`, onclick: () => deleteChecks(folder, [date]) }, h("span", { "aria-hidden": "true" }, "×")),
          ),
        ),
      ),
      dates.length > 1 ? h("button", { type: "button", class: "small-button", onclick: () => deleteChecks(folder, dates) }, `Delete all ${dates.length}…`) : null,
    ];
  }
  async function deleteChecks(folder, dates) {
    const what = dates.length === 1 ? `the class check on ${formatShort(dates[0])}` : `${dates.length} class checks`;
    const ok = await confirmAction({
      title: `Delete ${what}?`,
      message: `${classLabel(data.classes.find((k) => k.id === classId))} · ${unitName(folder.unit)}${dates.length > 1 ? ` · ${period().label}` : ""}. The hand counts leave this graph, the class overview and the folder’s cover. Undo brings them back.`,
      confirmLabel: "Delete",
    });
    if (!ok) return;
    await deleteClassChecks(folder.checks.filter((c) => dates.includes(c.date)).map((c) => c.id));
    announce(`Deleted ${what}.`);
  }

  function renderProgress(klass) {
    const m = progressModel();
    if (!m) {
      fill(
        main,
        h("div", { class: "page-heading" }, h("div", {}, h("h1", {}, classLabel(klass)), h("p", { class: "muted small" }, [period().label, "Progress"].join(" · "), overviewLink()))),
        h("p", { class: "muted" }, keyed("No class checks in this period. Take one in Teach with {key:teach-class-check}, or choose a longer period.")),
      );
      return;
    }
    const days = m.fp.dates;
    const head = h(
      "div",
      { class: "page-heading" },
      h(
        "div",
        {},
        h("h1", {}, unitName(m.folder.unit)),
        h(
          "p",
          { class: "muted small" },
          [classLabel(klass), period().label, "Progress", `${days.length} class ${days.length === 1 ? "check" : "checks"}, ${days.length > 1 ? `${formatShort(days[0])}–${formatShort(days[days.length - 1])}` : formatShort(days[0])}`].join(" · "),
          overviewLink(),
        ),
      ),
    );
    const level = m.st.mode === "level";
    if (!m.fp.rows.length) {
      fill(main, head, h("p", { class: "muted" }, `This folder has no ${words().shorts}. Add them under Learning goals on its cover in Plans.`));
      return;
    }
    if (!m.series.some((s) => s.points.some((p) => p !== null) || s.marks.length)) {
      fill(main, head, h("p", { class: "muted" }, "No hands were counted in these class checks."));
      return;
    }
    const pinned = pinnedKey();
    const summary = level
      ? `Got it, Almost and Not yet over ${days.length} class checks on ${m.shown.length} ${m.shown.length === 1 ? words().short : words().shorts}.`
      : `Got it % over ${days.length} class checks: ` + m.series.map((s) => {
          const ps = s.points.filter((p) => p !== null);
          return ps.length ? `${s.short}, ${s.name}: ${pct(ps[0])} to ${pct(ps[ps.length - 1])}` : `${s.short}, ${s.name}: graded work only`;
        }).join("; ") + ".";
    const keyEntry = (s) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: "progress-key-entry", "data-series": s.key, "aria-pressed": String(s.key === pinned), title: "Click to keep this line highlighted" },
          h("span", { class: "progress-swatch", "aria-hidden": "true" }),
          level ? s.name : [h("strong", {}, s.short), ` ${s.name}`],
        ),
      );
    const marks = m.series.some((s) => s.marks.length);
    fill(
      main,
      head,
      h("div", { class: "progress-wrap" }, progressChart({ dates: m.dates, series: m.series, summary })),
      h(
        "ul",
        { class: "plain-list progress-key", "aria-label": "Lines" },
        m.series.map(keyEntry),
        marks ? h("li", { class: "small" }, "■ graded work (class average)") : null,
        level ? h("li", { class: "muted small" }, `${m.shown.length} ${m.shown.length === 1 ? words().short : words().shorts} added together`) : null,
      ),
      h(
        "p",
        { class: "muted small progress-note" },
        level
          ? `Each line: that answer’s share of the hands on all the ${words().shorts} together.`
          : `Got it %: the share of hands that said Got it. The dotted line is 50%. Click a line or its name to keep it highlighted.`,
        " Hand counts can be off: some students raise a hand twice or not at all.",
      ),
    );
    highlight(pinned);
  }

  // "What we did well" and "Where we're growing" (to show the class): the
  // folder's targets by their newest Got it %.
  function progressLists(m) {
    const { well, growing } = wellAndGrowing(m.shown);
    const level = m.st.mode === "level";
    const item = (x) => {
      const graded = !level && progress.graded ? m.graded(x.row).at(-1) : null;
      const moved = x.checks < 2 ? "one check" : x.now > x.first ? `up from ${pct(x.first)}` : x.now < x.first ? `down from ${pct(x.first)}` : "same as the first check";
      return h(
        "li",
        { "data-series": level ? null : x.row.key },
        h("span", {}, x.row.text),
        h("span", { class: "num progress-pc" }, pct(x.now)),
        h("span", { class: "muted small progress-why" }, moved, graded ? ` · graded work ${pct(graded.percent)}` : ""),
      );
    };
    const list = (title, xs, none) =>
      h("section", { class: "progress-list", "aria-label": title }, h("h2", { class: "label" }, title), xs.length ? h("ul", { class: "plain-list" }, xs.map(item)) : h("p", { class: "muted small" }, none));
    return h(
      "div",
      { class: "progress-lists" },
      list("What we did well", well, `None at ${DID_WELL}% yet.`),
      list("Where we’re growing", growing, `None under ${LOW_GOT}%.`),
      h("p", { class: "muted small progress-note" }, `From the newest check on each ${words().short}. Did well: ${DID_WELL}% or more said Got it. Growing: under ${LOW_GOT}%.`),
    );
  }

  // ── Main: one student ────────────────────

  const scoreText = (r) => {
    if (r.status === "missing") return "Missing";
    if (r.status === "absent") return "Absent";
    if (r.percent !== null) return `${Math.round(r.points * 10) / 10}/${r.max} · ${pct(r.percent)}${star(r)}`;
    return r.started ? "Partly scored" : "Not graded";
  };
  const flagsOf = (r) => data.flags.filter((f) => r.sub?.flags?.includes(f.id));
  const when = (r) => (r.task.date ? formatShort(r.task.date) : "no date");
  const taskLink = (task) => h("button", { type: "button", class: "link-button", onclick: () => openTask(task.key) }, itemName(task.item));
  const section = (title, ...content) => h("section", { class: "data-section", "aria-label": title }, h("h2", { class: "label" }, title), ...content);
  // " · Class overview" after a heading's details (left out of printouts).
  const overviewLink = () => h("span", { class: "data-overview-link" }, " · ", h("button", { type: "button", class: "link-button", onclick: () => select(null) }, "Class overview"));

  // Rows of labeled bars: [{ label, detail, percent (bar length), text }].
  const bars = (rows, name, extraClass = "") =>
    h(
      "ul",
      { class: `plain-list standard-bars ${extraClass}`.trim(), "aria-label": name },
      rows.map(({ label, detail, percent, text }) =>
        h(
          "li",
          { class: "standard-bar" },
          h("span", { class: "standard-bar-label", title: detail ? `${label} ${detail}` : null }, h("strong", {}, label), detail ? h("span", { class: "muted small" }, ` ${detail}`) : null),
          h("span", { class: "bar-track", "aria-hidden": "true" }, h("span", { class: "bar-fill", style: `width: ${Math.max(0, Math.min(100, percent ?? 0))}%` })),
          h("span", { class: "num small" }, text),
        ),
      ),
    );

  function renderStudent(st) {
    const klass = data.classes.find((k) => k.id === classId);
    const results = resultsOf(st.id); // oldest first
    const graded = results.filter((r) => r.percent !== null).length;
    const mine = overall(results);
    const missing = results.filter((r) => r.status === "missing");
    const absent = results.filter((r) => r.status === "absent");
    const noted = [...results].reverse().filter((r) => flagsOf(r).length || r.sub?.note?.trim());
    const { standards, targets } = standardScores(data, results);

    const piecesText = (percent, pieces) => `${pct(percent)} · ${pieces} ${pieces === 1 ? "piece" : "pieces"}`;

    fill(
      main,
      h(
        "div",
        { class: "page-heading" },
        h(
          "div",
          {},
          h("h1", {}, st.name),
          h("p", { class: "muted small" }, [classLabel(klass), period().label].join(" · "), overviewLink()),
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
                      h("td", {}, taskLink(r.task)),
                      h("td", { class: "num", title: adjustNote(r) }, scoreText(r)),
                      h("td", {}, flagsOf(r).map((f) => [flagMark(f), h("span", { class: "visually-hidden" }, ` ${f.name}`)])),
                    ),
                  ),
                ),
              ),
            ]
          : h("p", { class: "muted" }, "No graded work in this period."),
      ),
      data.categories.list.length
        ? section(
            "By gradebook category",
            results.length
              ? bars(
                  categoryScores(results, data.categories).map((c) => ({ label: c.name, detail: "", percent: c.percent, text: piecesText(c.percent, c.pieces) })),
                  "By gradebook category",
                )
              : h("p", { class: "muted" }, "No graded work in this period."),
          )
        : null,
      section(
        "By standard",
        standards.length || targets.length
          ? [
              standards.length
                ? bars(standards.map(({ standard, percent, pieces }) => ({ label: standard.code, detail: standard.text, percent, text: piecesText(percent, pieces) })), "Standards")
                : null,
              targets.length
                ? [h("h3", { class: "label" }, words().Many), bars(targets.map(({ target, percent, pieces }) => ({ label: target.text, detail: "", percent, text: piecesText(percent, pieces) })), words().Many)]
                : null,
            ]
          : h(
              "p",
              { class: "muted small" },
              `Nothing yet. Scores count toward a standard when the classwork (or a rubric criterion’s ${words().one}) is linked to it in Plans.`,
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

  // ── Main: one piece of classwork ─────────

  // How the class's scores spread out. A quick scale with up to 11 levels
  // gets a bar per level; anything else gets percent bands (90–100, 80–89,
  // 70–79, 60–69, under 60). Bar length = share of the scored students.
  function spreadRows(scoring, scored) {
    const share = (n) => (scored.length ? (n / scored.length) * 100 : 0);
    const count = (n) => `${n} ${n === 1 ? "student" : "students"}`;
    if (scoring.kind === "quick" && scoring.levels.length <= 11) {
      return [...scoring.levels]
        .sort((a, b) => b.value - a.value)
        .map((l) => {
          const n = scored.filter((r) => r.sub?.scores?.quick === l.value).length;
          const word = l.label && l.label !== String(l.value) ? l.label : "";
          return { label: String(l.value), detail: word, percent: share(n), text: count(n) };
        });
    }
    const bands = [
      ["90–100%", 90, Infinity],
      ["80–89%", 80, 90],
      ["70–79%", 70, 80],
      ["60–69%", 60, 70],
      ["Under 60%", -Infinity, 60],
    ];
    return bands.map(([label, low, high]) => {
      const n = scored.filter((r) => Math.round(r.percent) >= low && Math.round(r.percent) < high).length;
      return { label, detail: "", percent: share(n), text: count(n) };
    });
  }

  // Each rubric criterion's average level, in the rubric's order.
  function criterionRows(scoring, results) {
    const top = Math.max(0, ...scoring.levels.map((l) => l.value));
    return scoring.criteria.map((c) => {
      const levels = results.filter((r) => !r.status).map((r) => r.sub?.scores?.[c.id]).filter((v) => typeof v === "number");
      const avg = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : null;
      return {
        label: c.name || "Criterion",
        detail: "",
        percent: avg !== null && top ? (avg / top) * 100 : 0,
        text: avg === null ? "not scored yet" : `${Math.round(avg * 10) / 10}/${top} · ${levels.length} scored`,
      };
    });
  }

  // An assessment scored by question: the share of the points the class
  // earned, for each question and for groups of questions (a content area,
  // a level of thinking). Only students with a score on a question count
  // toward it (missing and absent don't).
  function earned(questions, results) {
    let got = 0;
    let of = 0;
    const counted = results.filter((r) => !r.status);
    for (const c of questions) {
      for (const r of counted) {
        const v = r.sub?.scores?.[c.id];
        if (typeof v !== "number") continue;
        got += v;
        of += c.max;
      }
    }
    return of ? (got / of) * 100 : null;
  }
  const round1 = (n) => Math.round(n * 10) / 10;

  function questionRows(scoring, results) {
    const rows = scoring.criteria.map((c, i) => {
      const got = results.filter((r) => !r.status).map((r) => r.sub?.scores?.[c.id]).filter((v) => typeof v === "number");
      const avg = got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
      const share = avg !== null && c.max ? (avg / c.max) * 100 : null;
      return {
        n: i + 1,
        share,
        label: `${i + 1}.`,
        detail: questionLine(c.question) || "(no question text)",
        percent: share ?? 0,
        text: avg === null ? "not scored yet" : `${pct(share)} · avg ${round1(avg)}/${round1(c.max)}`,
      };
    });
    // Most missed first; questions nobody has a score on go last.
    if (questionOrder === "missed") rows.sort((a, b) => (a.share ?? Infinity) - (b.share ?? Infinity) || a.n - b.n);
    return rows;
  }

  // Groups of questions as bars: [{ label, questions }] → rows, empty groups left out.
  function groupRows(groups, scoring, results) {
    const numberOf = new Map(scoring.criteria.map((c, i) => [c.id, i + 1]));
    return groups
      .filter((g) => g.questions.length)
      .map((g) => {
        const share = earned(g.questions, results);
        const n = g.questions.length;
        return {
          label: g.label,
          detail: g.showNumbers ? `${n === 1 ? "question" : "questions"} ${g.questions.map((c) => numberOf.get(c.id)).join(", ")}` : "",
          percent: share ?? 0,
          text: `${share === null ? "not scored yet" : pct(share)} · ${n} ${n === 1 ? "question" : "questions"}`,
        };
      });
  }

  // By content area and by level of thinking: only when some question has one.
  function questionSections(task, scoring, results) {
    const qs = scoring.criteria;
    const areas = blueprintAreas(task.item);
    const inArea = (c) => areas.some((a) => a.id === c.question.areaId);
    const byArea = qs.some(inArea)
      ? groupRows(
          [
            ...areas.map((a) => ({ label: a.name || "Untitled content area", questions: qs.filter((c) => c.question.areaId === a.id), showNumbers: true })),
            { label: "No content area", questions: qs.filter((c) => !inArea(c)), showNumbers: true },
          ],
          scoring,
          results,
        )
      : null;
    const hasLevel = (c) => THINKING.some((t) => t.id === c.question.level);
    const byLevel = qs.some(hasLevel)
      ? groupRows(
          [
            ...THINKING.map((t) => ({ label: t.label, questions: qs.filter((c) => c.question.level === t.id), showNumbers: false })),
            { label: "No level", questions: qs.filter((c) => !hasLevel(c)), showNumbers: false },
          ],
          scoring,
          results,
        )
      : null;
    const orderButton = (id, label) =>
      h("button", { type: "button", "aria-pressed": String(questionOrder === id), onclick: () => setQuestionOrder(id) }, label);
    return [
      section(
        "By question",
        qs.length
          ? [
              h("div", { class: "data-order small", role: "group", "aria-label": "Order" }, h("span", { class: "muted" }, "Order:"), orderButton("written", "As written"), orderButton("missed", "Most missed first"), keyed(" {key:data-question-order}")),
              bars(questionRows(scoring, results), "Questions", "is-wide-text"),
            ]
          : h("p", { class: "muted small" }, "No questions written yet."),
      ),
      byArea ? section("By content area", bars(byArea, "Content areas", "is-wide-text")) : null,
      byLevel ? section("By level of thinking", bars(byLevel, "Levels of thinking", "is-wide-text")) : null,
    ];
  }

  function setQuestionOrder(next) {
    questionOrder = next;
    try {
      localStorage.setItem("dataQuestionOrder", next);
    } catch {
      // not remembered
    }
    renderMain();
  }

  // {key:data-question-order}: As written ⇄ Most missed first.
  function toggleQuestionOrder() {
    const task = mode === "assignment" ? currentTask() : null;
    if (!task || itemScoring(task.item, data.targets).kind !== "questions") {
      cantDo("Question order is for an assessment scored by question, in the Assignment view. {key:data-view} switches views; {key:data-prev-task} {key:data-next-task} flip classwork.");
      return;
    }
    setQuestionOrder(questionOrder === "missed" ? "written" : "missed");
    announce(questionOrder === "missed" ? "Most missed first" : "As written");
  }

  function renderAssignment(klass) {
    const task = currentTask();
    if (!students.length || !task) {
      fill(
        main,
        h("div", { class: "page-heading" }, h("div", {}, h("h1", {}, classLabel(klass)), h("p", { class: "muted small" }, [period().label, "Assignment view"].join(" · "), overviewLink()))),
        h("p", { class: "muted" }, !students.length ? "This class has no students yet." : "No graded work in this period yet."),
      );
      return;
    }
    const scoring = itemScoring(task.item, data.targets);
    const rubric = scoring.kind === "rubric";
    const byQuestion = scoring.kind === "questions";
    const results = students.map((s) => grid.get(s.id).get(task.key));
    const scored = results.filter((r) => r.percent !== null);
    const missing = results.filter((r) => r.status === "missing");
    const absent = results.filter((r) => r.status === "absent");
    const waiting = results.length - scored.length - missing.length - absent.length;
    const i = tasks.indexOf(task);
    const nameOf = (r) => students.find((s) => s.id === r.studentId);

    fill(
      main,
      h(
        "div",
        { class: "page-heading" },
        h(
          "div",
          {},
          h("h1", {}, itemName(task.item)),
          h(
            "p",
            { class: "muted small" },
            [classLabel(klass), task.date ? `due ${formatShort(task.date)}` : "no date", task.unit ? task.unit.title || "Untitled folder" : null, `${i + 1} of ${tasks.length} in ${period().label}`]
              .filter(Boolean)
              .join(" · "),
            overviewLink(),
          ),
        ),
      ),
      h(
        "p",
        { class: "data-summary" },
        "Class average ",
        h("strong", { class: "num" }, pct(taskAverage(results))),
        ` · ${scored.length} of ${results.length} scored`,
        missing.length ? ` · ${missing.length} missing` : "",
        absent.length ? ` · ${absent.length} absent` : "",
        waiting ? ` · ${waiting} not graded yet` : "",
        curveFor(task.item, task.classId) ? ` · ${curveWords(curveFor(task.item, task.classId))}` : "",
      ),
      section("Spread of scores", scored.length ? bars(spreadRows(scoring, scored), "Spread of scores") : h("p", { class: "muted small" }, "No one is fully scored yet.")),
      rubric ? section("By criterion", bars(criterionRows(scoring, results), "Criteria")) : null,
      byQuestion ? questionSections(task, scoring, results) : null,
      isStudentView()
        ? null
        : section(
            "Missing and absent",
            missing.length || absent.length
              ? h(
                  "ul",
                  { class: "plain-list data-missing" },
                  [...missing, ...absent].map((r) => h("li", {}, studentLink(nameOf(r)), " · ", h("strong", {}, r.status === "missing" ? "Missing" : "Absent"))),
                )
              : h("p", { class: "muted small" }, "No one is missing or absent."),
          ),
      isStudentView()
        ? null
        : section(
            "Every student",
            h(
              "table",
              { class: "data-table data-assignment-table", "aria-label": "Each student's score" },
              h(
                "thead",
                {},
                h(
                  "tr",
                  {},
                  h("th", { scope: "col" }, "Student"),
                  h("th", { scope: "col", class: "num" }, "Score"),
                  rubric ? scoring.criteria.map((c) => h("th", { scope: "col", class: "num" }, c.name || "Criterion")) : null,
                  byQuestion
                    ? scoring.criteria.map((c) =>
                        h("th", { scope: "col", class: "num", title: `${questionLine(c.question)} · ${round1(c.max)} ${c.max === 1 ? "point" : "points"}` }, h("span", { class: "visually-hidden" }, "Question "), c.short),
                      )
                    : null,
                  h("th", { scope: "col" }, "Flags"),
                ),
              ),
              h(
                "tbody",
                {},
                results.map((r) =>
                  h(
                    "tr",
                    { class: [r.status ? `is-${r.status}` : "", r.studentId === studentId ? "is-current" : ""].join(" ").trim() || null },
                    h("th", { scope: "row" }, studentLink(nameOf(r))),
                    h("td", { class: "num data-score", title: adjustNote(r) }, scoreText(r)),
                    rubric || byQuestion
                      ? scoring.criteria.map((c) => {
                          const v = r.status ? null : r.sub?.scores?.[c.id];
                          return h("td", { class: "num" }, typeof v === "number" ? String(v) : "·");
                        })
                      : null,
                    h("td", {}, flagsOf(r).map((f) => [flagMark(f), h("span", { class: "visually-hidden" }, ` ${f.name}`)])),
                  ),
                ),
              ),
            ),
          ),
    );
  }

  // ── Right panel ──────────────────────────

  function renderDetail() {
    if (mode === "progress") {
      const m = progressModel();
      showDetail(m ? progressLists(m) : h("p", { class: "muted" }, "No class checks in this period."));
      return;
    }
    if (isStudentView()) {
      showDetail(h("p", { class: "muted" }, "Student view: each student’s scores are hidden. Class averages still show."));
      return;
    }
    const st = mode === "class" ? null : currentStudent();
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
          mode === "assignment" && currentTask() ? [h("dt", {}, "This classwork"), h("dd", { class: "num" }, scoreText(grid.get(st.id).get(taskKey)))] : null,
        ),
      ),
    );
  }

  // ── Print ────────────────────────────────

  // Shift+P prints the view on screen (class overview, student, or
  // assignment): a light copy of the main area with menus and buttons
  // turned into plain text. The class overview prints sideways (landscape)
  // so more classwork fits across.
  function printView() {
    if (!data?.classes?.length) return cantDo("No classes yet. Add them on the Students tab.");
    const copy = main.cloneNode(true);
    for (const select of copy.querySelectorAll("select")) select.replaceWith(h("span", {}, select.selectedOptions[0]?.textContent ?? ""));
    for (const el of copy.querySelectorAll(".data-overview-link, .data-order")) el.remove();
    // Buttons become plain text, keeping what's inside (a classwork name and its date).
    for (const button of copy.querySelectorAll("button")) {
      const span = h("span", { class: button.classList.contains("data-task-link") ? "data-task-link" : null });
      span.append(...button.childNodes);
      button.replaceWith(span);
    }
    for (const el of copy.querySelectorAll(".chart-tip, .chart-hit")) el.remove();
    for (const el of copy.querySelectorAll("[tabindex]")) el.removeAttribute("tabindex");
    copy.removeAttribute("class");
    const sheet = h("div", { class: `print-area data-print is-${mode}` }, copy, h("p", { class: "data-print-foot" }, `Printed ${formatLong(todayIso())} · Bookended`));
    if (mode === "progress") {
      const m = progressModel();
      if (m) copy.append(progressLists(m));
    }
    const pageSize = mode === "class" || mode === "progress" ? h("style", {}, "@page { size: letter landscape; margin: 0.4in; }") : null;
    if (pageSize) document.head.append(pageSize);
    document.body.append(sheet);
    document.body.classList.add("printing");
    const done = () => {
      document.body.classList.remove("printing");
      sheet.remove();
      pageSize?.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000); // in case afterprint doesn't fire
  }

  // ── Export grades ────────────────────────

  // Curve the classwork in the Assignment view (Shift+C).
  async function openCurve() {
    const task = mode === "assignment" ? currentTask() : null;
    if (!task) {
      cantDo(mode === "assignment" ? "No graded work in this period to curve." : "Curves are set on one piece of classwork: press {key:data-view} for the Assignment view first.");
      return;
    }
    const klass = data.classes.find((k) => k.id === task.classId);
    const curve = await openCurveDialog({
      title: `${itemName(task.item)} · ${classLabel(klass)}`,
      results: students.map((s) => grid.get(s.id).get(task.key)),
      current: curveFor(task.item, task.classId),
      grading: data.grading,
    });
    if (curve === undefined) return;
    await saveCurve(task.itemId, task.classId, curve);
    announce(curve ? `Curve saved: ${curveWords(curve)}.` : "Curve removed.");
  }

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
    const hasCategories = data.categories.list.length > 0;
    if (!hasCategories && prefs.shape === "category") prefs.shape = "grid";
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
    const unitSelect = h("select", { "aria-label": "Folder" });
    const pickList = h("div", { class: "export-pick", role: "group", "aria-label": "Classwork to export" });
    const preview = h("p", { class: "small", role: "status" });
    const exportButton = h("button", { type: "button", class: "button-strong" }, "Export CSV");
    const cancel = h("button", { type: "button" }, "Cancel");

    const fieldset = (legend, ...content) => h("fieldset", { class: "export-fieldset" }, h("legend", { class: "label" }, legend), ...content);
    let scoresSet = null; // not used for categories (always percent)
    const dialog = h(
      "dialog",
      { class: "export-dialog", "aria-labelledby": "export-title" },
      h("h2", { id: "export-title" }, "Export grades"),
      fieldset("Classes", h("div", { class: "export-classes" }, classBoxes)),
      fieldset(
        "Which work",
        radio("export-which", "all", "All graded work in ", true, periodSelect),
        radio("export-which", "unit", "One folder: ", false, unitSelect),
        radio("export-which", "pick", "Pick classwork", false),
        pickList,
      ),
      scoresSet = fieldset(
        "Scores as",
        radio("export-scores", "points", "Points (e.g. 3, with an “Out of” row)", (prefs.scores ?? "points") === "points"),
        radio("export-scores", "percent", "Percent (e.g. 75)", prefs.scores === "percent"),
      ),
      fieldset(
        "Shape",
        radio("export-shape", "grid", "Grid: a row per student, a column per piece of work", (prefs.shape ?? "grid") === "grid"),
        radio("export-shape", "long", "Long list: a row per student per piece of work", prefs.shape === "long"),
        hasCategories ? radio("export-shape", "category", "By gradebook category: a row per student, a column per category (percent, each piece counting the same)", prefs.shape === "category") : null,
      ),
      h(
        "p",
        { class: "muted small" },
        data.grading.missing === "percent" ? `Missing work is ${data.grading.missingPercent}% (Setup → Grading) and absent is A` : "Missing work is M and absent is A",
        "; work not graded yet is blank. Students are listed by name. Curves and a minimum score, if you set them, are applied.",
      ),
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
          ? [...units.values()].sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "")).map((u) => h("option", { value: u.id, selected: u.id === keepUnit || null }, u.title || "Untitled folder"))
          : h("option", { value: "" }, "No folders with graded work"),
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
      scoresSet.disabled = value("export-shape") === "category";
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
      const { csv, students: n, pieces, categories } = buildGradebook(data, { classIds: ids, tasks: chosenTasks(), scores, shape });
      const name = ids.length === 1 ? classLabel(data.classes.find((k) => k.id === ids[0])) : "classes";
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "classes";
      downloadCsv(`grades-${slug}-${todayIso()}.csv`, csv);
      dialog.close();
      announce(
        shape === "category"
          ? `Exported ${categories} ${categories === 1 ? "category" : "categories"} (from ${pieces} ${pieces === 1 ? "piece" : "pieces"} of work) for ${n} ${n === 1 ? "student" : "students"}.`
          : `Exported ${pieces} ${pieces === 1 ? "piece" : "pieces"} of work for ${n} ${n === 1 ? "student" : "students"}.`,
      );
    });

    document.body.append(dialog);
    dialog.showModal();
    refresh();
    exportButton.focus();
  }

  whileConnected(main, "datachange", () => load().catch(() => {}));
  // Grading options (missing work, minimum) change the numbers too.
  whileConnected(main, "settingschange", (e) => ["grading", "categories", "all"].includes(e.detail?.name) && load().catch(() => {}));

  // Esc: in the Progress view it first lets go of a highlighted line.
  const overview = () => (mode === "progress" && pinnedKey() ? pin(pinnedKey()) : select(null));
  return { left, main, load, step, stepClass, stepTask, cycleView, printView, overview, openExport, openCurve, toggleProgressMode, toggleGraded, deletePicked, toggleQuestionOrder };
}

export const dataPage = {
  path: "data",
  title: "Data",
  glyph: "%",
  shortcut: "d",
  cheatSheet: [
    {
      title: "Export and print",
      rows: [
        { ids: ["data-export"], text: "Export grades (CSV for a gradebook)" },
        { ids: ["data-print"], text: "Print this view" },
        { ids: ["data-curve"], text: "Curve this classwork (Assignment view)" },
      ],
    },
    {
      title: "Assignment view",
      rows: [{ ids: ["data-question-order"], text: "By question: as written / most missed first (an assessment scored by question)" }],
    },
    {
      title: "Moving around",
      rows: [
        { ids: ["data-view"], text: "Class overview / Student / Assignment / Progress" },
        { ids: ["data-up", "data-down"], text: "Previous / next student" },
        { ids: ["data-prev-task", "data-next-task"], text: "Previous / next classwork (Assignment view) or folder (Progress view)" },
        { ids: ["data-prev-class", "data-next-class"], text: "Previous / next class" },
        { ids: ["data-overview"], text: "Back to the class overview (Progress view: let go of a highlighted line first)" },
      ],
    },
    {
      title: "Progress view",
      rows: [
        { ids: ["data-progress-mode"], text: "Lines by target / by level" },
        { ids: ["data-progress-graded"], text: "Include graded work" },
        { ids: ["data-progress-delete"], text: "Delete the hand counts on the line you clicked" },
      ],
    },
  ],
  actions: [
    { id: "data-export", key: "e", label: "Export grades…", description: "Export grades as a spreadsheet (CSV)", run: () => view?.openExport(), private: true },
    { id: "data-print", key: "Shift+P", label: "Print…", description: "Print the view on screen", run: () => view?.printView() },
    { id: "data-curve", key: "Shift+C", label: "Curve…", description: "Curve this classwork for this class", run: () => view?.openCurve(), private: true },
    { id: "data-view", key: "v", label: "Class / Student / Assignment / Progress", description: "Switch between the class overview, a student, one assignment, and progress", run: () => view?.cycleView() },
    { id: "data-question-order", key: "o", description: "By question: as written or most missed first", run: () => view?.toggleQuestionOrder(), toolbar: false },
    { id: "data-progress-mode", key: "l", description: "Progress: lines by target or by level", run: () => view?.toggleProgressMode(), toolbar: false },
    { id: "data-progress-graded", key: "i", description: "Progress: include graded work", run: () => view?.toggleGraded(), toolbar: false },
    { id: "data-progress-delete", key: "Backspace", description: "Progress: delete the hand counts on the line you clicked", run: () => view?.deletePicked(), toolbar: false },
    { id: "data-prev-task", key: "ArrowLeft", description: "Previous classwork", run: () => view?.stepTask(-1), toolbar: false },
    { id: "data-next-task", key: "ArrowRight", description: "Next classwork", run: () => view?.stepTask(1), toolbar: false },
    { id: "data-up", key: "ArrowUp", description: "Previous student", run: () => view?.step(-1), toolbar: false, private: true },
    { id: "data-down", key: "ArrowDown", description: "Next student", run: () => view?.step(1), toolbar: false, private: true },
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
