// The questions of a quiz or test, written after (or without) its
// blueprint. Quizzes are on paper: printed, then scanned and graded.
//
//   item.questions = [question], in the order they print
//   question: { id, kind, text, points, areaId, level, ... }
//     text:   what students read. For "blank", each answer is in
//             [brackets]: "Clay shrinks as it [dries]."
//     points: how much it counts (no weights: Jesse, 2026-12-22)
//     areaId: a content area of the blueprint (blueprint.js), or null
//     level:  a level of thinking (THINKING in blueprint.js), or null
//   and for each kind:
//     choice:     choices: [{ id, text, right }] (one or more right)
//     true-false: answer: true | false | null
//     matching:   pairs: [{ id, text, match }], extras: [{ id, text }]
//                 (extras are wrong answers; the matches are mixed up
//                 when printed)
//     short, extended: sample (for the answer key), lines (to write on)
//   Changing the kind keeps what the other kinds had, so changing back
//   brings it back.
//
// Kept on the classwork itself, so copies and backups bring them along.

import { newId } from "./db.js";
import { THINKING, blueprintAreas } from "./blueprint.js";

export const KINDS = [
  { id: "choice", label: "Multiple choice" },
  { id: "true-false", label: "True / false" },
  { id: "matching", label: "Matching" },
  { id: "blank", label: "Fill in the blank" },
  { id: "short", label: "Short answer", lines: 3 },
  { id: "extended", label: "Extended response", lines: 8 },
];
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label ?? "Question";
export const isWritten = (kind) => kind === "short" || kind === "extended";

export const questionsOf = (item) => item?.questions ?? [];

export const newChoice = () => ({ id: newId(), text: "", right: false });
export const newPair = () => ({ id: newId(), text: "", match: "" });
export const newExtra = () => ({ id: newId(), text: "" });

export const newQuestion = ({ areaId = null, level = null } = {}) => ({
  id: newId(),
  kind: "choice",
  text: "",
  points: 1,
  areaId,
  level,
  choices: [newChoice(), newChoice(), newChoice(), newChoice()],
});

// The question made ready for a kind: anything that kind needs and is
// missing is added; nothing is taken away.
export function asKind(question, kind) {
  const q = { ...question, kind };
  if (kind === "choice" && !q.choices?.length) q.choices = [newChoice(), newChoice()];
  if (kind === "true-false" && q.answer === undefined) q.answer = null;
  if (kind === "matching") {
    if (!q.pairs?.length) q.pairs = [newPair(), newPair()];
    q.extras ??= [];
  }
  if (isWritten(kind)) {
    q.sample ??= "";
    if (!q.lines || question.kind !== kind) q.lines = KINDS.find((k) => k.id === kind).lines;
  }
  return q;
}

// "Clay shrinks as it [dries]." → ["dries"]
export const blankAnswers = (text) => [...(text ?? "").matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim());

// The question in one line, blanks shown as ___.
export const questionLine = (q) => (q.text ?? "").replace(/\[[^\]]*\]/g, "___").replace(/\s+/g, " ").trim();

export const pointsOf = (questions) => Math.round(questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0) * 100) / 100;

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "6 questions · 11 points"
export function describeQuestions(item) {
  const list = questionsOf(item);
  if (!list.length) return "None yet";
  return `${count(list.length, "question", "questions")} · ${count(pointsOf(list), "point", "points")}`;
}

// What the blueprint still asks for: one line per content area and level
// it plans questions for, with how many are written.
//   [{ area, level, want, have }]
export function stillToWrite(item) {
  const list = questionsOf(item);
  return blueprintAreas(item).flatMap((area) =>
    THINKING.filter((t) => (area.counts?.[t.id] ?? 0) > 0).map((level) => ({
      area,
      level,
      want: area.counts[level.id],
      have: list.filter((q) => q.areaId === area.id && q.level === level.id).length,
    })),
  );
}
