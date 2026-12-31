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
//     short, extended: sample (for the answer key), and room to answer:
//                 lines (to write on), or with space: "blank", an empty
//                 area, spaceInches tall
//     sketch:     sample (what a good sketch shows), spaceInches: always
//                 an empty area to draw in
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

import { newId, get } from "./db.js";
import { saveItem } from "./classwork.js";
import { THINKING, blueprintAreas } from "./blueprint.js";

export const KINDS = [
  { id: "choice", label: "Multiple choice" },
  { id: "true-false", label: "True / false" },
  { id: "matching", label: "Matching" },
  { id: "blank", label: "Fill in the blank" },
  { id: "short", label: "Short answer", lines: 3 },
  { id: "extended", label: "Extended response", lines: 8 },
  { id: "sketch", label: "Sketch" },
  { id: "label", label: "Label the image" },
];
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label ?? "Question";
export const isWritten = (kind) => kind === "short" || kind === "extended" || kind === "sketch";

// Blank space: always for a sketch, or instead of writing lines (in inches; the most
// that fits on a page with its question).
export const SPACE_INCHES = 3;
export const MAX_SPACE_INCHES = 8;
export const hasBlankSpace = (q) => q.kind === "sketch" || (isWritten(q.kind) && q.space === "blank");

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

// A matching question from vocabulary words (each with a meaning): 1 point
// a pair, translations brought along. A copy: changing the vocabulary later
// doesn't change an assessment that may be printed or graded already.
export function matchingFrom(words) {
  const pairs = words.map((w) => ({
    ...newPair(),
    text: w.word.trim(),
    match: w.meaning.trim(),
    translations: Object.fromEntries(
      Object.entries(w.translations ?? {}).map(([code, t]) => [code, { ...(t.word && { text: t.word }), ...(t.meaning && { match: t.meaning }) }]),
    ),
  }));
  return asKind({ ...newQuestion(), kind: "matching", text: "Match each word to its meaning.", points: pairs.length, pairs }, "matching");
}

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
    if (kind === "sketch") q.spaceInches ??= SPACE_INCHES;
    else if (!q.lines || question.kind !== kind) q.lines = KINDS.find((k) => k.id === kind).lines;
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

// Take the picture off one question (Manage storage). One Undo step.
export async function removeQuestionImage(itemId, questionId) {
  const item = await get("assignments", itemId);
  const question = item?.questions?.find((q) => q.id === questionId);
  if (!question?.image) return;
  question.image = null;
  await saveItem(item, { label: "Delete image" });
}

// ── A mixed-up order that is always the same for the same question ──
// (Used by printing, and by the answer key in Grades, so both agree.)
function seeded(text) {
  let s = 2166136261;
  for (const ch of text) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// The list mixed up; never left in its written order when it has two or more.
export function mixedUp(list, seed) {
  const random = seeded(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  if (out.length > 1 && out.every((x, i) => x === list[i])) out.push(out.shift());
  return out;
}

const letter = (n) => String.fromCharCode(65 + n);

// The answer key of one question in one line, as the printed key has it:
// "B. Cone 6", "True", "1 C · 2 A", "1 rim · 2 neck", or the sample answer.
export function answerLine(q) {
  switch (q.kind) {
    case "choice": {
      const choices = (q.choices ?? []).filter((c) => c.text?.trim());
      return choices.map((c, i) => (c.right ? `${letter(i)}. ${c.text.trim()}` : null)).filter(Boolean).join(" · ");
    }
    case "true-false":
      return q.answer === true ? "True" : q.answer === false ? "False" : "";
    case "matching": {
      const pairs = (q.pairs ?? []).filter((p) => p.text?.trim() || p.match?.trim());
      const answers = [...pairs.map((p) => ({ id: p.id })), ...(q.extras ?? []).filter((x) => x.text?.trim()).map((x) => ({ id: x.id }))];
      const shown = mixedUp(answers, q.id);
      return pairs.map((p, i) => `${i + 1} ${letter(shown.findIndex((a) => a.id === p.id))}`).join(" · ");
    }
    case "blank":
      return blankAnswers(q.text).join(" · ");
    case "label":
      return (q.labels ?? []).map((l, i) => `${i + 1} ${l.text?.trim() || "?"}`).join(" · ");
    default:
      return q.sample?.trim() ?? "";
  }
}
