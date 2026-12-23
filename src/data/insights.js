// The numbers behind the Data tab: results per student and classwork,
// averages, and (later) patterns. Kept apart from the page so the math is
// easy to read and test.
//
// A "result" is one student's grade on one piece of classwork:
//   { task, studentId, sub, status: null | "missing" | "absent",
//     points, max, percent (0-100, or null until fully scored), done }
//
// How grades add up (points or percent, as in most gradebooks):
//   a piece of work counts once every criterion is scored: points ÷ max.
//   Overall = all points ÷ all max points. Missing counts as 0 points;
//   absent doesn't count at all.
//
// Grading options (data/grading.js) can curve a piece of work, set a
// minimum score, and change what missing work counts as. Grades
// (percent, points, averages, overall, export) use the adjusted numbers;
// rawPercent and rawPoints keep the scores as given. Teaching insights
// (standards, hardest spots, slipping) use the raw scores, so a curve
// doesn't hide where students struggle.

import { getAll } from "./db.js";
import { listTasks, listAllSubmissions, itemScoring, summarize } from "./scores.js";
import { listFlags } from "./flags.js";
import { loadSchedule } from "./schedule.js";
import { addDays, todayIso, formatRange } from "./dates.js";
import { listClassChecks } from "./class-checks.js";
import { listUnits } from "./classwork.js";
import { blueprintAreas } from "./blueprint.js";
import { loadCategories } from "./categories.js";
import { loadGrading, adjustPercent, curveFor, missingCredit, DEFAULT_GRADING } from "./grading.js";

// Everything the Data tab needs, loaded at once.
export async function loadGradeData() {
  const [tasks, subs, targets, standards, classes, students, schedule, flags, grading, classChecks, items, categories, units] = await Promise.all([
    listTasks(),
    listAllSubmissions(),
    getAll("targets"),
    getAll("standards"),
    getAll("classes"),
    getAll("students"),
    loadSchedule(),
    listFlags(),
    loadGrading(),
    listClassChecks(),
    getAll("assignments"),
    loadCategories(),
    listUnits(), // folders, for class checks by folder
  ]);
  return { tasks, subs, targets, standards, classes, students, schedule, flags, grading, classChecks, items, categories, units };
}

// ── Periods ────────────────────────────────

// The periods to look at: the whole year, each grading period, the last 4
// weeks. A grading period without a start begins the day after the one
// before it (or on the first day of school).
//   [{ id, label, start (or null), end (or null) }]
export function periodChoices(schedule, today = todayIso()) {
  const choices = [{ id: "year", label: "Whole year", start: null, end: null }];
  let previousEnd = null;
  for (const term of schedule.terms.filter((t) => t.end)) {
    const start = term.start || (previousEnd ? addDays(previousEnd, 1) : schedule.settings.yearStart || null);
    choices.push({ id: `term:${term.id}`, label: `${term.name} (${start ? formatRange(start, term.end) : `to ${term.end}`})`, start, end: term.end });
    previousEnd = term.end;
  }
  choices.push({ id: "recent", label: "Last 4 weeks", start: addDays(today, -27), end: today });
  return choices;
}

// Is a task in the period? Work with no date (not scheduled) only shows
// in the whole year.
export function inPeriod(task, period) {
  if (!period || period.id === "year") return true;
  if (!task.date) return false;
  return (!period.start || task.date >= period.start) && (!period.end || task.date <= period.end);
}

// ── Results ────────────────────────────────

const round1 = (n) => Math.round(n * 10) / 10;

// One student's result on one task, as given (no grading options).
export function resultOf(task, sub, targets) {
  const scoring = itemScoring(task.item, targets);
  const sum = summarize(sub, scoring);
  const complete = !sum.status && sum.of > 0 && sum.scored === sum.of;
  const percent = complete && sum.max ? (sum.points / sum.max) * 100 : null;
  return {
    task,
    studentId: sub?.studentId ?? null,
    sub: sub ?? null,
    status: sum.status,
    points: sum.points,
    rawPoints: sum.points,
    max: sum.max,
    percent,
    rawPercent: percent,
    adjusted: [], // notes on what changed it: ["curved +10", "minimum 50%"]
    credit: sum.status === "missing" ? 0 : null, // missing work: the percent it counts as (null: not counted)
    done: sum.done,
    started: sum.scored > 0,
  };
}

