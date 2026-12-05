// Scoring for a piece of classwork: not graded, a quick scale, or a rubric.
//
// scoring: { kind: "none" }
//        | { kind: "quick", preset, levels }
//          preset "range" also has min and max: every whole number from
//          min to max is a level, labeled with just the number.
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
  { id: "range", label: "Simple range" },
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

// Older classwork may still use the 0–4 scale with words (Exceeds...).
// It keeps working, but new classwork gets a simple range instead.
export const OLD_QUICK_PRESETS = [{ id: "scale", label: "0–4 scale (older)", levels: DEFAULT_LEVELS }];

// The biggest range: 0–100 covers percentages.
export const RANGE_LIMIT = 100;

export function rangeLevels(min, max) {
  const levels = [];
  for (let v = max; v >= min; v--) levels.push({ value: v, label: String(v) });
  return levels;
}

// A simple range from min to max (whole numbers, kept in order and in bounds).
export function rangeScoring(min = 0, max = 4) {
  let lo = Math.round(Number(min) || 0);
  let hi = Math.round(Number(max) || 0);
  lo = Math.max(0, Math.min(RANGE_LIMIT, lo));
  hi = Math.max(0, Math.min(RANGE_LIMIT, hi));
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    // A range needs at least two numbers.
    if (hi < RANGE_LIMIT) hi++;
    else lo--;
  }
  return { kind: "quick", preset: "range", min: lo, max: hi, levels: rangeLevels(lo, hi) };
}

// A level's name for showing next to its number: nothing when the label is
// just the number again (as in a simple range).
export const levelWord = (level) => (level && String(level.label) !== String(level.value) ? level.label : "");

const copyLevels = (levels) => levels.map((l) => ({ ...l }));

export function newCriterion(name = "", targetIds = []) {
  return { id: newId(), name, targetIds, weight: 1, descriptors: {} };
}

export function quickScoring(presetId = "range") {
  if (presetId === "range") return rangeScoring(0, 4);
  const preset = [...QUICK_PRESETS, ...OLD_QUICK_PRESETS].find((p) => p.id === presetId && p.levels) ?? QUICK_PRESETS[1];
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
  if (type === "do-now" || type === "exit-ticket") return rangeScoring(0, 4);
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

// One line, e.g. "Rubric · 3 criteria · 4 (Exceeds) to 0 (Not yet) · up to 12 points".
// A level whose label is just its number shows the number once.
export function describeScoring(scoring) {
  if (!scoring || scoring.kind === "none") return "Not graded";
  const levels = sortLevels(scoring.levels);
  const named = (l) => (String(l.label).trim() === String(l.value) ? `${l.value}` : `${l.value} (${l.label})`);
  const range = `${named(levels[0])} to ${named(levels[levels.length - 1])}`;
  if (scoring.kind === "quick" && scoring.preset === "range") return `Simple range · ${levels[levels.length - 1].value} to ${levels[0].value}`;
  if (scoring.kind === "quick") return `Quick scale · ${range}`;
  const n = scoring.criteria.length;
  const max = maxScore(scoring);
  return `Rubric · ${n} ${n === 1 ? "criterion" : "criteria"} · ${range} · up to ${max} ${max === 1 ? "point" : "points"}`;
}
