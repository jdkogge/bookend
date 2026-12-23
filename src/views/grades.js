// Grades: grade a piece of classwork for one class, student by student.
//
// Left panel:  everything there is to grade (graded classwork on each class
//              it's scheduled for), newest first, with how many are done.
// Main view:   the class roster as a grid: one row per student, one column
//              per rubric criterion (or one "Score" column for a quick scale).
// Right panel: the selected student: levels for each criterion with their
//              descriptions, missing/absent, total, and a note.
//
// Two views of the main area (V switches):
//   Roster: the grid. ↑/↓ student, ←/→ criterion.
//   Pages:  scanned pages (PDFs, photos) with a film strip; see
//           parts/pages-view.js. ←/→ page, ↑/↓ criterion, Enter names a page.
// Both: 0-9 set the level (then move on), ⌫ clear, M missing, A absent,
// N note, U add scans, Shift+↑/↓ previous/next classwork, F then 1-9
// toggles a flag (flags are set up in Settings → Flags).
// Without scans (e.g. projects graded in person) only the roster is used.

import { h, fill, keyCaps, keyed, keyText, whileConnected } from "../ui/dom.js";
import { keyFor } from "../ui/keyboard.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { createAutosave } from "../ui/autosave.js";
import { getAll, getSetting, setSetting, newId, write } from "../data/db.js";
import { beforeUndo } from "../data/undo.js";
import { classLabel } from "../data/classes.js";
import { itemName, unitName, typeLabel } from "../data/classwork.js";
import { sortLevels, slotLevels, describeScoring, levelWord } from "../data/rubrics.js";
import { questionLine, answerLine } from "../data/questions.js";
import { formatWithWeekday, todayIso } from "../data/dates.js";
import { listTasks, listAllSubmissions, itemScoring, scoreSlots, summarize, saveSubmission, saveSubmissions } from "../data/scores.js";
import { addScanFiles, removeScan, saveScan, formatSize, canRememberFiles } from "../data/scans.js";
import { confirmAction } from "../ui/confirm.js";
import { createPagesView } from "./parts/pages-view.js";
import { CLOUD_EXAMPLES } from "../ui/cloud-tip.js";
import { scanUsage, scanLimitBytes, estimateKeptSize } from "../data/storage-use.js";
import { openManageStorage } from "./parts/storage-dialog.js";
import { listFlags, markShape } from "../data/flags.js";
import { flagMark, flagMarks, flagKeys } from "../ui/flag-mark.js";

let view = null;

const STATUS_WORDS = { missing: "Missing", absent: "Absent" };
const NO_TASKS = "Nothing to grade yet. Give classwork a rubric or quick scale in Plans, and schedule it for a class.";

// Device preferences (this computer only).
const pref = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const setPref = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not remembered; still works for now
  }
};