// Apply the grading options to one task's results for a whole class
// (a "top" curve needs the class's top score).
export function adjustResults(results, task, grading = DEFAULT_GRADING) {
  const curve = curveFor(task.item, task.classId);
  const top = Math.max(0, ...results.map((r) => r.rawPercent ?? 0));
  for (const r of results) {
    if (r.status === "missing") r.credit = missingCredit(grading);
    if (r.rawPercent === null) continue;
    const { percent, notes } = adjustPercent(r.rawPercent, { curve, top, grading });
    if (!notes.length) continue;
    r.percent = percent;
    r.points = (percent / 100) * r.max;
    r.adjusted = notes;
  }
  return results;
}

// The graded classwork for one class in a period, oldest first.
export function classTasks(data, classId, period) {
  return data.tasks
    .filter((t) => t.classId === classId && inPeriod(t, period))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.item.title ?? "").localeCompare(b.item.title ?? ""));
}

export function classStudents(data, classId) {
  return data.students.filter((s) => s.classId === classId).sort((a, b) => a.name.localeCompare(b.name));
}

// Results for every student on every task: Map studentId -> Map taskKey -> result.
export function resultGrid(data, students, tasks) {
  const subByKey = new Map(data.subs.map((s) => [`${s.itemId}|${s.classId}|${s.studentId}`, s]));
  const grid = new Map();
  for (const st of students) {
    const row = new Map();
    for (const t of tasks) {
      const sub = subByKey.get(`${t.itemId}|${t.classId}|${st.id}`);
      row.set(t.key, { ...resultOf(t, sub, data.targets), studentId: st.id });
    }
    grid.set(st.id, row);
  }
  for (const t of tasks) adjustResults(students.map((st) => grid.get(st.id).get(t.key)), t, data.grading);
  return grid;
}

// Overall for a set of results: all points ÷ all max points, with missing
// as its credit (0% unless the grading options say otherwise; null = left
// out) and absent left out. null if nothing counts yet.
export function overall(results) {
  let points = 0;
  let max = 0;
  for (const r of results) {
    if (r.status === "absent") continue;
    if (r.status === "missing") {
      if (r.credit === null) continue;
      points += (r.credit / 100) * r.max;
      max += r.max;
      continue;
    }
    if (r.percent === null) continue;
    points += r.points;
    max += r.max;
  }
  return max ? round1((points / max) * 100) : null;
}

// The class average on one task: the mean of the students' percents
// (fully scored work only).
export function taskAverage(results) {
  const percents = results.map((r) => r.percent).filter((p) => p !== null);
  return percents.length ? round1(percents.reduce((a, b) => a + b, 0) / percents.length) : null;
}

export const countStatus = (results, status) => results.filter((r) => r.status === status).length;

// ── By standard ────────────────────────────

