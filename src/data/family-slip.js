// A folder's family slip: half a page that goes home, with a part the
// family cuts off and sends back (views/parts/family-slip.js).
//
//   unit.familySlips = [{ id, making, ask, image, translations }]
//     making: what the class is making and learning, in plain words.
//     ask: a question for the family to ask at home. image: null, or a
//     picture kept the way an assessment question's is (see questions.js).
//     A list so translations.js can reach into it; there's one for now.
//     Missing until something is written.
//
// Which parts print, and how to reach the teacher, are the same for every
// folder: the data setting "familySlip" = { parts: { [id]: on }, contact }.

import { newId, getSetting, setDataSetting } from "./db.js";

// In printing order. label: in the window. text: on the paper (a fixed
// word, translated in print-words.js).
export const PARTS = [
  { id: "making", group: "For the family", label: "What we’re making", on: true },
  { id: "image", group: "For the family", label: "Picture", on: true },
  { id: "ask", group: "For the family", label: "Ask your child", on: true },
  { id: "contact", group: "For the family", label: "How to reach me", on: true },
  { id: "note", group: "For the family", label: "Room for a note from me", on: false },
  { id: "made", group: "The student writes", label: "I made…", text: "I made", on: true },
  { id: "hardest", group: "The student writes", label: "The hardest part was…", text: "The hardest part was", on: true },
  { id: "about", group: "The student writes", label: "Ask me about…", text: "Ask me about", on: true },
  { id: "talked", group: "The family sends back", label: "We talked about this work", text: "We talked about this work.", on: true },
  { id: "call", group: "The family sends back", label: "Please contact me", text: "Please contact me.", on: true },
  { id: "share", group: "The family sends back", label: "A skill or tradition to share", text: "I have a skill or tradition to share.", on: true },
  { id: "comment", group: "The family sends back", label: "Comment or question", text: "Comments, in any language", on: true },
];
export const partsIn = (group) => PARTS.filter((p) => p.group === group);

// The fixed words on it, for the Translations window.
export const FAMILY_WORDS = ["Name", "Class", "For your family", "Ask your child", "From your child", "Teacher’s note", "Contact", "Family reply", "Cut here and send back.", ...PARTS.map((p) => p.text).filter(Boolean)];

// A new slip starts from the folder's first two learning targets.
export const newFamilySlip = (unit, targets) => {
  const ids = [...new Set([...unit.objectives.flatMap((o) => o.targetIds), ...unit.targetIds])];
  const texts = ids.map((id) => targets.find((t) => t.id === id)?.text?.trim()).filter(Boolean);
  return { id: newId(), making: texts.slice(0, 2).join("\n"), ask: "", image: null };
};

export async function familySlipSettings() {
  const saved = (await getSetting("familySlip")) ?? {};
  return { contact: saved.contact ?? "", parts: Object.fromEntries(PARTS.map((p) => [p.id, saved.parts?.[p.id] ?? p.on])) };
}
export const saveFamilySlipSettings = (settings) => setDataSetting("familySlip", settings);
