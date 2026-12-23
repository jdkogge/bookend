// The blueprint of a quiz or test: what it covers, and how many questions
// ask for which kind of thinking. Planned before writing the questions.
// No weights (Jesse, 2026-12-22): each question's points say how much it
// counts (see questions.js).
//
//   item.blueprint = { areas: [{ id, name, targetIds, counts }] }
//     name: a content area, typed ("Glazing")
//     targetIds: the learning target it's linked to (at most one)
//     counts: { remember, apply, analyze }, questions at each level
//
// Kept on the classwork itself, so copies, backups and deleting bring it
// along. It stays if the classwork's type changes, but only shows on
// quizzes and tests.

import { newId } from "./db.js";

export const THINKING = [
  { id: "remember", short: "Remember", label: "Remember / understand" },
  { id: "apply", short: "Apply", label: "Apply" },
  { id: "analyze", short: "Analyze", label: "Analyze / evaluate" },
];

export const hasBlueprint = (item) => item?.type === "quiz";
export const blueprintAreas = (item) => item?.blueprint?.areas ?? [];

// A new content area; given a learning target, named after it and linked.
export const newArea = (target = null) => ({
  id: newId(),
  name: target?.text ?? "",
  targetIds: target ? [target.id] : [],
  counts: {},
});

// What was typed in a number box: a whole number from 0 to max, or null if empty.
export function typedNumber(text, { max }) {
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n)) return null;
  return Math.floor(Math.min(max, Math.max(0, n)));
}

export const areaQuestions = (area) => THINKING.reduce((sum, t) => sum + (area.counts?.[t.id] ?? 0), 0);

// { questions, counts: { remember, apply, analyze } }
export function blueprintTotals(areas) {
  return {
    questions: areas.reduce((sum, a) => sum + areaQuestions(a), 0),
    counts: Object.fromEntries(THINKING.map((t) => [t.id, areas.reduce((sum, a) => sum + (a.counts?.[t.id] ?? 0), 0)])),
  };
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "3 content areas · 20 questions"
export function describeBlueprint(item) {
  const areas = blueprintAreas(item);
  if (!areas.length) return "Not started";
  const t = blueprintTotals(areas);
  return `${count(areas.length, "content area", "content areas")} · ${count(t.questions, "question", "questions")}`;
}
