// Grading options: optional rules that change how scores count in Data
// and in exported grades. The Grades page always shows the levels as
// given; these rules only adjust the numbers that add up.
//
// The setting "grading" (Setup → Grading):
//   { missing: "zero" | "percent" | "skip", missingPercent, minimum }
//     missing: what missing work counts as: 0% (the default), a set
//              percent (missingPercent), or not counted at all (like absent)
//     minimum: null (off), or a percent no score counts below
//
// A curve belongs to one piece of classwork in one class, saved on the
// classwork: item.curves = { [classId]: { kind: "add", amount } | { kind: "top" } }
//   add: add this many percentage points
//   top: scale so the class's top score becomes 100%
// Curved scores never go above 100%.
//
// Order: raw percent → curve → minimum.

import { getSetting, setDataSetting, write } from "./db.js";

export const DEFAULT_GRADING = { missing: "zero", missingPercent: 50, minimum: null };

export async function loadGrading() {
  return { ...DEFAULT_GRADING, ...((await getSetting("grading")) ?? {}) };
}

// Has the teacher looked at and saved the grading options? (Getting started)
export const gradingChosen = async () => Boolean(await getSetting("grading"));

export const saveGrading = (values) => setDataSetting("grading", { ...DEFAULT_GRADING, ...values });

const clampPercent = (n) => Math.min(100, Math.max(0, Number(n) || 0));

export const curveFor = (item, classId) => item?.curves?.[classId] ?? null;

// In words, for hover text and the curve box: "curved +10", "scaled to top".
export function curveWords(curve) {
  if (!curve) return "";
  return curve.kind === "top" ? "scaled so the top score is 100%" : `curved +${curve.amount}`;
}

// One score after the curve and the minimum.
//   adjustPercent(62, { curve: { kind: "add", amount: 10 }, top: 90, grading })
//   -> { percent: 72, notes: ["curved +10"] }
export function adjustPercent(raw, { curve = null, top = null, grading = DEFAULT_GRADING }) {
  let percent = raw;
  const notes = [];
  if (curve?.kind === "add" && Number(curve.amount)) {
    percent = Math.min(100, percent + Number(curve.amount));
    notes.push(curveWords(curve));
  } else if (curve?.kind === "top" && top > 0 && top < 100) {
    percent = Math.min(100, (percent * 100) / top);
    notes.push(curveWords(curve));
  }
  if (grading.minimum !== null && grading.minimum !== undefined && percent < grading.minimum) {
    percent = clampPercent(grading.minimum);
    notes.push(`minimum ${percent}%`);
  }
  return { percent, notes };
}

// What a missing piece of work counts as in an overall grade: a percent,
// or null when it doesn't count.
export function missingCredit(grading = DEFAULT_GRADING) {
  if (grading.missing === "skip") return null;
  if (grading.missing === "percent") return clampPercent(grading.missingPercent);
  return 0;
}

// Save (or, with null, remove) the curve on one piece of classwork for one class.
export async function saveCurve(itemId, classId, curve) {
  await write(["assignments"], async (tx) => {
    const store = tx.objectStore("assignments");
    const item = await store.get(itemId);
    if (!item) return;
    const { [classId]: _old, ...curves } = item.curves ?? {};
    if (curve) curves[classId] = curve;
    await store.put({ ...item, curves, updatedAt: new Date().toISOString() });
  }, { label: curve ? "Curve" : "Remove curve" });
}
