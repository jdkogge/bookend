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
//     label:      labels: [{ id, x, y, text }], numbered spots on the
//                 image (x, y: 0–1 across and down) and their answers;
//                 wordBank: true prints the answers mixed up as a word
//                 bank (optional, off to start). 1 point per label.
//   image (any kind; needed for label): { id, bytes, type, width, height,
//     alt, size }. bytes: the picture itself, shrunk (an ArrayBuffer, as
//     scanFiles keeps them; backups turn it into text). alt: what it
//     shows, in words. size: how wide it prints (SIZES). A new picture
//     gets a new id, so saving can tell two pictures apart.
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
  { id: "label", label: "Label the image" },
];
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label ?? "Question";
export const isWritten = (kind) => kind === "short" || kind === "extended";

export const questionsOf = (item) => item?.questions ?? [];

export const newChoice = () => ({ id: newId(), text: "", right: false });
export const newPair = () => ({ id: newId(), text: "", match: "" });
export const newExtra = () => ({ id: newId(), text: "" });
export const newLabel = (x, y) => ({ id: newId(), x, y, text: "" });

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
  if (kind === "label") {
    q.labels ??= [];
    q.wordBank ??= false;
    if (question.kind !== kind && q.labels.length) q.points = q.labels.length;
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

// ── Labels: 1 point each ──
// Adding or removing a label changes the points too, unless they were
// set to something else by hand.
export function setLabels(question, labels) {
  const before = question.labels?.length ?? 0;
  if (question.points == null || question.points === before) question.points = labels.length;
  question.labels = labels;
}

// ── Images ──
export const SIZES = [
  { id: "small", label: "Small" },
  { id: "half", label: "Half width" },
  { id: "full", label: "Full width" },
];
const MAX_SIDE = 1600; // pixels: plenty for a printed page
const isHeic = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name ?? "");

// A picture file made ready to keep on a question: shrunk if big. PNGs
// (diagrams, screenshots) stay PNG so lines stay sharp; photos become JPEG.
// Throws an Error with a plain message if it can't be opened.
export async function readImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // also applies a photo's own rotation
  } catch {
    throw new Error(
      isHeic(file)
        ? "That’s an iPhone HEIC photo, which this browser can’t open. Save it as a JPEG or PNG first."
        : "That file couldn’t be opened as a picture.",
    );
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  let blob = file;
  if (scale < 1 || file.size > 1.5e6 || !/jpe?g|png|webp|gif/i.test(file.type)) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    const type = /png/i.test(file.type) ? "image/png" : "image/jpeg";
    blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
    if (!blob) throw new Error("That picture couldn’t be prepared.");
  }
  bitmap.close?.();
  return { id: newId(), bytes: await blob.arrayBuffer(), type: blob.type || "image/png", width, height, alt: "", size: "half" };
}
