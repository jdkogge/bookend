// What the teacher calls the "I can…" statements tied to standards:
// "Learning targets" or "Success criteria" (Setup → Standards). The data is
// the same either way (the "targets" store); only the words on screen change.
//
// Labels are built synchronously all over the app, so the choice is kept in
// memory here: main.js loads it before the first page draws, and it reloads
// when the setting changes, a backup is imported, or Undo runs.
//
// Use words() for the current wording:
//   one / many     "learning target" / "learning targets"
//   One / Many     "Learning target" / "Learning targets"
//   short / shorts "target" / "targets" (for tight spots; success criteria
//                  stay "success criterion/criteria" so they're never
//                  confused with a rubric's criteria)
//   Short / Shorts the same, capitalized
//   count(n)       "1 learning target", "3 success criteria"

import { getSetting, setDataSetting } from "./db.js";

export const TARGET_WORD_CHOICES = [
  { value: "targets", label: "Learning targets" },
  { value: "criteria", label: "Success criteria" },
];

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function build(one, many, short, shorts) {
  return {
    one, many, short, shorts,
    One: cap(one), Many: cap(many), Short: cap(short), Shorts: cap(shorts),
    count: (n) => `${n} ${n === 1 ? one : many}`,
  };
}

const WORDS = {
  targets: build("learning target", "learning targets", "target", "targets"),
  criteria: build("success criterion", "success criteria", "success criterion", "success criteria"),
};

let current = "targets";

export const words = () => WORDS[current];
export const targetWordChoice = () => current;

// Fires "targetwordschange" when the wording is (re)loaded, so open screens
// can redraw their labels.
export async function loadTargetWords() {
  current = (await getSetting("targetsWord")) === "criteria" ? "criteria" : "targets";
  document.dispatchEvent(new CustomEvent("targetwordschange"));
}

export async function setTargetWordChoice(value) {
  current = value === "criteria" ? "criteria" : "targets";
  await setDataSetting("targetsWord", current);
}

// Keep in step with imports, merges and Undo.
document.addEventListener("settingschange", (event) => {
  const name = event.detail?.name;
  if (name === "all" || name === "targetsWord") loadTargetWords().catch(() => {});
});
document.addEventListener("undoapplied", () => loadTargetWords().catch(() => {}));
