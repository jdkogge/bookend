// Scoring for a piece of classwork: not graded, a quick scale, or a rubric.
//
// scoring: { kind: "none" }
//        | { kind: "quick", preset, levels }
//        | { kind: "rubric", levels, criteria }
//   levels:   [{ value: 4, label: "Exceeds" }, ...]  highest first. Words
//             always map to a number, so scores can be added up.
//   criteria: [{ id, name, targetIds, weight, descriptors: { "4": "...", ... } }]
//             weight multiplies a criterion's score (1 = normal).

import { newId } from "./db.js";

export const DEFAULT_LEVELS = [
  { value: 4, label: "Exceeds" },
  { value: 3, label: "Meets" },
  { value: 2, label: "Approaching" },
  { value: 1, label: "Beginning" },
  { value: 0, label: "Not yet" },
];

export const QUICK_PRESETS = [
  { id: "scale", label: "0–4 scale", levels: DEFAULT_LEVELS },
  {
    id: "cpm",
    label: "Complete / partial / missing",
    levels: [
      { value: 2, label: "Complete" },
      { value: 1, label: "Partial" },
      { value: 0, label: "Missing" },
    ],
  },
];

const copyLevels = (levels) => levels.map((l) => ({ ...l }));

export function newCriterion(name = "", targetIds = []) {
  return { id: newId(), name, targetIds, weight: 1, descriptors: {} };
}

export function quickScoring(presetId = "scale") {
  const preset = QUICK_PRESETS.find((p) => p.id === presetId) ?? QUICK_PRESETS[0];
  return { kind: "quick", preset: preset.id, levels: copyLevels(preset.levels) };
}

// A new rubric starts with one criterion per learning target the work
// covers (named after the target), or one blank criterion.
export function rubricScoring(targets = []) {
  return {
    kind: "rubric",
    levels: copyLevels(DEFAULT_LEVELS),
    criteria: targets.length ? targets.map((t) => newCriterion(t.text, [t.id])) : [newCriterion("Criterion 1")],
  };
}

// What a type of classwork starts with if no scoring was chosen yet.
export function defaultScoring(type, targets = []) {
  if (type === "do-now" || type === "exit-ticket") return quickScoring("scale");
  if (type === "lesson") return { kind: "none" };
  return rubricScoring(targets);
}

// The scoring to show for an item: its own, or its type's default.
export function scoringFor(item, targets = []) {
  return item.scoring ?? defaultScoring(item.type, targets);
}

export function sortLevels(levels) {
  return [...levels].sort((a, b) => b.value - a.value);
}

// Highest possible score: one quick-scale level, or the sum over criteria
// of (top level × weight).
export function maxScore(scoring) {
  if (!scoring || scoring.kind === "none" || !scoring.levels?.length) return 0;
  const top = Math.max(...scoring.levels.map((l) => l.value));
  if (scoring.kind === "quick") return top;
  return scoring.criteria.reduce((sum, c) => sum + top * (Number(c.weight) || 0), 0);
}

// A problem to fix before saving, or null.
export function checkScoring(scoring) {
  if (scoring.kind === "none") return null;
  if (!scoring.levels.length) return "Add at least one level.";
  if (scoring.levels.some((l) => !Number.isFinite(Number(l.value)) || l.value === "")) return "Every level needs a number.";
  const values = scoring.levels.map((l) => Number(l.value));
  if (new Set(values).size !== values.length) return "Two levels have the same number. Each level needs its own.";
  if (scoring.levels.some((l) => !String(l.label).trim())) return "Every level needs a label (a word or the number itself).";
  if (scoring.kind === "rubric") {
    if (!scoring.criteria.length) return "Add at least one criterion.";
    if (scoring.criteria.some((c) => !c.name.trim())) return "Every criterion needs a name.";
    if (scoring.criteria.some((c) => !(Number(c.weight) > 0))) return "Weights must be more than 0.";
  }
  return null;
}

// One line, e.g. "Rubric · 3 criteria · 4 Exceeds to 0 Not yet · up to 12 points".
export function describeScoring(scoring) {
  if (!scoring || scoring.kind === "none") return "Not graded";
  const levels = sortLevels(scoring.levels);
  const range = `${levels[0].value} ${levels[0].label} to ${levels[levels.length - 1].value} ${levels[levels.length - 1].label}`;
  if (scoring.kind === "quick") return `Quick scale · ${range}`;
  const n = scoring.criteria.length;
  const max = maxScore(scoring);
  return `Rubric · ${n} ${n === 1 ? "criterion" : "criteria"} · ${range} · up to ${max} ${max === 1 ? "point" : "points"}`;
}
