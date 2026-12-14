// Scripts (Teach): what happens in one class, minute by minute.
//
// A script belongs to one class on one folder day ("Clay figures, day 6"
// for 7A), so it comes back the next time that class is taught the folder.
// On a day with no folder running, it belongs to that class and date.
// Each class has its own script (7A and 7B can differ).
//
//   script:  { id, classId, unitId, day, date, title, sections,
//              prep, docs, done }
//            unitId + day on a folder day (date null), else date.
//            prep, docs: the script's own Preparation and Documents lines
//            (one per line, like Plans' materials).
//            done: { [date]: [line text] } what was ticked at each class
//            meeting, so ticks never carry over to the next meeting.
//   section: { id, title, transition, itemId, steps }
//            itemId: the classwork it was started from (or null).
//   step:    { id, min, lines: [{ kind, text, indent }] }
//            min: the teacher's estimate; 0 = not estimated yet. A line
//            ending in a number sets it instead (see "Minute marks").
//
// A section's minutes are the sum of its steps' minutes, so they always
// add up. New steps start with no minutes: the teacher types each step's
// estimate (number keys on Teach). The pure functions below return changed copies; save() stores
// a script as one Undo step.

import { getAll, put, putMany, write, newId } from "./db.js";
import { itemName } from "./classwork.js";

export const STORE = "scripts";

// The kinds of line, shown as a small word in the margin.
export const KINDS = [
  { id: "say", label: "Say", help: "what you say (shown in quotes)" },
  { id: "cue", label: "Cue", help: "an attention getter, “when I say go”" },
  { id: "do", label: "Do", help: "what happens" },
  { id: "cfu", label: "CFU", help: "a check for understanding" },
  { id: "job", label: "Job", help: "a classroom job: start with the job’s name" },
  { id: "out", label: "Out", help: "materials put on the tables: “Tool managers get pencils”" },
  { id: "away", label: "Away", help: "materials put away: “Tool managers put pencils away”" },
  { id: "pause", label: "Pause", help: "a pause" },
  { id: "note", label: "Note", help: "a reminder (in capitals)" },
];
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label ?? "Do";

export const listScripts = () => getAll(STORE);

export const saveScript = (script, label = "Change script") => put(STORE, script, { label });

export function deleteScript(script, label = "Delete script") {
  return write([STORE], (tx) => tx.objectStore(STORE).delete(script.id), { label });
}

// The folder a class's day belongs to: the first one running (not paused).
export const runningUnit = (units) => units.find((u) => !u.paused) ?? null;

// This class's script for the day, or null. units: from classDay().
export function findScript(scripts, classId, date, units) {
  const u = runningUnit(units);
  return (
    scripts.find((s) =>
      s.classId === classId && (u ? s.unitId === u.unit.id && s.day === u.day : !s.unitId && s.date === date),
    ) ?? null
  );
}

// An empty script for this class's day (not saved yet).
export function newScript(classId, date, units) {
  const u = runningUnit(units);
  return {
    id: newId(),
    classId,
    unitId: u ? u.unit.id : null,
    day: u ? u.day : null,
    date: u ? null : date,
    title: "",
    sections: [],
    prep: "",
    docs: "",
    done: {},
  };
}

// A copy of a script's plan (title, sections, Documents, Preparation) on
// another class's day: target is that day's script or newScript(). Ticks
// are never copied; times stay as they are (Jesse, 2026-12-11).
export function copyScript(source, target) {
  return {
    ...target,
    title: source.title ?? "",
    sections: source.sections.map(freshSection),
    prep: source.prep ?? "",
    docs: source.docs ?? "",
    done: {},
  };
}

// A copy of a step or section with new ids, so it can go into any script.
const freshStep = (st) => ({ ...st, id: newId(), lines: st.lines.map((l) => ({ ...l })) });
const freshSection = (sec) => ({ ...sec, id: newId(), steps: sec.steps.map(freshStep) });