function createView(showDetail) {
  const left = h("div", {});
  const main = h("div", { class: "grades" });

  // Everything loaded from the database.
  let tasks = [];
  let classes = [];
  let studentsByClass = new Map();
  let allSubs = [];
  let targets = [];
  let classFilter = ""; // "" = all classes
  let flags = []; // the teacher's flags, in order (F 1, F 2...)

  // The open task and where we are in it.
  let task = null;
  let scoring = null;
  let slots = [];
  let students = [];
  let subs = new Map(); // studentId -> submission
  let row = 0; // the current student (in Pages: the current page's student, or -1)
  let col = 0;
  let flagFilter = ""; // show: "" everyone, "any" flagged students, or one flag's id
  let flagArmed = false; // F was pressed: the next number picks a flag

  const flagsOf = (studentId) => flags.filter((f) => subs.get(studentId)?.flags?.includes(f.id));
  // "No work yet": this classwork has scans, but none of the pages is named
  // for the student, and they have no grade or status. Not saved: it goes
  // away when a page is named for them, or they're graded or marked.
  const noWorkYet = (studentId, sum) => Boolean(scan?.pages.length) && !pagesView.pageCountFor(studentId) && !sum.status && !sum.scored;

  const isShown = (studentId) =>
    !flagFilter || (flagFilter === "any" ? flagsOf(studentId).length > 0 : Boolean(subs.get(studentId)?.flags?.includes(flagFilter)));

  // Scans.
  let scans = [];
  let scan = null; // the open task's scans, if any
  let mode = "roster"; // "roster" or "pages"
  // Full screen button at the right end of the page line, outside the
  // work; in full screen it leaves (✕). It has a spoken name and a tooltip.
  const focusButton = h("button", { type: "button", class: "small-button focus-button", onclick: () => toggleFocus() });
  const renderFocusButton = () => {
    const label = focus ? `Exit full screen (${keyText("grades-escape")})` : `Full screen (${keyText("grades-focus")})`;
    focusButton.setAttribute("aria-label", label);
    focusButton.title = label;
    fill(focusButton, h("span", { "aria-hidden": "true" }, focus ? "✕" : "⤢"));
  };
  const pagesView = createPagesView({
    barEnd: focusButton,
    onSave: saveScanChange,
    onCurrentChange: pageChanged,
    flagsFor: flagsOf,
    showPage: (page) => !flagFilter || Boolean(page.studentId && isShown(page.studentId)),
  });
  // Done / missing / average... as label-value pairs in two columns.
  const progressLine = h("dl", { class: "grade-progress small", "aria-label": "Progress" });
  const stat = (label, value) => [h("dt", {}, label), h("dd", { class: "num" }, value)];
  // "Mark missing…" sits with the tools, not in the progress grid.
  const markMissingSlot = h("span", { class: "mark-missing-slot" });
  // Messages ("Name this page first") while the toolbar is hidden. Screen
  // readers still hear them from the toolbar's own status area.
  const message = h("span", { class: "grade-message small", "aria-hidden": "true" });
  const pagesMode = () => mode === "pages" && Boolean(scan?.pages.length);

  // Full screen (Shift+F, in Pages): the page fills the screen on dark gray;
  // only the page line and a thin bar (student, criterion, score) stay.
  // All grading keys still work. Esc or Shift+F leaves.
  let focus = false;
  const focusBar = h("div", { class: "focus-bar small" });
  renderFocusButton();

  // Our own saves shouldn't trigger a reload; Undo's should.
  let inFlight = 0;
  let chain = Promise.resolve();

  // ── Loading ──────────────────────────────

  async function load() {
    const [t, c, s, subsAll, tg, savedTask, savedClass, sc, fl] = await Promise.all([
      listTasks(),
      getAll("classes"),
      getAll("students"),
      listAllSubmissions(),
      getAll("targets"),
      getSetting("gradesTask"),
      getSetting("gradesClass", ""),
      getAll("scans"),
      listFlags(),
    ]);
    scans = sc;
    flags = fl;
    if (flagFilter && flagFilter !== "any" && !flags.some((f) => f.id === flagFilter)) flagFilter = "";
    tasks = t;
    classes = c.sort((a, b) => classLabel(a).localeCompare(classLabel(b)));
    studentsByClass = new Map();
    for (const st of s.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!studentsByClass.has(st.classId)) studentsByClass.set(st.classId, []);
      studentsByClass.get(st.classId).push(st);
    }
    allSubs = subsAll;
    targets = tg;
    classFilter = classes.some((k) => k.id === savedClass) ? savedClass : "";
    const keep = task?.key ?? savedTask;
    // After Undo, show the saved note (unless it's being typed in right now).
    if (document.activeElement !== noteBox) noteStudent = null;
    const keepStudent = students[row]?.id;
    openTask(tasks.find((x) => x.key === keep) ?? null, { studentId: keepStudent, keepCol: true, remember: false });
  }

  let reloadTimer = null;
  function reloadSoon() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => load().catch(() => {}), 30);
  }

  // ── Tasks (left panel) ───────────────────

  const classOf = (id) => classes.find((k) => k.id === id);
  const visibleTasks = () => sortTasks(tasks.filter((t) => classOf(t.classId) && (!classFilter || t.classId === classFilter)));

  function sortTasks(list) {
    // Newest first; classwork with no date (not scheduled) last.
    return [...list].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || classLabel(classOf(a.classId)).localeCompare(classLabel(classOf(b.classId))));
  }

  function progressOf(t) {
    const roster = studentsByClass.get(t.classId) ?? [];
    const sc = itemScoring(t.item, targets);
    const mine = allSubs.filter((s) => s.itemId === t.itemId && s.classId === t.classId);
    const done = roster.filter((st) => summarize(mine.find((s) => s.studentId === st.id), sc).done).length;
    return { done, of: roster.length };
  }

  function renderLeft() {
    const select = h(
      "select",
      { id: "grades-class", "aria-label": "Show classwork for" },
      h("option", { value: "" }, "All classes"),
      classes.map((k) => h("option", { value: k.id, selected: k.id === classFilter }, classLabel(k))),
    );
    select.addEventListener("change", () => {
      classFilter = select.value;
      setSetting("gradesClass", classFilter);
      renderLeft();
    });

    const today = todayIso();
    const list = visibleTasks();
    const ready = list.filter((t) => !t.date || t.date <= today);
    const coming = list.filter((t) => t.date && t.date > today).reverse(); // soonest first

    const taskButton = (t) => {
      const { done, of } = progressOf(t);
      const when = t.date ? formatWithWeekday(t.date) : "Not scheduled";
      return h(
        "li",
        {},
        h(
          "button",
          {
            type: "button",
            class: "list-item grade-task",
            "aria-pressed": String(t.key === task?.key),
            "data-key": t.key,
            onclick: () => openTask(t),
          },
          h("span", {}, itemName(t.item)),
          h("span", { class: "list-detail muted small" }, `${classLabel(classOf(t.classId))} · ${when} · `, h("span", { class: "num" }, `${done}/${of}`), " done"),
        ),
      );
    };

    fill(
      left,
      h("div", { class: "filter-row" }, select),
      !list.length
        ? h("p", { class: "muted small" }, "Nothing to grade yet. Graded classwork shows up here once it’s scheduled for a class (Plans → Schedule…).")
        : [
            h("h3", { class: "label" }, "Ready to grade"),
            ready.length ? h("ul", { class: "plain-list task-list", "aria-label": "Ready to grade" }, ready.map(taskButton)) : h("p", { class: "muted small" }, "Nothing yet."),
            coming.length ? [h("h3", { class: "label" }, "Coming up"), h("ul", { class: "plain-list task-list", "aria-label": "Coming up" }, coming.map(taskButton))] : null,
          ],
    );
  }

  // ── Opening a task ───────────────────────

  function openTask(t, { studentId = null, keepCol = false, remember = true } = {}) {
    flushNote();
    const switched = t?.key !== task?.key;
    task = t;
    if (remember) setSetting("gradesTask", t?.key ?? null);
    if (t) {
      scoring = itemScoring(t.item, targets);
      slots = scoreSlots(scoring);
      students = studentsByClass.get(t.classId) ?? [];
      subs = new Map(allSubs.filter((s) => s.itemId === t.itemId && s.classId === t.classId).map((s) => [s.studentId, s]));
      scan = scans.find((x) => x.itemId === t.itemId && x.classId === t.classId) ?? null;
      if (switched) mode = scan?.pages.length ? pref("gradesView", "pages") : "roster";
      if (scan) pagesView.show(scan, students);
      const found = students.findIndex((s) => s.id === studentId);
      row = found >= 0 ? found : switched ? 0 : Math.min(row, Math.max(0, students.length - 1));
      if (switched || !keepCol) col = 0;
      col = Math.min(col, Math.max(0, slots.length - 1));
    } else {
      scoring = null;
      slots = [];
      students = [];
      subs = new Map();
      row = 0;
      col = 0;
      scan = null;
    }
    if (switched) {
      noteStudent = null;
      flagFilter = "";
    }
    if (pagesMode()) row = studentIndexOf(pagesView.current());
    else keepRowShown();
    renderLeft();
    renderMain();
    renderDetail();
  }

  function stepTask(by) {
    const list = visibleTasks();
    if (!list.length) return cantDo(NO_TASKS);
    const i = list.findIndex((t) => t.key === task?.key);
    const next = list[Math.max(0, Math.min(list.length - 1, i === -1 ? 0 : i + by))];
    openTask(next);
    left.querySelector(`[data-key="${CSS.escape(next.key)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  // ── Main view: the grid ──────────────────

  // The levels a criterion can get (by question: 0 up to its points).
  const levels = (i = col) => slotLevels(scoring, slots[i]);
  const byQuestion = () => scoring?.kind === "questions";
  // "3 Meets", or just "7" in a simple range.
  const levelText = (value) => [String(value), levelWord(levels().find((l) => l.value === value))].filter(Boolean).join(" ");

  function renderMain() {
    // In Pages the toolbar row is hidden for room (its buttons are in the
    // right panel, the header line, and under the film strip).
    const showingPages = Boolean(task && students.length && pagesMode());
    document.body.dataset.gradesView = showingPages ? "pages" : "roster";
    if (focus && !showingPages) return setFocus(false); // full screen is for Pages only
    if (!showingPages) {
      main.style.height = "";
      main.classList.remove("is-pages");
    }
    if (!task) {
      fill(
        main,
        h("h1", { class: "visually-hidden" }, "Grades"),
        h("p", { class: "muted" }, tasks.length ? "Choose classwork on the left to grade it." : "Nothing to grade yet."),
        h(
          "p",
          { class: "muted small" },
          "Graded classwork (anything with a rubric or quick scale) appears on the left once it’s scheduled for a class.",
        ),
      );
      return;
    }
    const klass = classOf(task.classId);
    const summaries = students.map((s) => summarize(subs.get(s.id), scoring));
    const done = summaries.filter((x) => x.done).length;
    const missing = summaries.filter((x) => x.status === "missing").length;
    const absent = summaries.filter((x) => x.status === "absent").length;
    const scored = summaries.filter((x) => !x.status && x.scored === x.of && x.of);
    const average = scored.length ? scored.reduce((sum, x) => sum + x.points, 0) / scored.length : null;

    const head = h(
      "div",
      { class: "page-heading" },
      h(
        "div",
        {},
        h("h1", {}, itemName(task.item)),
        h(
          "p",
          { class: "muted small" },
          [classLabel(klass), task.unit ? unitName(task.unit) : "No folder", typeLabel(task.item.type), task.date ? `Due ${formatWithWeekday(task.date)}` : "Not scheduled"].join(" · "),
        ),
        h("p", { class: "muted small" }, describeScoring(scoring)),
      ),
    );

    fill(
      progressLine,
      stat("Done", `${done} of ${students.length}`),
      average !== null ? stat("Average", `${round(average)} / ${summaries[0]?.max ?? 0}`) : null,
      missing ? stat("Missing", String(missing)) : null,
      absent ? stat("Absent", String(absent)) : null,
      scanProgress(),
    );
    renderMarkMissing();

    head.append(scanTools());
    const filterControl = flagFilterControl();

    if (!students.length) {
      main.classList.remove("is-pages");
      fill(main, head, h("p", { class: "muted" }, "This class has no students yet. Add them in the Students tab."));
      return;
    }

    // Pages: one short line on top, so the page itself gets the room.
    // (Every key is on the ? cheat sheet.)
    main.classList.toggle("is-pages", pagesMode());
    if (pagesMode()) {
      message.textContent = "";
      const typing = document.activeElement?.id === "page-student";
      // Header, one group to a corner:
      //   title · class · due            Pages | Roster  V
      //   progress grid, Mark missing…   filter, student box, full screen
      // Under the film strip: "Page 2 of 7 · Ana" left, scan details right.
      // In full screen the page line goes back above the page.
      if (focus) pagesView.placeBar();
      else fill(pagesView.pageBar);
      fill(
        main,
        h(
          "div",
          { class: "grade-head" },
          h(
            "div",
            { class: "grade-head-title" },
            h("h1", {}, itemName(task.item)),
            h("p", { class: "muted small" }, [classLabel(klass), task.date ? `due ${formatWithWeekday(task.date)}` : "not scheduled"].join(" · ")),
            message,
          ),
          h("div", { class: "grade-head-tools" }, viewSwitch()),
          h("div", { class: "grade-head-stats" }, progressLine),
          focus ? null : h("div", { class: "grade-head-find" }, flagFilterControl(), pagesView.nameArea, focusButton),
        ),
        pagesView.element,
        focus ? focusBar : scanFooter(),
      );
      if (typing) document.getElementById("page-student")?.focus();
      renderFocusBar();
      fitHeight();
      return;
    }

    const quick = scoring.kind === "quick";
    const table = h(
      "table",
      { class: "data-table grade-grid", "aria-label": "Grades" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, "Student"),
          slots.map((c, i) => h("th", { scope: "col", class: "num score-col", title: c.question ? `${c.short}. ${questionLine(c.question)} (${c.max} ${c.max === 1 ? "point" : "points"})` : c.name, "data-col": i }, quick ? "Score" : c.short ?? shortName(c.name, i))),
          h("th", { scope: "col", class: "num" }, "Total"),
          h("th", { scope: "col", class: "num" }, "%"),
          h("th", { scope: "col" }, "Status"),
          scan?.pages.length ? h("th", { scope: "col", class: "num" }, "Pages") : null,
          flags.length ? h("th", { scope: "col" }, "Flags") : null,
        ),
      ),
      h(
        "tbody",
        {},
        students.map((st, r) => {
          if (!isShown(st.id)) return null;
          const sub = subs.get(st.id);
          const sum = summaries[r];
          return h(
            "tr",
            { class: [r === row ? "is-current" : "", sum.status || noWorkYet(st.id, sum) ? "is-out" : ""].join(" ").trim() || null, "data-student": st.id },
            h("th", { scope: "row", class: "grade-student", onclick: () => moveTo(r, col) }, r === row ? h("span", { "aria-hidden": "true" }, "▸ ") : null, st.name),
            slots.map((c, i) => {
              const v = sub?.scores?.[c.id];
              const active = r === row && i === col;
              return h(
                "td",
                {
                  class: ["num", "score-cell", active ? "is-active" : ""].join(" ").trim(),
                  "aria-current": active ? "true" : null,
                  onclick: () => moveTo(r, i),
                },
                typeof v === "number" ? (quick ? levelText(v) : String(v)) : h("span", { class: "muted", "aria-label": "not scored" }, "·"),
              );
            }),
            h("td", { class: "num" }, sum.scored ? `${round(sum.points)}/${sum.max}` : ""),
            h("td", { class: "num" }, !sum.status && sum.scored && sum.scored === sum.of && sum.max ? `${Math.round((sum.points / sum.max) * 100)}%` : ""),
            h("td", { class: "status-cell" }, sum.status ? STATUS_WORDS[sum.status] : sum.done ? "✓" : noWorkYet(st.id, sum) ? h("span", { class: "muted" }, "No work yet") : ""),
            scan?.pages.length
              ? h(
                  "td",
                  { class: "num" },
                  pagesView.pageCountFor(st.id)
                    ? h("button", { type: "button", class: "link-button", "aria-label": `Show ${st.name}’s pages`, onclick: () => showStudentPages(st.id) }, String(pagesView.pageCountFor(st.id)))
                    : h("span", { class: "muted" }, "0"),
                )
              : null,
            flags.length ? h("td", { class: "flag-cell" }, flagMarks(flagsOf(st.id))) : null,
          );
        }),
      ),
    );
    const shownCount = students.filter((st) => isShown(st.id)).length;

    // Two short lines: moving and scoring, then the student's status and note.
    const hint = h(
      "div",
      { class: "muted small grade-keys" },
      h(
        "p",
        {},
        keyCaps("ArrowUp"), keyCaps("ArrowDown"), " student",
        quick ? null : [" · ", keyCaps("ArrowLeft"), keyCaps("ArrowRight"), byQuestion() ? " question" : " criterion"],
        " · ", levelHint(),
      ),
      h(
        "p",
        {},
        keyCaps(keyFor("grades-missing")), " missing · ", keyCaps(keyFor("grades-absent")), " absent · ", keyCaps(keyFor("grades-note")), " note",
      ),
    );

    fill(
      main,
      // Title on top; under it progress and keys on the left, the flag
      // filter on the right, both sitting on the same bottom line.
      h(
        "div",
        { class: "roster-top" },
        head,
        h("div", { class: "roster-info" }, progressLine, hint),
        h("div", { class: "flag-filter-row" }, filterControl, filterControl && flagFilter ? h("span", { class: "muted small" }, `Showing ${shownCount} of ${students.length}`) : null),
      ),
      shownCount ? h("div", { class: "grade-grid-wrap" }, table) : h("p", { class: "muted" }, "No students match. Choose “Filter by flag…” to see the whole class."),
    );
    main.querySelector("tr.is-current")?.scrollIntoView({ block: "nearest" });
  }

  const levelHint = () => [
    h("kbd", {}, levels().length ? `${levels()[levels().length - 1].value}–${levels()[0].value}` : "0–9"), byQuestion() ? " points" : " level",
    " · ", keyCaps(keyFor("grades-full")), byQuestion() ? " full points" : " top level",
    " · ", keyCaps(keyFor("grades-clear")), " clear",
    flags.length ? [" · ", keyCaps(keyFor("grades-flag")), " flag"] : null,
  ];

  // Column headings: the criterion's first words, so the grid stays narrow.
  function shortName(name, i) {
    const words = String(name || `Criterion ${i + 1}`).split(/\s+/);
    const short = words.slice(0, 3).join(" ");
    return words.length > 3 ? `${short}…` : short;
  }

  const round = (n) => Math.round(n * 10) / 10;

  // ── Right panel: one student ─────────────

  let noteStudent = null; // whose note box is showing (kept while typing)
  let noteBox = null;
  let noteAutosave = null;
  const detailTop = h("div", {});
  const detail = h("div", { class: "grade-detail" }, detailTop);

  // The thin bar at the bottom of the full-screen view.
  function renderFocusBar() {
    if (!focus) return;
    const st = students[row];
    const sum = st ? summarize(subs.get(st.id), scoring) : null;
    const slot = slots[col];
    const value = st && slot ? subs.get(st.id)?.scores?.[slot.id] : undefined;
    fill(
      focusBar,
      h("strong", {}, st ? st.name : "Page not named yet"),
      st && slot
        ? h("span", {}, scoring.kind === "quick" ? "Score" : slot.name, ": ", typeof value === "number" ? h("span", { class: "num" }, levelText(value)) : h("span", { class: "focus-dim" }, "not scored"))
        : null,
      sum ? h("span", { class: "num" }, sum.status ? STATUS_WORDS[sum.status] : sum.scored ? `Total ${round(sum.points)} / ${sum.max}` : "") : null,
      h("span", { class: "focus-dim focus-leave" }, keyed("{key:grades-escape} leaves full screen")),
    );
  }

  function toggleFocus() {
    if (!focus && !pagesMode()) {
      cantDo("Full screen is for grading from pages: add scans, then press {key:grades-view} for Pages.");
      return;
    }
    setFocus(!focus);
  }

  function setFocus(on) {
    if (on === focus) return;
    focus = on;
    renderFocusButton();
    document.body.classList.toggle("grades-focus", on);
    const root = document.documentElement;
    if (on) {
      // The real full screen where the browser allows it; otherwise the
      // page still fills the window.
      const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
      try {
        Promise.resolve(request?.call(root)).catch(() => {});
      } catch {
        // fine: fills the window instead
      }
      window.addEventListener("hashchange", () => setFocus(false), { once: true });
    } else if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    }
    renderMain();
    requestAnimationFrame(() => pagesView.redraw());
  }

  // Leaving the browser's full screen (its own Esc) leaves ours too.
  const onFullscreenChange = () => {
    if (!main.isConnected) {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      return;
    }
    if (!document.fullscreenElement && !document.webkitFullscreenElement) setFocus(false);
    else pagesView.redraw();
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  function renderDetail() {
    syncMarker();
    renderFocusBar();
    const st = students[row];
    if (task && pagesMode() && !st) {
      noteStudent = null;
      const page = pagesView.current();
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, page ? "Page not named yet" : "No page"),
          page ? h("p", { class: "small" }, "Press ", keyCaps("Enter"), " and type the student’s name, or ", keyCaps(keyFor("grades-same-student")), " for the same student as the page before.") : null,
          page ? h("p", { class: "muted small" }, "Blank page or not student work? Hide it with ", keyCaps(keyFor("grades-hide")), ".") : null,
        ),
      );
      return;
    }
    if (!task || !st) {
      noteStudent = null;
      showDetail(h("p", { class: "muted" }, task ? "No students in this class." : "Choose classwork to grade."));
      return;
    }
    const sub = subs.get(st.id);
    const sum = summarize(sub, scoring);
    const quick = scoring.kind === "quick";

    const statusButton = (status, keyId) =>
      h(
        "button",
        { type: "button", class: "small-button", "aria-pressed": String(sum.status === status), onclick: () => toggleStatus(status) },
        STATUS_WORDS[status], " ", keyCaps(keyFor(keyId)),
      );

    fill(
      detailTop,
      h("h3", { class: "summary-title" }, st.name),
      h("p", { class: "muted small" }, `Student ${row + 1} of ${students.length}`, pagesMode() ? ` · ${pagesView.pageCountFor(st.id)} ${pagesView.pageCountFor(st.id) === 1 ? "page" : "pages"}` : ""),
      h(
        "p",
        { class: "grade-total" },
        sum.status
          ? STATUS_WORDS[sum.status]
          : sum.scored
            ? h("span", { class: "num" }, `${round(sum.points)} / ${sum.max}`)
            : h("span", { class: "muted" }, noWorkYet(st.id, sum) ? "No work yet (no pages named)" : "Not scored yet"),
      ),
      h("div", { class: "button-row" }, statusButton("missing", "grades-missing"), statusButton("absent", "grades-absent")),
      flags.length
        ? h(
            "div",
            { class: "flag-buttons", role: "group", "aria-label": "Flags" },
            flags.map((f, i) =>
              h(
                "button",
                { type: "button", class: "small-button flag-button", "aria-pressed": String(Boolean(sub?.flags?.includes(f.id))), onclick: () => toggleFlag(i + 1) },
                flagMark(f), " ", h("span", { class: "flag-name" }, f.name), " ", flagKeys(i),
              ),
            ),
          )
        : null,
      byQuestion() ? questionList(sub) : slots.map((c, i) => {
        const v = sub?.scores?.[c.id];
        const chosen = levels(i).find((l) => l.value === v);
        return h(
          "section",
          { class: ["criterion-block", i === col ? "is-active" : ""].join(" ").trim(), "aria-label": quick ? "Score" : c.name },
          quick ? null : h("h4", { class: "criterion-name" }, c.name, Number(c.weight) !== 1 ? h("span", { class: "muted small" }, ` × ${c.weight}`) : null),
          levels(i).length > 11
            ? scoreBox(v)
            : h(
            "div",
            { class: "level-buttons" },
            levels(i).map((l) =>
              h(
                "button",
                {
                  type: "button",
                  class: "small-button level-button",
                  "aria-pressed": String(v === l.value),
                  title: (!quick && c.descriptors?.[l.value]) || l.label,
                  onclick: () => {
                    col = i;
                    setScore(l.value, { advance: false });
                  },
                },
                h("span", { class: "num" }, String(l.value)), levelWord(l) ? ` ${l.label}` : "",
              ),
            ),
          ),
          chosen && !quick && c.descriptors?.[chosen.value] ? h("p", { class: "small descriptor" }, c.descriptors[chosen.value]) : null,
        );
      }),
    );

    // By question on a small screen: keep the current question in sight.
    keepInPanel(detailTop.querySelector(".question-rows .is-active"));

    // The note box is only rebuilt when the student changes, so typing is never lost.
    if (noteStudent !== st.id) {
      noteAutosave?.flush();
      noteStudent = st.id;
      const record = () => current(st.id);
      noteBox = h("textarea", { id: "grade-note", rows: 4, class: "wide-input" });
      noteBox.value = sub?.note ?? "";
      noteAutosave = createAutosave(() => {
        const next = { ...record(), note: noteBox.value };
        subs.set(st.id, next);
        return save(next, "Edit");
      });
      noteBox.addEventListener("input", () => noteAutosave.changed());
      noteBox.addEventListener("change", () => noteAutosave.flush());
      fill(
        detail,
        detailTop,
        h("div", { class: "form-row grade-note" }, h("label", { for: "grade-note" }, "Note ", h("span", { class: "muted small" }, "(this work only) "), keyCaps(keyFor("grades-note"))), noteBox, noteAutosave.status),
      );
    }
    showDetail(detail);
  }

  function flushNote() {
    return noteAutosave?.flush();
  }

  // ── Changing grades ──────────────────────

  // The student's submission (a new, unsaved one if there's none yet).
  function current(studentId) {
    return (
      subs.get(studentId) ?? {
        id: newId(),
        itemId: task.itemId,
        classId: task.classId,
        studentId,
        status: null,
        scores: {},
        note: "",
      }
    );
  }

  // Saves run one after another, in the order made.
  function save(record, label) {
    inFlight++;
    const { item } = task;
    const sc = scoring;
    chain = chain
      .then(() => saveSubmission(record, { item, scoring: sc, label }))
      .catch(() => announce("Couldn’t save. Check the notice at the top of the page."))
      .finally(() => {
        inFlight--;
      });
    // Keep the shared list in step, for the progress counts on the left.
    allSubs = [...allSubs.filter((s) => s.id !== record.id), record];
    return chain;
  }

  function changed() {
    renderLeft();
    renderMain();
    renderDetail();
  }

  // In Pages, grading needs the page to be named first.
  // Is there classwork open (with students)? If not, say what to do.
  function needTask() {
    if (!task) return cantDo(tasks.length ? "Choose classwork on the left first." : NO_TASKS);
    if (!students.length) return cantDo("This class has no students yet. Add them on the Students tab.");
    return true;
  }

  function needStudent() {
    if (!needTask()) return false;
    if (students[row]) return true;
    if (pagesMode()) cantDo(pagesView.current() ? "Name this page first ({key:grades-enter})." : "No page to grade.");
    return false;
  }

  // After grading a student: in Roster the next row, in Pages the next
  // student's first page.
  function nextStudent() {
    if (pagesMode()) {
      if (!pagesView.nextStudentPage()) announce("That was the last named page.");
      col = 0;
      return;
    }
    const next = nextShown(row, 1);
    if (next !== row) {
      row = next;
      col = 0;
    }
  }

  // The next student shown (by: 1 down, -1 up), skipping ones the flag
  // filter hides; stays put at the end.
  function nextShown(from, by) {
    for (let i = from + by; i >= 0 && i < students.length; i += by) if (isShown(students[i].id)) return i;
    return from;
  }

  // In the roster, keep the current student one that's shown.
  function keepRowShown() {
    if (pagesMode() || !students.length || isShown(students[row]?.id)) return;
    const down = nextShown(row, 1);
    row = down !== row ? down : nextShown(row, -1);
  }

  // ── Flags ────────────────────────────────

  // F: the next number key toggles that flag (instead of setting a level).
  function armFlag() {
    if (!needTask()) return;
    if (!flags.length) {
      cantDo("No flags yet. Add them in Setup → Flags.");
      return;
    }
    flagArmed = true;
    announce(`Flag: ${flags.map((f, i) => `${i + 1} ${f.name}`).join(" · ")}`);
  }

  function digit(n) {
    if (!flagArmed) return typeDigit(n);
    flagArmed = false;
    toggleFlag(n);
  }

  // Scores above 9 (a 0–10 range, say) take two key presses: "1" waits a
  // moment in case "0" follows. A digit is used at once when no longer
  // score could start with it.
  let typed = "";
  let typedTimer = null;
  function typeDigit(n) {
    clearTimeout(typedTimer);
    typed += String(n);
    const values = levels().map((l) => l.value);
    const longer = values.some((v) => String(v).length > typed.length && String(v).startsWith(typed));
    if (!longer || typed.length >= 3) {
      const value = Number(typed);
      typed = "";
      return setScore(value);
    }
    announce(`${typed}…`);
    typedTimer = setTimeout(() => {
      const value = Number(typed);
      typed = "";
      setScore(value);
    }, 800);
  }

  // By question: one line per question ("3  Clay at its most fragile…  1 / 1").
  // The current one opens up with its answer key and a button per score.
  function questionList(sub) {
    if (!slots.length) return h("p", { class: "muted small" }, keyed("No questions yet. Write them in Plans: open the assessment, then {key:classwork-questions}."));
    return h(
      "ol",
      { class: "question-rows", "aria-label": "Questions" },
      slots.map((c, i) => {
        const v = sub?.scores?.[c.id];
        const active = i === col;
        const key = active ? answerLine(c.question) : "";
        return h(
          "li",
          { class: active ? "is-active" : null, "aria-current": active ? "true" : null },
          h(
            "button",
            { type: "button", class: "question-row", onclick: () => moveTo(row, i), "aria-label": `${c.name}: ${typeof v === "number" ? `${v} of ${c.max}` : "not scored"}` },
            h("span", { class: "question-row-n num" }, c.short),
            h("span", { class: "question-row-text" }, questionLine(c.question) || h("span", { class: "muted" }, "(no text)")),
            h("span", { class: "question-row-got num" }, typeof v === "number" ? String(v) : h("span", { class: "muted" }, "·"), h("span", { class: "muted" }, ` / ${c.max}`)),
          ),
          active && key ? h("p", { class: "small muted grade-q-key" }, "Key: ", key) : null,
          active
            ? levels(i).length > 11
              ? scoreBox(v)
              : h(
                  "div",
                  { class: "level-buttons grade-q-points" },
                  [...levels(i)].reverse().map((l) =>
                    h(
                      "button",
                      { type: "button", class: "small-button level-button num", "aria-pressed": String(v === l.value), onclick: () => setScore(l.value, { advance: false }) },
                      String(l.value), c.max === 1 ? (l.value ? " ✓" : " ✗") : "",
                    ),
                  ),
                )
            : null,
        );
      }),
    );
  }

  // Scroll the right panel (only it, never the whole page) so el shows.
  function keepInPanel(el) {
    if (!el) return;
    let box = el.parentElement;
    while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
    if (!box || box === document.scrollingElement || box === document.body) return;
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 8;
    else if (r.top < b.top) box.scrollTop -= b.top - r.top + 8;
  }

  // A number box for a long range (0–100), instead of a button per score.
  function scoreBox(value) {
    const top = levels()[0]?.value ?? 0;
    const bottom = levels()[levels().length - 1]?.value ?? 0;
    const box = h("input", { type: "number", class: "score-input num", min: String(bottom), max: String(top), step: "1", value: typeof value === "number" ? String(value) : "", "aria-label": `Score, ${bottom} to ${top}` });
    box.addEventListener("change", () => {
      if (box.value === "") return;
      if (!byQuestion()) col = 0;
      setScore(Number(box.value), { advance: false });
    });
    return h("p", { class: "score-input-row" }, box, h("span", { class: "muted small" }, ` out of ${top}`));
  }

  function toggleFlag(n) {
    const flag = flags[n - 1];
    if (!flag) {
      cantDo(`There’s no flag ${n}. Flags are numbered 1–${flags.length} (Setup → Flags).`);
      return;
    }
    if (!needStudent()) return;
    const st = students[row];
    const sub = current(st.id);
    const had = Boolean(sub.flags?.includes(flag.id));
    const next = { ...sub, flags: had ? sub.flags.filter((id) => id !== flag.id) : [...(sub.flags ?? []), flag.id] };
    subs.set(st.id, next);
    save(next, had ? `Remove flag from ${st.name}` : `Flag ${st.name}`);
    announce(had ? `${st.name}: no longer “${flag.name}”.` : `${st.name}: ${flag.name}.`);
    if (scan) {
      if (flagFilter) pagesView.refilter();
      else pagesView.refreshStrip();
    }
    keepRowShown();
    changed();
  }

  // "Show: Everyone / Any flag / ● Needs conversation..."
  function flagFilterControl() {
    if (!flags.length) return null;
    const select = h(
      "select",
      { id: "grades-flag-filter", class: "flag-filter", "aria-label": "Filter by flag" },
      h("option", { value: "" }, "Filter by flag…"),
      h("option", { value: "any", selected: flagFilter === "any" }, "Any flag"),
      flags.map((f) => h("option", { value: f.id, selected: flagFilter === f.id }, `${markShape(f)} ${f.name}`)),
    );
    select.addEventListener("change", () => setFlagFilter(select.value));
    return select;
  }

  function setFlagFilter(value) {
    flagFilter = value;
    if (scan) pagesView.refilter();
    if (pagesMode()) row = studentIndexOf(pagesView.current());
    else keepRowShown();
    renderMain();
    renderDetail();
  }

  // F then anything but a number: forget the F.
  const disarm = (event) => {
    if (!main.isConnected) {
      document.removeEventListener("keydown", disarm, true);
      document.removeEventListener("pointerdown", disarm, true);
      return;
    }
    if (!flagArmed) return;
    if (event.type === "keydown") {
      if (["Shift", "Meta", "Control", "Alt", "CapsLock"].includes(event.key)) return;
      const typing = event.target instanceof Element && event.target.matches("input, textarea, select, [contenteditable]");
      if (/^[0-9]$/.test(event.key) && !typing) return;
    }
    flagArmed = false;
  };
  document.addEventListener("keydown", disarm, true);
  document.addEventListener("pointerdown", disarm, true);

  function setScore(value, { advance = true } = {}) {
    if (!needStudent()) return;
    if (!slots.length) return cantDo(byQuestion() ? "This assessment has no questions yet. Write them in Plans ({key:classwork-questions})." : "Nothing to score here yet.");
    const level = levels().find((l) => l.value === value);
    if (!level) {
      const slot = slots[col];
      if (byQuestion()) cantDo(`${slot.name} is worth ${slot.max} ${slot.max === 1 ? "point" : "points"}: type 0–${slot.max}, or {key:grades-full} for full points.`);
      else cantDo(`This ${scoring.kind === "quick" ? "scale" : "rubric"} has no level ${value}.`);
      return;
    }
    const st = students[row];
    const sub = current(st.id);
    const slot = slots[col];
    const next = { ...sub, status: null, scores: { ...sub.scores, [slot.id]: value }, gradedAt: new Date().toISOString() };
    subs.set(st.id, next);
    save(next, `Grade ${st.name}`);
    announce(byQuestion() ? `${st.name}: ${slot.name}: ${value} of ${slot.max}` : `${st.name}: ${scoring.kind === "quick" ? "" : `${slot.name}: `}${levelText(value)}`);
    if (advance) {
      if (col < slots.length - 1) col++;
      else nextStudent();
    }
    changed();
  }

  // Full points (a rubric or scale: its top level), then on to the next.
  function fullScore() {
    if (!needStudent()) return;
    if (!slots.length) return setScore(0);
    const top = levels()[0];
    if (!top) return cantDo("This scoring has no levels yet.");
    setScore(top.value);
  }

  function clearScore() {
    if (!needStudent()) return;
    const st = students[row];
    const sub = subs.get(st.id);
    const slot = slots[col];
    if (!sub || typeof sub.scores?.[slot.id] !== "number") return cantDo("No score here to clear.");
    const scores = { ...sub.scores };
    delete scores[slot.id];
    const next = { ...sub, scores };
    subs.set(st.id, next);
    save(next, `Clear grade for ${st.name}`);
    announce(`Cleared.`);
    changed();
  }

  function toggleStatus(status) {
    if (!needStudent()) return;
    const st = students[row];
    const sub = current(st.id);
    const turningOn = sub.status !== status;
    const next = { ...sub, status: turningOn ? status : null };
    subs.set(st.id, next);
    save(next, turningOn ? `Mark ${st.name} ${status}` : `Unmark ${st.name} ${status}`);
    announce(turningOn ? `${st.name}: ${status}.` : `${st.name}: no longer ${status}.`);
    if (turningOn) nextStudent();
    changed();
  }

  function moveTo(r, c) {
    if (!task) return;
    if (!pagesMode()) row = Math.max(0, Math.min(students.length - 1, r));
    col = Math.max(0, Math.min(slots.length - 1, c));
    if (pagesMode()) {
      renderDetail();
      return;
    }
    renderMain();
    renderDetail();
  }

  // ── Scans ────────────────────────────────

  const studentIndexOf = (page) => (page?.studentId ? students.findIndex((s) => s.id === page.studentId) : -1);

  // The pages view moved to another page.
  // ── The question marker on the scan (by question, in Pages) ──
  // When the assessment was printed from Bookended, its layout says which
  // page each question is on and how far down (item.printLayout, saved by
  // views/parts/quiz-print.js). The student's pages are counted in order,
  // hidden ones skipped. Moving to another question turns to its page. If
  // the questions were added, removed or reordered since printing, there's
  // no marker: the layout would be wrong. For a test made elsewhere, the
  // teacher places the markers by hand ({key:grades-place-marker}, then a
  // click on the page), saved the same way, so they work the same.
  let markerAt = "";
  let spotTimer = null;
  let placing = false; // placing markers by hand (below)
  function markerFor() {
    if (!pagesMode() || !byQuestion() || !slots.length) return null;
    const st = students[row];
    const layout = currentLayout();
    if (!st || !layout) return null;
    // While placing, the one just placed stays in view until the next click.
    const justPlaced = placing && !layout.spots?.[slots[col].id] && col > 0;
    const slot = slots[justPlaced ? col - 1 : col];
    const spot = layout.spots?.[slot.id];
    const page = spot && pagesView.pagesOf(st.id)[spot.page];
    if (!page) return null;
    return { pageId: page.id, y: spot.y, label: `▸ ${slot.short}`, onMove: (y) => moveSpot(slot.id, y - spot.y) };
  }
  function syncMarker() {
    if (!scan) return;
    const spec = markerFor();
    const at = spec ? `${students[row]?.id}|${col}` : "";
    const moved = at !== markerAt;
    markerAt = at;
    if (spec && moved) {
      spec.scroll = true;
      if (pagesView.current()?.id !== spec.pageId) pagesView.showPageId(spec.pageId); // draws it there
    }
    pagesView.setMarker(spec);
    syncPlacing();
  }
  // The layout, if it still fits the questions (or null).
  function currentLayout() {
    const layout = task?.item.printLayout;
    return layout && (layout.ids ?? []).join("|") === slots.map((c) => c.id).join("|") ? layout : null;
  }

  // Placing markers by hand: Q, then a click where the question is. Then it
  // moves to the next question and waits for the next click, so a whole
  // test can be set up on the first student's pages; Esc stops.
  function syncPlacing() {
    if (placing && !(task && pagesMode() && byQuestion() && slots[col])) placing = false;
    pagesView?.setPlacing(
      placing ? { note: keyed(`Click where question ${slots[col].short} is on the page · {key:grades-escape} stops`), onPlace: placeSpot } : null,
    );
  }
  function togglePlacing() {
    if (placing) return stopPlacing();
    if (!task) return cantDo("Pick an assessment on the left first.");
    if (!byQuestion()) return cantDo("Question markers are for assessments scored by question (the Scoring menu in Plans).");
    if (!slots.length) return cantDo("This assessment has no questions yet. Write them in Plans ({key:classwork-questions}).");
    if (!pagesMode()) return cantDo("Question markers go on the scans: switch to Pages ({key:grades-view}).");
    placing = true;
    syncPlacing();
    announce(`Click where question ${slots[col].short} is on the page.`);
  }
  function stopPlacing() {
    placing = false;
    syncPlacing();
    announce("Done placing markers.");
  }
  function placeSpot(page, y) {
    const slot = slots[col];
    if (!slot) return;
    if (!page.studentId) return cantDo("Name this page first ({key:grades-enter}): the marker is kept by page, counted from each student’s first page.");
    const index = pagesView.pagesOf(page.studentId).findIndex((p) => p.id === page.id);
    if (index < 0) return cantDo("This page is hidden. Show it ({key:grades-hide}) to place a marker on it.");
    const item = task.item;
    const layout = structuredClone(currentLayout() ?? { ids: slots.map((c) => c.id), spots: {} });
    layout.spots[slot.id] = { page: index, y: Math.round(y * 10000) / 10000 };
    item.printLayout = layout;
    inFlight++;
    chain = chain
      .then(() =>
        write(["assignments"], async (tx) => {
          const store = tx.objectStore("assignments");
          const saved = await store.get(item.id);
          if (saved) await store.put({ ...saved, printLayout: layout });
        }, { label: `Place the marker for question ${slot.short}` }),
      )
      .catch(() => announce("Couldn’t save. Check the notice at the top of the page."))
      .finally(() => {
        inFlight--;
      });
    if (col < slots.length - 1) {
      col++;
      announce(`Question ${slot.short} placed. Click where question ${slots[col].short} is.`);
    } else {
      placing = false;
      announce("Every question has a marker.");
    }
    markerAt = `${students[row]?.id}|${col}`; // stay on this page
    renderDetail();
  }

  // A dragged marker moves its question, and the ones after it on the same
  // page, by the same amount: a scan shifted down shifts them all.
  function moveSpot(questionId, by) {
    const item = task.item;
    const layout = structuredClone(item.printLayout);
    const ids = layout.ids;
    const from = ids.indexOf(questionId);
    const page = layout.spots[questionId].page;
    for (const id of ids.slice(from)) {
      const spot = layout.spots[id];
      if (spot?.page === page) spot.y = Math.max(0, Math.min(1, Math.round((spot.y + by) * 10000) / 10000));
    }
    item.printLayout = layout;
    // Saved a moment after the last move, so a run of key presses is one Undo step.
    clearTimeout(spotTimer);
    if (!spotTimer) inFlight++;
    spotTimer = setTimeout(() => {
      spotTimer = null;
      chain = chain
        .then(() =>
          write(["assignments"], async (tx) => {
            const store = tx.objectStore("assignments");
            const saved = await store.get(item.id);
            if (saved) await store.put({ ...saved, printLayout: item.printLayout });
          }, { label: "Move the question marker" }),
        )
        .catch(() => announce("Couldn’t save. Check the notice at the top of the page."))
        .finally(() => {
          inFlight--;
        });
    }, 600);
    markerAt = ""; // place it again, without turning the page
    pagesView.setMarker(markerFor());
    markerAt = `${students[row]?.id}|${col}`;
  }

  // Alt+↑ / Alt+↓: move the marker up or down a little (Shift: more).
  function nudgeMarker(by) {
    const spec = markerFor();
    if (!spec) {
      if (!byQuestion()) return cantDo("The question marker is for assessments scored by question.");
      if (!pagesMode()) return cantDo("The question marker shows on the scans: switch to Pages ({key:grades-view}).");
      return cantDo("No marker for this question yet. Press {key:grades-place-marker}, then click where it is on the page.");
    }
    spec.onMove(Math.max(0, Math.min(1, spec.y + by)));
  }

  function pageChanged(page) {
    if (!pagesMode()) return;
    const next = studentIndexOf(page);
    if (next !== row) col = 0;
    row = next;
    renderDetail();
  }

  // The pages view changed the scans (names, rotation, hiding).
  function saveScanChange(next, label) {
    scan = next;
    scans = [...scans.filter((x) => x.id !== next.id), next];
    inFlight++;
    chain = chain
      .then(() => saveScan(next, label))
      .catch(() => announce("Couldn’t save. Check the notice at the top of the page."))
      .finally(() => {
        inFlight--;
      });
    renderProgress();
  }

  function renderProgress() {
    if (!task) return;
    const old = progressLine.querySelector(".scan-progress");
    const fresh = scanProgress();
    if (old) fresh ? old.replaceWith(fresh) : old.remove();
    else if (fresh) progressLine.append(fresh);
    renderMarkMissing();
  }

  // "Not named 4 pages · No work yet 2"
  function scanProgress() {
    if (!scan?.pages.length) return null;
    const unnamed = pagesView.unnamedCount();
    const without = students.filter((st) => noWorkYet(st.id, summarize(subs.get(st.id), scoring)));
    if (!unnamed && !without.length) return null;
    return h(
      "div",
      { class: "scan-progress" },
      unnamed ? stat("Not named", `${unnamed} ${unnamed === 1 ? "page" : "pages"}`) : null,
      // Mark missing… sits right after the count it acts on.
      without.length ? [h("dt", {}, "No work yet"), h("dd", { class: "num" }, String(without.length), " ", markMissingSlot)] : null,
    );
  }

  // Shown once every page is named, so the rest really have nothing turned in.
  function renderMarkMissing() {
    const ready = scan?.pages.length && !pagesView.unnamedCount() && students.some((st) => noWorkYet(st.id, summarize(subs.get(st.id), scoring)));
    fill(markMissingSlot, ready ? h("button", { type: "button", class: "small-button", onclick: () => markWithoutPagesMissing() }, "Mark missing…") : null);
  }

  async function markWithoutPagesMissing() {
    const without = students.filter((st) => noWorkYet(st.id, summarize(subs.get(st.id), scoring)));
    if (!without.length) return;
    const ok = await confirmAction({
      title: `Mark ${without.length} ${without.length === 1 ? "student" : "students"} missing?`,
      message: [`No pages are named for: ${without.map((s) => s.name).join(", ")}.`, "You can change any of them later ({key:grades-missing})."],
      confirmLabel: "Mark missing",
    });
    if (!ok) return;
    const records = without.map((st) => ({ ...current(st.id), status: "missing" }));
    for (const r of records) subs.set(r.studentId, r);
    allSubs = [...allSubs.filter((s) => !records.some((r) => r.id === s.id)), ...records];
    inFlight++;
    try {
      await saveSubmissions(records, { item: task.item, scoring, label: `Mark ${records.length} missing` });
    } finally {
      inFlight--;
    }
    announce(`Marked ${records.length} missing.`);
    changed();
  }

  // Buttons next to the title: add scans, switch view, remove scans.
  const viewSwitch = () =>
    h(
      "div",
      { class: "view-switch", role: "group", "aria-label": "View" },
      h("button", { type: "button", class: "small-button", "aria-pressed": String(mode === "pages"), onclick: () => setMode("pages") }, "Pages"),
      h("button", { type: "button", class: "small-button", "aria-pressed": String(mode === "roster"), onclick: () => setMode("roster") }, "Roster"),
      " ",
      keyCaps(keyFor("grades-view")),
    );

  // "9 pages · kept in the app (6.2 MB) · Remove scans…"
  function scanSummary() {
    const kept = scan.files.filter((f) => f.where === "app");
    const size = kept.reduce((n, f) => n + f.size, 0);
    return [
      `${scan.pages.length} ${scan.pages.length === 1 ? "page" : "pages"} · `,
      kept.length === scan.files.length ? `kept in the app (${formatSize(size)})` : kept.length ? `some kept in the app (${formatSize(size)}), some on this computer` : "kept on your computer, not in the app",
      " · ",
      h("button", { type: "button", class: "link-button", onclick: () => removeScans() }, "Remove scans…"),
    ];
  }

  // Under the film strip in Pages.
  // On the right: the page keys, when there's no room for them beside the page.
  const scanFooter = () =>
    h(
      "div",
      { class: "scan-footer" },
      h(
        "div",
        { class: "scan-footer-line" },
        pagesView.pageInfo,
        h(
          "p",
          { class: "muted small scan-footer-details" },
          scanSummary(),
          " · ",
          h("button", { type: "button", class: "link-button", onclick: () => addScans() }, "Add more scans…"),
        ),
      ),
      pagesView.keysBrief,
    );

  // Next to the title in Roster.
  function scanTools() {
    const has = Boolean(scan?.pages.length);
    return h(
      "div",
      { class: "scan-tools" },
      has ? viewSwitch() : null,
      h("button", { type: "button", class: "small-button", onclick: () => addScans() }, has ? "Add more scans… " : "Add scans… ", keyCaps(keyFor("grades-add-scans"))),
      has ? h("p", { class: "muted small" }, scanSummary()) : null,
    );
  }

  function setMode(next) {
    if (!scan?.pages.length) {
      cantDo("Add scans to see pages.");
      return;
    }
    mode = next;
    setPref("gradesView", mode);
    if (pagesMode()) {
      // Show the page of the student you were on in the roster.
      const st = students[row];
      if (!(st && pagesView.current()?.studentId === st.id) && st) pagesView.goToStudent(st.id);
      row = studentIndexOf(pagesView.current());
    } else if (row < 0) {
      row = 0;
    }
    renderMain();
    renderDetail();
  }

  function showStudentPages(studentId) {
    mode = "pages";
    setPref("gradesView", mode);
    pagesView.goToStudent(studentId);
    row = studentIndexOf(pagesView.current());
    renderMain();
    renderDetail();
  }

  // Ask what to add and where to keep it, then add.
  function addScans(dropped = null) {
    if (!task) {
      cantDo(tasks.length ? "Choose classwork on the left first." : NO_TASKS);
      return;
    }
    const keepBox = h("input", { type: "checkbox", id: "keep-scans", checked: pref("keepScans", "1") === "1" });
    const picker = h("input", { type: "file", multiple: true, accept: "application/pdf,.pdf,image/*,.heic,.heif", hidden: true });
    const message = h("p", { class: "small", role: "status" });
    // How full the app is (Settings → Storage has the limit).
    const space = h("p", { class: "muted small" });
    Promise.all([scanUsage(), scanLimitBytes()]).then(([usage, limit]) => {
      fill(space, `Scans kept in the app: ${formatSize(usage.total)} of your ${formatSize(limit)} limit. `, h("button", { type: "button", class: "link-button", onclick: openManageStorage }, "Manage storage…"));
    });
    const choose = h("button", { type: "button", class: "button-strong" }, "Choose files…");
    const cancel = h("button", { type: "button" }, "Cancel");
    const dialog = h(
      "dialog",
      { class: "add-scans-dialog", "aria-labelledby": "add-scans-title" },
      h("h2", { id: "add-scans-title" }, `Add scans: ${itemName(task.item)}`),
      h("p", { class: "muted small" }, classLabel(classOf(task.classId))),
      h("p", {}, "Choose one or more PDFs or photos (one class’s stack). Pages are added in order; you’ll name them next."),
      h("p", { class: "small cloud-tip" }, h("strong", {}, "Tip: "), `save scans into a cloud folder first, like ${CLOUD_EXAMPLES}, and add them from there. The originals then stay safe and open on your other computers.`),
      h(
        "label",
        { class: "check-label", for: "keep-scans" },
        keepBox,
        "Keep a copy in the app",
      ),
      h(
        "p",
        { class: "muted small" },
        "The pages are then also in your backups and open even without the original file. Unchecked, the app only remembers the file, and it stays in your folder",
        canRememberFiles() ? " (Chrome reopens it for you)." : " (Safari asks you to pick it again each time).",
      ),
      space,
      message,
      h("div", { class: "dialog-actions" }, cancel, choose),
      picker,
    );
    keepBox.addEventListener("change", () => setPref("keepScans", keepBox.checked ? "1" : "0"));
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());

    const add = async (files, handles = null) => {
      if (!files.length) return;
      // Keeping these would go over the limit: offer to add them without a copy.
      let keep = keepBox.checked;
      if (keep) {
        const [usage, limit] = await Promise.all([scanUsage(), scanLimitBytes()]);
        const adding = estimateKeptSize(files);
        if (usage.total + adding > limit) {
          const ok = await confirmAction({
            title: "That’s over your limit for scans in the app",
            message: [
              `Scans kept in the app: ${formatSize(usage.total)} of ${formatSize(limit)}. These files add about ${formatSize(adding)}.`,
              "Add them without keeping a copy: they stay in your folder (ideally your cloud folder) and open from there. Or clear out older scans in Manage storage, then add these again.",
            ],
            confirmLabel: "Add without a copy",
            alternative: { label: "Manage storage…" },
          });
          if (ok === "alternative") {
            message.textContent = "Nothing added yet. Clear some space, then choose the files again.";
            openManageStorage();
            return;
          }
          if (!ok) {
            message.textContent = "Nothing added.";
            return;
          }
          keep = false;
        }
      }
      choose.disabled = true;
      cancel.disabled = true;
      message.textContent = `Adding ${files.length} ${files.length === 1 ? "file" : "files"}…`;
      const t = task;
      inFlight++;
      let result;
      try {
        result = await addScanFiles({ itemId: t.itemId, classId: t.classId, files, handles, keep });
      } catch (error) {
        result = { scan: null, problems: [`Couldn’t add the files (${error?.message ?? "unknown problem"}).`] };
      } finally {
        inFlight--;
      }
      dialog.close();
      if (result.scan) {
        scans = [...scans.filter((x) => x.id !== result.scan.id), result.scan];
        if (task?.key === t.key) {
          scan = result.scan;
          mode = "pages";
          setPref("gradesView", mode);
          pagesView.show(scan, students);
          row = studentIndexOf(pagesView.current());
          renderMain();
          renderDetail();
        }
      }
      if (result.problems.length) {
        await confirmAction({ title: "Some files weren’t added", message: result.problems, confirmLabel: "OK", cancelLabel: "Close" });
      } else if (result.scan) {
        announce("Added. Press {key:grades-enter} to name the first page.");
      }
    };

    picker.addEventListener("change", () => add([...picker.files]));
    choose.addEventListener("click", async () => {
      // Files left on the computer: in Chrome, remember them so they reopen.
      if (!keepBox.checked && canRememberFiles()) {
        try {
          const handles = await window.showOpenFilePicker({
            multiple: true,
            types: [{ description: "PDFs and pictures", accept: { "application/pdf": [".pdf"], "image/*": [".jpg", ".jpeg", ".png", ".heic", ".webp"] } }],
          });
          const files = await Promise.all(handles.map((x) => x.getFile()));
          await add(files, handles);
        } catch {
          // cancelled
        }
        return;
      }
      picker.click();
    });

    document.body.append(dialog);
    dialog.showModal();
    if (dropped) add(dropped);
    else choose.focus();
  }

  async function removeScans() {
    if (!scan) return;
    const ok = await confirmAction({
      title: "Remove these scans?",
      message: [`All ${scan.pages.length} pages and their names are removed from the app. Grades and notes stay.`, "Your own files on the computer aren’t touched. Undo brings the scans back."],
      confirmLabel: "Remove scans",
    });
    if (!ok) return;
    const old = scan;
    inFlight++;
    try {
      await removeScan(old);
    } finally {
      inFlight--;
    }
    scans = scans.filter((x) => x.id !== old.id);
    scan = null;
    mode = "roster";
    if (row < 0) row = 0;
    announce("Scans removed.");
    renderMain();
    renderDetail();
  }

  // Dropping files on the main area adds them.
  main.addEventListener("dragover", (event) => {
    if (!task || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    main.classList.add("is-drop-target");
  });
  main.addEventListener("dragleave", (event) => {
    if (event.target === main) main.classList.remove("is-drop-target");
  });
  main.addEventListener("drop", (event) => {
    main.classList.remove("is-drop-target");
    if (!task || !event.dataTransfer?.files?.length) return;
    event.preventDefault();
    addScans([...event.dataTransfer.files]);
  });

  // Arrow keys mean different things in the two views.
  function arrow(direction, extend = false) {
    if (!needTask()) return;
    if (pagesMode()) {
      if (direction === "left" || direction === "right") pagesView.step(direction === "right" ? 1 : -1, extend);
      else moveTo(row, col + (direction === "down" ? 1 : -1));
      return;
    }
    if (direction === "up" || direction === "down") moveTo(nextShown(row, direction === "down" ? 1 : -1), col);
    else moveTo(row, col + (direction === "right" ? 1 : -1));
  }

  function pagesOnly(run) {
    return (...args) => {
      if (!pagesMode()) {
        cantDo(scan?.pages.length ? "Switch to Pages first ({key:grades-view})." : "Add scans first ({key:grades-add-scans}).");
        return;
      }
      run(...args);
    };
  }

  function enter() {
    // A focused button (reached with Tab) gets pressed, as usual.
    const focused = document.activeElement;
    if (focused instanceof HTMLButtonElement && !focused.classList.contains("thumb")) {
      focused.click();
      return;
    }
    if (!needTask()) return;
    if (pagesMode()) pagesView.focusName();
    else if (!scan?.pages.length) cantDo("No pages for this classwork yet. Add scans with U.");
    else if (students[row] && pagesView.pageCountFor(students[row].id)) showStudentPages(students[row].id);
    else if (students[row]) cantDo(`No pages are named for ${students[row].name}.`);
  }

  // Pages: the page area runs from where it starts down to the bottom of
  // the window (so it fits even with a notice above it).
  // The side panels get the same treatment and scroll on their own, so the
  // page never scrolls (a page scrollbar coming and going would shift the
  // layout as you move between pages).
  function fitHeight() {
    if (!pagesMode() || !main.isConnected) return;
    const top = main.getBoundingClientRect().top + window.scrollY;
    const padding = parseFloat(getComputedStyle(main.parentElement).paddingBottom) || 0;
    main.style.height = `${Math.max(420, window.innerHeight - top - padding)}px`;
    const workspaceTop = main.closest(".workspace")?.getBoundingClientRect().top + window.scrollY;
    document.body.style.setProperty("--grades-panel-height", `${Math.max(420, window.innerHeight - workspaceTop)}px`);
  }
  const onResize = () => {
    if (!main.isConnected) return window.removeEventListener("resize", onResize);
    fitHeight();
    if (focus) pagesView.redraw();
  };
  window.addEventListener("resize", onResize);
  whileConnected(main, "announce", (event) => {
    fill(message, keyed(event.detail));
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => (message.textContent = ""), 6000);
  });
  let messageTimer = null;

  // ── Wiring ───────────────────────────────

  const stopBeforeUndo = beforeUndo(() => (main.isConnected ? flushNote() : stopBeforeUndo()));
  whileConnected(main, "datachange", () => {
    if (!inFlight) reloadSoon();
  });

  return {
    left,
    main,
    load,
    arrow,
    stepTask,
    enter,
    addScans: () => addScans(),
    toggleView: () => setMode(mode === "pages" ? "roster" : "pages"),
    sameStudent: pagesOnly(() => pagesView.sameAsPrevious()),
    clearName: pagesOnly(() => pagesView.clearName()),
    rotate: pagesOnly((by) => pagesView.rotate(by)),
    toggleHidden: pagesOnly(() => pagesView.toggleHidden()),
    toggleShowHidden: pagesOnly(() => pagesView.toggleShowHidden()),
    zoom: pagesOnly(() => pagesView.toggleZoom()),
    escape: () => (placing ? stopPlacing() : focus ? setFocus(false) : pagesMode() && pagesView.clearSelection()),
    togglePlacing,
    toggleFocus,
    setScore,
    digit,
    armFlag,
    clearScore,
    fullScore,
    nudgeMarker,
    toggleStatus,
    focusNote: () => {
      if (!needStudent()) return;
      if (!noteBox?.isConnected) return;
      noteBox.focus();
    },
  };
}

const digit = (n) => ({
  id: `grades-level-${n}`,
  key: String(n),
  description: n === 0 ? "Set the level (type its number; two digits for 10 and up), then move on" : `Set level ${n}`,
  run: () => view?.digit(n),
  toolbar: false,
  hidden: n !== 0,
});

export const gradesPage = {
  path: "grades",
  private: true, // hidden in student view (src/ui/student-view.js)
  cheatSheet: [
    {
      title: "Grading",
      rows: [
        { keys: "0–9", text: "Set the level (by question: the points), then move on", covers: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `grades-level-${n}`) },
        { ids: ["grades-full"], text: "Full points (a rubric or scale: the top level)" },
        { ids: ["grades-clear"], text: "Clear the score" },
        { ids: ["grades-marker-up", "grades-marker-down"], text: "By question: move the marker on the scan (it’s kept for every student)" },
        { ids: ["grades-marker-up-more", "grades-marker-down-more"], text: "Move the marker more" },
        { ids: ["grades-place-marker"], text: "Place question markers by hand (a test made elsewhere): then click where each question is" },
        { ids: ["grades-missing"], text: "Missing (again to undo)" },
        { ids: ["grades-absent"], text: "Absent (again to undo)" },
        { ids: ["grades-note"], text: "Write a note" },
        { ids: ["grades-flag"], text: "Flag: F, then the flag’s number (again to remove)" },
      ],
    },
    {
      title: "Moving around",
      rows: [
        { ids: ["grades-up", "grades-down"], text: "Roster: previous / next student · Pages: criterion or question" },
        { ids: ["grades-left", "grades-right"], text: "Roster: criterion or question · Pages: previous / next page" },
        { ids: ["grades-prev-task", "grades-next-task"], text: "Previous / next classwork in the list" },
      ],
    },
    {
      title: "Naming pages",
      rows: [
        { ids: ["grades-enter"], text: "Type the student, Enter to pick" },
        { ids: ["grades-same-student"], text: "Same student as the page before" },
        { ids: ["grades-clear-name"], text: "Clear the selected pages’ names" },
      ],
    },
    {
      title: "Page tools",
      rows: [
        { ids: ["grades-rotate", "grades-rotate-left"], text: "Rotate right / left" },
        { ids: ["grades-hide"], text: "Hide or show (blank pages)" },
        { ids: ["grades-show-hidden"], text: "Show hidden pages too" },
        { ids: ["grades-zoom"], text: "Whole page or page width" },
        { ids: ["grades-focus"], text: "Full screen, just the work" },
        { ids: ["grades-extend-left", "grades-extend-right"], text: "Select more pages" },
        { ids: ["grades-escape"], text: "Select just this page" },
      ],
    },
    {
      title: "Views and scans",
      rows: [
        { ids: ["grades-view"], text: "Pages or roster" },
        { ids: ["grades-add-scans"], text: "Add scans (PDFs or photos)" },
      ],
    },
  ],
  title: "Grades",
  glyph: "✓",
  shortcut: "g",
  actions: [
    { id: "grades-missing", key: "m", label: "Missing", description: "Mark the student missing (again to undo)", run: () => view?.toggleStatus("missing") },
    { id: "grades-absent", key: "a", label: "Absent", description: "Mark the student absent (again to undo)", run: () => view?.toggleStatus("absent") },
    { id: "grades-flag", key: "f", label: "Flag", description: "Flag the student: F, then the flag’s number", run: () => view?.armFlag(), toolbar: false },
    { id: "grades-note", key: "n", label: "Note", description: "Write a note about this student’s work", run: () => view?.focusNote() },
    { id: "grades-add-scans", key: "u", label: "Add scans…", description: "Add scans (PDFs or photos) for this classwork", run: () => view?.addScans() },
    { id: "grades-view", key: "v", label: "Pages / Roster", description: "Switch between pages and the roster", run: () => view?.toggleView() },
    { id: "grades-down", key: "ArrowDown", description: "Roster: next student · Pages: next criterion", run: () => view?.arrow("down"), toolbar: false },
    { id: "grades-up", key: "ArrowUp", description: "Roster: previous student · Pages: previous criterion", run: () => view?.arrow("up"), toolbar: false },
    { id: "grades-right", key: "ArrowRight", description: "Roster: next criterion · Pages: next page", run: () => view?.arrow("right"), toolbar: false },
    { id: "grades-left", key: "ArrowLeft", description: "Roster: previous criterion · Pages: previous page", run: () => view?.arrow("left"), toolbar: false },
    { id: "grades-extend-right", key: "Shift+ArrowRight", description: "Pages: select the next page too", run: () => view?.arrow("right", true), toolbar: false },
    { id: "grades-extend-left", key: "Shift+ArrowLeft", description: "Pages: select the previous page too", run: () => view?.arrow("left", true), toolbar: false },
    { id: "grades-enter", key: "Enter", description: "Pages: name this page · Roster: show the student’s pages", run: () => view?.enter(), toolbar: false },
    { id: "grades-same-student", key: "=", description: "Pages: same student as the page before", run: () => view?.sameStudent(), toolbar: false },
    { id: "grades-clear-name", key: "Shift+Backspace", description: "Pages: clear the selected pages’ names", run: () => view?.clearName(), toolbar: false },
    { id: "grades-rotate", key: "r", description: "Pages: rotate the selected pages right", run: () => view?.rotate(90), toolbar: false },
    { id: "grades-rotate-left", key: "Shift+R", description: "Pages: rotate the selected pages left", run: () => view?.rotate(-90), toolbar: false },
    { id: "grades-hide", key: "h", description: "Pages: hide or show the selected pages (blank pages)", run: () => view?.toggleHidden(), toolbar: false },
    { id: "grades-show-hidden", key: "Shift+H", description: "Pages: show hidden pages too (dimmed)", run: () => view?.toggleShowHidden(), toolbar: false },
    { id: "grades-focus", key: "Shift+F", label: "Full screen", description: "Pages: full screen, just the work (Esc leaves)", run: () => view?.toggleFocus(), toolbar: false },
    { id: "grades-zoom", key: "z", description: "Pages: zoom between whole page and page width", run: () => view?.zoom(), toolbar: false },
    { id: "grades-escape", key: "Escape", description: "Pages: select just the current page", run: () => view?.escape(), toolbar: false },
    { id: "grades-prev-task", key: "Shift+ArrowUp", description: "Previous classwork in the list", run: () => view?.stepTask(-1), toolbar: false },
    { id: "grades-next-task", key: "Shift+ArrowDown", description: "Next classwork in the list", run: () => view?.stepTask(1), toolbar: false },
    { id: "grades-full", key: "k", description: "Full points (by question), or the top level, then move on", run: () => view?.fullScore(), toolbar: false },
    { id: "grades-place-marker", key: "q", description: "Pages, by question: place the question markers by hand", run: () => view?.togglePlacing(), toolbar: false },
    { id: "grades-marker-up", key: "Alt+ArrowUp", description: "Pages, by question: move the question marker up", run: () => view?.nudgeMarker(-0.005), toolbar: false },
    { id: "grades-marker-down", key: "Alt+ArrowDown", description: "Pages, by question: move the question marker down", run: () => view?.nudgeMarker(0.005), toolbar: false },
    { id: "grades-marker-up-more", key: "Alt+Shift+ArrowUp", description: "Pages, by question: move the question marker up more", run: () => view?.nudgeMarker(-0.03), toolbar: false },
    { id: "grades-marker-down-more", key: "Alt+Shift+ArrowDown", description: "Pages, by question: move the question marker down more", run: () => view?.nudgeMarker(0.03), toolbar: false },
    { id: "grades-clear", key: "Backspace", description: "Clear the score", run: () => view?.clearScore(), toolbar: false },
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit),
  ],
  render: ({ showDetail }) => {
    view = createView(showDetail);
    view.load().catch(() => {});
    return {
      leftTitle: "To grade",
      left: view.left,
      main: view.main,
      rightTitle: "Student",
      right: h("p", { class: "muted" }, "Choose classwork to grade."),
    };
  },
};