// How a student (or a class) is doing on each standard and learning target,
// from fully scored work:
//   rubric: each criterion's level ÷ the top level counts toward the
//           criterion's learning targets and those targets' standards (a
//           criterion with no targets counts toward the classwork's own);
//   quick scale: the score counts toward the classwork's standards and targets;
//   by question: points earned ÷ points possible, added up for each content
//           area's linked target (questions without one count toward the
//           classwork's own).
// Missing and absent work isn't evidence either way, so it's left out.
//   { standards: [{ standard, percent, pieces }], targets: [{ target, percent, pieces }] }
export function standardScores(data, results) {
  const targetById = new Map(data.targets.map((t) => [t.id, t]));
  const standardById = new Map(data.standards.map((s) => [s.id, s]));
  const tally = (map, id, fraction, taskKey) => {
    const entry = map.get(id) ?? { sum: 0, n: 0, tasks: new Set() };
    entry.sum += fraction;
    entry.n += 1;
    entry.tasks.add(taskKey);
    map.set(id, entry);
  };
  const byStandard = new Map();
  const byTarget = new Map();
  const credit = (targetIds, standardIds, fraction, key) => {
    const standards = new Set(standardIds);
    for (const tid of targetIds) {
      if (!targetById.has(tid)) continue;
      tally(byTarget, tid, fraction, key);
      for (const sid of targetById.get(tid).standardIds ?? []) standards.add(sid);
    }
    for (const sid of standards) if (standardById.has(sid)) tally(byStandard, sid, fraction, key);
  };

  for (const r of results) {
    if (r.percent === null || !r.sub) continue;
    const item = r.task.item;
    const scoring = itemScoring(item, data.targets);
    const top = Math.max(0, ...(scoring.levels ?? []).map((l) => l.value));
    if (scoring.kind === "questions") {
      // By question: questions count toward their content area's learning
      // target (from the blueprint); the rest toward the classwork's own.
      // Questions are added up by target first, so a 10-point question
      // counts more than a 1-point one.
      const areaTargets = new Map(blueprintAreas(item).map((a) => [a.id, a.targetIds ?? []]));
      const groups = new Map(); // "t1" or "" (the classwork's own) -> { got, max }
      for (const c of scoring.criteria) {
        const got = r.sub.scores?.[c.id];
        if (typeof got !== "number" || !c.max) continue;
        const key = (areaTargets.get(c.question.areaId) ?? []).join("|");
        const g = groups.get(key) ?? { got: 0, max: 0 };
        g.got += got;
        g.max += c.max;
        groups.set(key, g);
      }
      for (const [key, g] of groups) {
        if (key) credit(key.split("|"), [], g.got / g.max, r.task.key);
        else credit(item.targetIds ?? [], item.standardIds ?? [], g.got / g.max, r.task.key);
      }
    } else if (scoring.kind === "rubric" && top) {
      for (const c of scoring.criteria) {
        const level = r.sub.scores?.[c.id];
        if (typeof level !== "number") continue;
        const own = c.targetIds?.length ? [c.targetIds, []] : [item.targetIds ?? [], item.standardIds ?? []];
        credit(own[0], own[1], level / top, r.task.key);
      }
    } else {
      credit(item.targetIds ?? [], item.standardIds ?? [], r.rawPercent / 100, r.task.key);
    }
  }

  const finish = (map, lookup, name) =>
    [...map.entries()].map(([id, e]) => ({ [name]: lookup.get(id), percent: round1((e.sum / e.n) * 100), pieces: e.tasks.size }));
  return {
    standards: finish(byStandard, standardById, "standard").sort((a, b) => a.standard.code.localeCompare(b.standard.code, undefined, { numeric: true })),
    targets: finish(byTarget, targetById, "target").sort((a, b) => a.target.text.localeCompare(b.target.text)),
  };
}

// ── Insights (patterns in a class) ─────────
// The thresholds, in one place to adjust.
export const SLIPPING = { recent: 3, minScored: 5, drop: 15 }; // last 3 vs earlier, 15+ points lower
export const STREAK = 2; // missing this many in a row, most recent first
export const OFTEN_ABSENT = 2; // absent this many times in the period
export const HARD_BELOW = 70; // class average under 70% counts as hard

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const byDate = (a, b) => (a.task.date ?? "9999").localeCompare(b.task.date ?? "9999");

// Students whose last few scores are well below their earlier ones.
//   [{ student, earlier, recent, drop }], biggest drop first
export function slippingStudents(students, grid) {
  const out = [];
  for (const student of students) {
    const scored = [...grid.get(student.id).values()].filter((r) => r.percent !== null && r.task.date).sort(byDate);
    if (scored.length < SLIPPING.minScored) continue;
    const recent = mean(scored.slice(-SLIPPING.recent).map((r) => r.rawPercent));
    const earlier = mean(scored.slice(0, -SLIPPING.recent).map((r) => r.rawPercent));
    if (earlier - recent >= SLIPPING.drop) out.push({ student, earlier: round1(earlier), recent: round1(recent), drop: round1(earlier - recent) });
  }
  return out.sort((a, b) => b.drop - a.drop);
}