// Paste one copied block (Teach's Copy block). clip: { kind: "step" or
// "section", block }. A step goes after the selected step (or at the end
// of the selected section; with nothing selected, at the end of the last
// section); a section goes after the selected one (or at the end).
// Returns { sections, pos } with the pasted block selected.
export function pasteBlock(sections, pos, clip) {
  const next = copy(sections);
  if (clip.kind === "section" || !next.length) {
    const sec = clip.kind === "section" ? freshSection(clip.block) : newSection("Class", [freshStep(clip.block)]);
    const at = pos ? pos.s + 1 : next.length;
    next.splice(at, 0, sec);
    return { sections: next, pos: clip.kind === "section" ? { s: at, t: null } : { s: at, t: 0 } };
  }
  const s = pos ? pos.s : next.length - 1;
  const t = pos?.t == null ? next[s].steps.length : pos.t + 1;
  next[s].steps.splice(t, 0, freshStep(clip.block));
  return { sections: next, pos: { s, t } };
}

// Several scripts saved as one Undo step (Copy to…).
export const saveScripts = (list, label = "Copy script") => putMany(STORE, list, { label });

export const newLine = (kind = "do", text = "", indent = 0) => ({ kind, text, indent });
export const newStep = (min = 0, lines = [newLine()]) => ({ id: newId(), min, lines });
export const newSection = (title = "New section", steps = [newStep()]) => ({ id: newId(), title, transition: false, itemId: null, steps });

// ── Minutes ───────────────────────────────
export const sectionMinutes = (sec) => sec.steps.reduce((sum, st) => sum + st.min, 0);
export const totalMinutes = (sections) => sections.reduce((sum, sec) => sum + sectionMinutes(sec), 0);

// ── Minute marks ──────────────────────────
// A line can end with how many minutes it takes (Jesse, 2026-12-12):
// "do: Find seats 2m" = lasts 2 minutes. Lines with no number fall within
// the next number typed, so "say: Morning message" followed by
// "do: Find seats 2m" share those 2 minutes. A step whose lines end in
// numbers lasts their total ("1m" and "3m" make a 4-minute step).
// The number needs an m after it ("2m", "2 m" or "2 min"), so "page 4" isn't
// read as a time; it must follow a space and end the line (1–300).
export function lineMark(text) {
  const m = String(text ?? "").match(/^(.*\S)\s+(\d{1,3})\s*m(?:in)?\.?\s*$/is);
  const min = m ? Number(m[2]) : 0;
  return min >= 1 && min <= 300 ? { text: m[1], min } : null;
}
// The total of the step's marks, or null when no line has one.
export function stepMark(step) {
  const marks = step.lines.map((ln) => lineMark(ln.text)).filter(Boolean);
  return marks.length ? marks.reduce((sum, mk) => sum + mk.min, 0) : null;
}
// Sections with each marked step's minutes set to its marks' total.
// Steps with no mark keep their typed minutes. Saved with every change, so
// the rest of Teach reads step.min as usual.
export function timeByMarks(sections) {
  return sections.map((sec) => {
    let changed = false;
    const steps = sec.steps.map((st) => {
      const min = stepMark(st);
      if (min == null || min === st.min) return st;
      changed = true;
      return { ...st, min };
    });
    return changed ? { ...sec, steps } : sec;
  });
}

// When each section and step starts, in minutes from the start of class.
export function layout(sections) {
  let at = 0;
  return sections.map((sec) => {
    const start = at;
    const steps = sec.steps.map((st) => {
      const s = { ...st, at };
      at += st.min;
      return s;
    });
    return { ...sec, at: start, min: at - start, steps };
  });
}

// ── Starting a script ─────────────────────
// One section per piece of the day's classwork, its question as the first
// line. No minutes yet. work: [{ item }].
export function sectionsFromWork(work) {
  if (!work.length) return blankSections();
  return work.map(({ item }) => ({
    ...newSection(itemName(item), [newStep(0, [newLine("do", item.prompt?.trim() ?? "")])]),
    itemId: item.id,
  }));
}

