// Grades: what each student got on each piece of graded classwork.
//
// submission: { id, itemId, classId, studentId, status, scores, note, flags, gradedAt }
//   status:  null (normal), "missing", or "absent"
//   scores:  { [criterionId]: level number } for a rubric,
//            { quick: level number } for a quick scale,
//            { [questionId]: points } by question
//   note:    a private note about this student's work
//   flags:   [flagId] the teacher's flags on this work (see flags.js)
//
// Grades belong to a classwork item AND a class, because the same item is
// taught to several classes. They don't depend on the schedule: moving or
// unscheduling classwork keeps its grades.
//
// A "task" is one thing to grade: one graded item in one class.
//   { key, itemId, classId, item, unit, date, scheduled }
// (Later, scans will belong to a task too, wherever they're stored.)

import { getAll, getAllByIndex, write, newId } from "./db.js";
import { scoringFor, maxScore } from "./rubrics.js";
import { putWithRepeats } from "./repeats.js";
import { listPlacements, unitDates, effectiveDate } from "./scheduling.js";
import { loadSchedule } from "./schedule.js";

export const taskKey = (itemId, classId) => `${itemId}|${classId}`;

export async function listSubmissions(itemId, classId) {
  return (await getAllByIndex("submissions", "itemId", itemId)).filter((s) => s.classId === classId);
}

export const listAllSubmissions = () => getAll("submissions");

// The scoring an item is graded with. Default rubrics are built from the
// targets the item covers.
export function itemScoring(item, targets) {
  return scoringFor(item, item.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean));
}

export const isGraded = (item) => scoringFor(item).kind !== "none";

// Save one student's submission. If the item still uses its type's default
// scoring, that scoring is saved to the item in the same step, so the
// rubric's criteria keep the same ids from now on.
export async function saveSubmission(submission, { item, scoring, label = "Grade" }) {
  const record = { ...submission, id: submission.id ?? newId(), updatedAt: new Date().toISOString() };
  await write(
    item.scoring ? ["submissions"] : ["submissions", "assignments"],
    async (tx) => {
      if (!item.scoring) {
        item.scoring = scoring;
        await putWithRepeats(tx, { ...item, scoring, updatedAt: record.updatedAt });
      }
      await tx.objectStore("submissions").put(record);
    },
    { label },
  );
  return record;
}

// Save several submissions in one step (one Undo).
export async function saveSubmissions(records, { item, scoring, label }) {
  const now = new Date().toISOString();
  const saved = records.map((r) => ({ ...r, id: r.id ?? newId(), updatedAt: now }));
  await write(item.scoring ? ["submissions"] : ["submissions", "assignments"], async (tx) => {
    if (!item.scoring) {
      item.scoring = scoring;
      await putWithRepeats(tx, { ...item, scoring, updatedAt: now });
    }
    for (const r of saved) await tx.objectStore("submissions").put(r);
  }, { label });
  return saved;
}

// The criteria a student is scored on: the rubric's, or one "quick" score.
export function scoreSlots(scoring) {
  if (scoring.kind === "quick") return [{ id: "quick", name: "Score", weight: 1 }];
  if (scoring.kind === "rubric" || scoring.kind === "questions") return scoring.criteria;
  return [];
}

// { points, max, scored, of, done }
//   done: every criterion has a level, or the student is missing/absent.
export function summarize(submission, scoring) {
  const slots = scoreSlots(scoring);
  const scores = submission?.scores ?? {};
  const scoredSlots = slots.filter((c) => typeof scores[c.id] === "number");
  const points = scoredSlots.reduce((sum, c) => sum + scores[c.id] * (Number(c.weight) || 1), 0);
  const status = submission?.status ?? null;
  return {
    points,
    max: maxScore(scoring),
    scored: scoredSlots.length,
    of: slots.length,
    status,
    done: Boolean(status) || (slots.length > 0 && scoredSlots.length === slots.length),
  };
}

// Everything there is to grade: each graded item on each class where it's
// scheduled, dated by its last day (when the work is due). Items that have
// grades but aren't scheduled any more are listed too, without a date.
export async function listTasks() {
  const [placements, items, units, schedule, submissions] = await Promise.all([
    listPlacements(),
    getAll("assignments"),
    getAll("units"),
    loadSchedule(),
    getAll("submissions"),
  ]);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const tasks = new Map();
  const add = (item, classId, date) => {
    if (!item || !isGraded(item)) return;
    const key = taskKey(item.id, classId);
    const old = tasks.get(key);
    // An item scheduled twice for one class: use the later date.
    if (old && old.date && (!date || old.date >= date)) return;
    tasks.set(key, { key, itemId: item.id, classId, item, unit: unitById.get(item.unitId) ?? null, date, scheduled: true });
  };

  for (const p of placements) {
    if (p.kind === "item") {
      add(itemById.get(p.itemId), p.classId, effectiveDate(p, schedule).date);
    } else if (p.kind === "unit") {
      const unitItems = items.filter((i) => i.unitId === p.unitId);
      const dates = unitDates(p, unitItems, schedule);
      for (const item of unitItems) {
        const d = dates.items.get(item.id)?.dates ?? [];
        add(item, p.classId, d[d.length - 1] ?? null);
      }
    }
  }
  for (const s of submissions) {
    const key = taskKey(s.itemId, s.classId);
    const item = itemById.get(s.itemId);
    if (!tasks.has(key) && item && isGraded(item)) {
      tasks.set(key, { key, itemId: item.id, classId: s.classId, item, unit: unitById.get(item.unitId) ?? null, date: null, scheduled: false });
    }
  }
  return [...tasks.values()];
}