// Students whose most recent graded work is missing, several in a row
// (absences and work not graded yet are skipped over, not counted).
//   [{ student, count, items: [task] }], longest first
export function missingStreaks(students, grid) {
  const out = [];
  for (const student of students) {
    const done = [...grid.get(student.id).values()].filter((r) => r.done && r.status !== "absent").sort(byDate).reverse();
    let count = 0;
    while (count < done.length && done[count].status === "missing") count++;
    if (count >= STREAK) out.push({ student, count, items: done.slice(0, count).map((r) => r.task) });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function oftenAbsent(students, grid) {
  return students
    .map((student) => ({ student, count: [...grid.get(student.id).values()].filter((r) => r.status === "absent").length }))
    .filter((x) => x.count >= OFTEN_ABSENT)
    .sort((a, b) => b.count - a.count);
}

// Where the class scores lowest, under HARD_BELOW: standards and learning
// targets (from standardScores), rubric criteria (each criterion on each
// piece of work), and whole pieces scored on a quick scale.
//   { standards: [{ standard, percent, pieces }], targets: [{ target, percent, pieces }],
//     criteria: [{ name, task, percent, scored }], pieces: [{ task, percent, scored }] }
export function hardestSpots(data, results) {
  const scores = standardScores(data, results);
  const low = (list) => list.filter((s) => s.percent < HARD_BELOW).sort((a, b) => a.percent - b.percent);
  const criteria = new Map();
  const pieces = new Map();
  for (const r of results) {
    if (r.percent === null || !r.sub) continue;
    const scoring = itemScoring(r.task.item, data.targets);
    if (scoring.kind !== "rubric") {
      const entry = pieces.get(r.task.key) ?? { task: r.task, sum: 0, n: 0 };
      entry.sum += r.rawPercent;
      entry.n += 1;
      pieces.set(r.task.key, entry);
      continue;
    }
    const top = Math.max(0, ...scoring.levels.map((l) => l.value));
    if (!top) continue;
    for (const c of scoring.criteria) {
      const level = r.sub.scores?.[c.id];
      if (typeof level !== "number") continue;
      const key = `${r.task.key}|${c.id}`;
      const entry = criteria.get(key) ?? { name: c.name || "Criterion", task: r.task, sum: 0, n: 0 };
      entry.sum += level / top;
      entry.n += 1;
      criteria.set(key, entry);
    }
  }
  return {
    standards: low(scores.standards),
    targets: low(scores.targets),
    pieces: low([...pieces.values()].map((e) => ({ task: e.task, percent: round1(e.sum / e.n), scored: e.n }))),
    criteria: [...criteria.values()]
      .map((e) => ({ name: e.name, task: e.task, percent: round1((e.sum / e.n) * 100), scored: e.n }))
      .filter((c) => c.percent < HARD_BELOW)
      .sort((a, b) => a.percent - b.percent),
  };
}

// For each flag: who has it most, and which units collect it.
//   [{ flag, total, students: [{ student, count }], units: [{ name, count }] }]
export function flagPatterns(data, students, results) {
  const studentById = new Map(students.map((s) => [s.id, s]));
  return data.flags
    .map((flag) => {
      const perStudent = new Map();
      const perUnit = new Map();
      let total = 0;
      for (const r of results) {
        if (!r.sub?.flags?.includes(flag.id)) continue;
        total++;
        perStudent.set(r.studentId, (perStudent.get(r.studentId) ?? 0) + 1);
        const unit = r.task.unit ? r.task.unit.title || "Untitled folder" : "Classwork not in a folder";
        perUnit.set(unit, (perUnit.get(unit) ?? 0) + 1);
      }
      return {
        flag,
        total,
        students: [...perStudent.entries()].filter(([id]) => studentById.has(id)).map(([id, count]) => ({ student: studentById.get(id), count })).sort((a, b) => b.count - a.count),
        units: [...perUnit.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      };
    })
    .filter((p) => p.total > 0);
}