export const blankSections = () => [newSection("Class")];

// Set a step's minutes (0 = no estimate). Later steps move.
export function setMinutes(sections, pos, min) {
  const next = copy(sections);
  const step = next[pos.s]?.steps[pos.t];
  if (step) step.min = Math.max(0, Math.round(min));
  return next;
}

// ── Changing blocks (pure: return new sections) ──
const copy = (sections) => sections.map((sec) => ({ ...sec, steps: sec.steps.map((st) => ({ ...st, lines: [...st.lines] })) }));

// Every step in order, as { s, t } positions.
export function stepPositions(sections) {
  const list = [];
  sections.forEach((sec, s) => sec.steps.forEach((_, t) => list.push({ s, t })));
  return list;
}

// Make a step longer or shorter by `by` minutes. Pushing (the default) moves
// everything after it. With cut, a longer step takes its minutes from the
// steps after it instead, like a clip dragged over the next one on a video
// timeline: a step cut down to nothing is deleted (and so is its section if
// that leaves it empty). Returns { sections, removed: [step/section titles] }.
export function resizeStep(sections, pos, by, { cut = false } = {}) {
  const next = copy(sections);
  const step = next[pos.s]?.steps[pos.t];
  if (!step) return { sections, removed: [] };
  const min = Math.max(0, step.min + by);
  const grew = min - step.min;
  step.min = min;
  const removed = [];
  if (cut && grew > 0) {
    let left = grew;
    const cutDown = new Set(); // steps this cut took to nothing (not ones with no minutes yet)
    const after = stepPositions(next).filter((p) => p.s > pos.s || (p.s === pos.s && p.t > pos.t));
    for (const p of after) {
      if (!left) break;
      const st = next[p.s].steps[p.t];
      const take = Math.min(left, st.min);
      st.min -= take;
      left -= take;
      if (take && !st.min) cutDown.add(st);
    }
    for (const [s, sec] of next.entries()) {
      const kept = sec.steps.filter((st) => !cutDown.has(st));
      if (kept.length < sec.steps.length) {
        if (!kept.length) removed.push(`the section “${sec.title}”`);
        else removed.push(sec.steps.length - kept.length === 1 ? `a step in “${sec.title}”` : `${sec.steps.length - kept.length} steps in “${sec.title}”`);
      }
      next[s] = { ...sec, steps: kept };
    }
  }
  return { sections: next.filter((sec) => sec.steps.length), removed };
}

// Add a step after pos (or at the end of section s when t is null).
export function addStep(sections, pos, min = 0) {
  const next = copy(sections);
  if (!next.length) return { sections: [newSection("Class", [newStep(min)])], pos: { s: 0, t: 0 } };
  const s = Math.min(pos?.s ?? next.length - 1, next.length - 1);
  const t = pos?.t == null ? next[s].steps.length : pos.t + 1;
  next[s].steps.splice(t, 0, newStep(min));
  return { sections: next, pos: { s, t } };
}

// Add a section after section s (or at the end).
export function addSection(sections, s, min = 0) {
  const next = copy(sections);
  const at = s == null ? next.length : s + 1;
  next.splice(at, 0, newSection("New section", [newStep(min)]));
  return { sections: next, pos: { s: at, t: null } };
}

// Delete a step (its section too, when it was the only one), or a whole section.
export function removeBlock(sections, pos) {
  const next = copy(sections);
  if (pos.t == null || next[pos.s].steps.length === 1) next.splice(pos.s, 1);
  else next[pos.s].steps.splice(pos.t, 1);
  return next;
}

