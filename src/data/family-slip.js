// A folder's family slip: half a page that goes home, with a part the
// family cuts off and sends back (views/parts/family-slip.js).
//
//   unit.familySlips = [{ id, making, image, criteria, work, reply, translations }]
//     making: the message to families, in plain words; lines starting with
//     "-" print as bullets. criteria: whether the folder's success criteria
//     (learning targets) are listed under it. image: null, or a
//     picture kept the way an assessment question's is (see questions.js).
//     work: the student's part: "lines" to write on, space to "draw" (what
//     pre-K and kindergarten start with), or "none". reply: whether there's
//     a part to cut off and send back.
//     A list so translations.js can reach into it; there's one for now.
//     Missing until something is written.
//
// The rest is the same for every folder, the data setting "familySlip" =
//   { prompts, replies, contact, first }
//     prompts: what gets lines to write on, one per line of text.
//     replies: what the family can tick, one per line. An empty text leaves
//     that part off the slip.
//     first: "english" or "other", the language on top and larger.
// Translations of prompts and replies are kept with the other fixed words
// (print-words.js), by their English, so they're ready in every folder.

import { newId, getSetting, setDataSetting } from "./db.js";
import { words } from "./target-words.js";

const START = {
  prompts: "I made\nThe hardest part was\nAsk me about",
  replies: "We talked about this work.\nPlease contact me.",
  contact: "",
  first: "english",
};

export const linesOf = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// The fixed words on it, for the Translations window.
export const familyWords = (slip, settings) => [
  ...new Set([
    ...(slip.work === "lines" ? linesOf(settings.prompts) : slip.work === "draw" ? ["My drawing"] : []),
    ...(slip.criteria ? [words().Many] : []),
    ...(slip.reply ? [...linesOf(settings.replies), "Cut here and send back.", "Comments"] : []),
    "Name", "Class", "Contact",
  ]),
];

// The folder's success criteria, in the order of its learning goals.
export function familyTargets(unit, targets) {
  const ids = [...new Set([...unit.objectives.flatMap((o) => o.targetIds), ...unit.targetIds])];
  return ids.map((id) => targets.find((t) => t.id === id)).filter((t) => t?.text?.trim());
}

// A long list of success criteria doesn't start on the slip: too much to read.
export const newFamilySlip = (unit, targets) => ({ id: newId(), making: "", image: null, criteria: familyTargets(unit, targets).length <= 3, work: ["PK", "K"].includes(unit.grade) ? "draw" : "lines", reply: true });

// The folder's saved slip, or null. One saved before a choice existed gets
// that choice's usual start.
export function savedFamilySlip(unit, targets) {
  const slip = unit.familySlips?.[0];
  if (!slip) return null;
  const { criteria, work, reply } = newFamilySlip(unit, targets);
  slip.criteria ??= criteria;
  slip.work ??= work;
  slip.reply ??= reply;
  return slip;
}

export async function familySlipSettings() {
  const saved = (await getSetting("familySlip")) ?? {};
  return Object.fromEntries(Object.entries(START).map(([key, start]) => [key, saved[key] ?? start]));
}
export const saveFamilySlipSettings = (settings) => setDataSetting("familySlip", { ...settings });