// Move a step up or down one place; at the edge of its section it moves
// into the section before or after. A section (t null) moves past its neighbor.
export function moveBlock(sections, pos, dir) {
  const next = copy(sections);
  if (pos.t == null) {
    const to = pos.s + dir;
    if (to < 0 || to >= next.length) return null;
    const [sec] = next.splice(pos.s, 1);
    next.splice(to, 0, sec);
    return { sections: next, pos: { s: to, t: null } };
  }
  const steps = next[pos.s].steps;
  const to = pos.t + dir;
  if (to >= 0 && to < steps.length) {
    [steps[pos.t], steps[to]] = [steps[to], steps[pos.t]];
    return { sections: next, pos: { s: pos.s, t: to } };
  }
  const s = pos.s + dir;
  if (s < 0 || s >= next.length) return null;
  const [step] = steps.splice(pos.t, 1);
  const t = dir < 0 ? next[s].steps.length : 0;
  next[s].steps.splice(t, 0, step);
  // A section left with no steps goes.
  if (!steps.length) {
    next.splice(pos.s, 1);
    return { sections: next, pos: { s: dir < 0 ? s : s - 1, t } };
  }
  return { sections: next, pos: { s, t } };
}

// Move section `from` into the gap `to` (0 = before the first section,
// sections.length = after the last), as when it is dragged there.
// Null when it would stay where it is.
export function moveSectionTo(sections, from, to) {
  if (to === from || to === from + 1) return null;
  const next = copy(sections);
  const [sec] = next.splice(from, 1);
  const at = to > from ? to - 1 : to;
  next.splice(at, 0, sec);
  return { sections: next, pos: { s: at, t: null } };
}

// ── Lines ─────────────────────────────────
// "say: Good morning" → kind say, text "Good morning". A colon is needed,
// so a line like "Do the warm-up" isn't mistaken for one.
const SHORTHAND = new RegExp(`^\\s*(${KINDS.map((k) => k.id).join("|")})\\s*:\\s*`, "i");
export function shorthand(text) {
  const m = text.match(SHORTHAND);
  return m ? { kind: m[1].toLowerCase(), text: text.slice(m[0].length) } : null;
}

// A job's name without a trailing "(s)": "Artwork manager(s)" → "Artwork manager".
const jobBase = (name) => name.trim().replace(/\s*\(s\)$/i, "");

// How much of t (lowercase) is this job's name: the name, or with "s" or
// "(s)" after it ("Artwork managers pass out…"); 0 when it isn't there.
function jobLength(t, job) {
  const base = jobBase(job.name).toLowerCase();
  if (!base) return 0;
  for (const name of [`${base}(s)`, `${base}s`, base])
    if (t.startsWith(name) && !/[a-z0-9]/i.test(t.charAt(name.length))) return name.length;
  return 0;
}

// A Job line starting with a job's name: { job, rest }. jobs: [{ name }].
// The longest name wins ("Line leader" over "Line").
export function jobAtStart(text, jobs) {
  const start = text.trimStart();
  const t = start.toLowerCase();
  const job = [...jobs].sort((a, b) => jobBase(b.name).length - jobBase(a.name).length).find((j) => jobLength(t, j));
  return job ? { job, rest: start.slice(jobLength(t, job)) } : null;
}

// The job a Job line's first letters could be finished as with Tab
// ("Art" → "Artwork manager(s)"), or null.
export function jobToFinish(text, jobs) {
  const t = text.trimStart().toLowerCase();
  if (!t || jobAtStart(text, jobs)) return null;
  return [...jobs].sort((a, b) => a.name.localeCompare(b.name)).find((j) => j.name.trim().toLowerCase().startsWith(t)) ?? null;
}

// ── Ticks (per class meeting) ─────────────
export const doneOn = (script, date) => new Set(script?.done?.[date] ?? []);
export function setDone(script, date, text, on) {
  const set = doneOn(script, date);
  if (on) set.add(text);
  else set.delete(text);
  return { ...script, done: { ...(script.done ?? {}), [date]: [...set] } };
}
