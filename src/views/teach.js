// Teach: the script for one class on one day, kept open while teaching.
// Any day can be opened ahead to prepare it. (Scripts: data/scripts.js.)
//
// Left panel:  Timeline. The whole class always fits top to bottom:
//              sections only, sized by their minutes, clock times every
//              5 minutes, a now line during class. Click a section to go
//              to it in the script.
// Middle:      the day's title, the class and its time, then the script:
//              sections holding steps, each step a box of lines with a
//              kind (Say, Cue, Do, CFU, Job, Out, Away, Pause, Note) in
//              the margin. Out and Away lines say which materials go on
//              or off the tables, so each section shows what's on the
//              tables by its end (a material set's name, or "Clay
//              set", puts all its materials out), with a warning when two materials that
//              aren't used together (Setup → Materials) are out.
//              A material an Out line names that the app doesn't know yet
//              is added to the folder's Main materials when the step is
//              done (on a day with no folder, remembered with the
//              material sets), so it is known everywhere from then on.
//              A day with no script offers ways to start one.
// Right panel: Documents and Preparation (the script's own lines, things
//              to do ahead; ticks kept per class meeting; materials stay
//              in Plans and Setup),
//              jobs this week, who to check in with (private), day note.
// Student view: only the agenda, big.
//
// Keys: ←/→ previous/next class today · Shift+←/→ this class's other
//       meetings · Shift+G (Choose date… on the toolbar) any class and
//       day, or a past script · N now · ↑/↓ step, Shift+↑/↓ section · Enter change it
//       (Esc done) · A new step, Shift+A new section · = longer, - shorter
//       (later blocks move), + longer, cutting into the next block ·
//       Alt+↑/↓ move · Backspace delete · ⌘C / ⌘V (Ctrl on Windows) copy
//       the selected step or section and paste it into any script ·
//       K class check.

import { h, fill, keyed, autoGrow, enterSaves, whileConnected } from "../ui/dom.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { goTo } from "../ui/navigate.js";
import { isMac } from "../ui/selection.js";
import { isStudentView } from "../ui/student-view.js";
import { addDays, todayIso, formatWithWeekday, formatShort, formatTime } from "../data/dates.js";
import { unitDates, meetsOn, nextMeeting } from "../data/scheduling.js";
import { openPickDialog } from "../ui/pick-dialog.js";
import { getSetting, setSetting, write, SETTINGS_STORE } from "../data/db.js";
import { addToFolder } from "../data/fold-materials.js";
import { chooseTeachPrint, printScript } from "./parts/teach-print.js";
import { allSlipsForDay, slipLabel, sheetsFor, printSlips } from "./parts/slips.js";
import { openSlides } from "./parts/slides.js";
import { languageField, rememberPrintLanguage, loadPrintLanguage } from "./parts/print-language.js";
import { itemRows, slipWordRows, unitRows } from "../data/translations.js";
import { openGoToDay } from "./parts/go-to-day.js";
import { confirmAction } from "../ui/confirm.js";
import { isSchoolDay } from "../data/schedule.js";
import { classLabel } from "../data/classes.js";
import { unitName, itemName, typeLabel, isQuick } from "../data/classwork.js";
import { dayEntries, loadCalendarContext, listDayNotes, setDayNote } from "../data/calendar.js";
import { loadItineraryExtras, classDay, byPeriod } from "../data/itinerary.js";
import { listClassChecks, findCheck, folderTargetIds, checkDaysOf, mostHands } from "../data/class-checks.js";
import { words as targetWords } from "../data/target-words.js";
import { linesOf } from "./parts/checklist.js";
import { seatMark } from "./parts/class-jobs.js";
import { classNow } from "./parts/day-view.js";
import { openClassCheck } from "./parts/class-check.js";
import { checkMark } from "../ui/check-mark.js";
import {
  KINDS,
  kindLabel,
  listScripts,
  saveScript,
  findScript,
  newScript,
  layout,
  totalMinutes,
  sectionsFromWork,
  blankSections,
  stepPositions,
  resizeStep,
  setMinutes,
  addStep,
  addSection,
  removeBlock,
  moveBlock,
  moveSectionTo,
  shorthand,
  jobAtStart,
  jobToFinish,
  newLine,
  doneOn,
  setDone,
  runningUnit,
  copyScript,
  saveScripts,
  pasteBlock,
  lineMark,
  stepMark,
  timeByMarks,
} from "../data/scripts.js";

// A line's words without the minute number at its end ("Find seats 2m" → "Find seats").
const wordsOf = (ln) => lineMark(ln.text)?.text ?? ln.text;
import { loadMaterialSets, cachedMaterialSets, rememberMaterials, withKnown, newMaterialsIn, setMaterials, setNames, unique, baseName, sameMaterial, materialsIn, materialToFinish, clashes } from "../data/materials.js";

let view = null;
let pending = null; // { classId, date } to open next (from the Calendar)
// The step or section copied with Copy block: { kind, block, from }. Kept
// while the app is open, so it can be pasted on another class or day.
let clip = null;

// Open Teach on one class's day (a class name on the Calendar).
export function openTeach(classId, date) {
  pending = { classId, date };
  goTo("teach");
}

const toMinutes = (hhmm) => {
  const [hh, mm] = String(hhmm).split(":").map(Number);
  return hh * 60 + mm;
};
const clockText = (min) => formatTime(`${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
const DEFAULT_LENGTH = 45; // a class with no period in the bell schedule
const onTableKind = (kind) => kind === "out" || kind === "away";

// The materials of a class's day (its classwork and folder), then every
// other folder's and classwork's, every material in Setup's sets (and
// remembered from Out lines) and "not used together" pairs, then the
// sets' names (a set's name stands for all its materials). Out and Away
// lines know these names; Tab finishes them, the day's first.
// all: { units, standaloneItems } (the calendar context).
function dayMaterials(c, all) {
  if (!c) return [];
  const day = [...c.work.flatMap((w) => linesOf(w.item.materials)), ...c.units.filter((u) => !u.paused).flatMap((u) => linesOf(u.unit.materials))];
  const everywhere = [...(all?.units ?? []).flatMap((u) => linesOf(u.materials)), ...(all?.standaloneItems ?? []).flatMap((i) => linesOf(i.materials))];
  return unique([...day, ...everywhere, ...setMaterials(), ...cachedMaterialSets().apart.flat()]);
}
function knownMaterials(c, all) {
  const mats = dayMaterials(c, all);
  return unique([...mats, ...setNames(mats).keys()]);
}
// The materials a line's names put on (or take off) the tables: a set's
// name becomes every material in it.
function expandSets(c, all, names) {
  const sets = setNames(dayMaterials(c, all));
  return unique(names.flatMap((n) => sets.get(n) ?? [n]));
}

// The known materials in a line shown in bold.
function markMaterials(text, names) {
  const forms = names
    .flatMap((n) => {
      const b = baseName(n);
      return b ? [`${b}es`, `${b}s`, b] : [];
    })
    .sort((a, b) => b.length - a.length)
    .map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!forms.length) return text;
  return text.split(new RegExp(`\\b(${forms.join("|")})\\b`, "gi")).map((part, i) => (i % 2 ? h("strong", { class: "mat" }, part) : part));
}

function createView(showDetail, setPanels) {
  const left = h("div", { class: "tl-panel" });
  const main = h("div", { class: "teach" });

  let ctx = null;
  let extras = null;
  let scripts = [];
  let classChecks = [];
  let date = todayIso();
  let classId = null;
  let sel = null; // { s, t } (t null: a whole section)
  let editing = null; // { s, t } being changed (t null: the section's title)
  let draft = null; // the lines (or section) being changed
  let syncMin = () => {}; // greys out the step's minutes box while a line ends in a number
  let lastNow = null; // the step the now line was in, to scroll only when it moves

  const classOf = (id) => ctx?.classes.find((c) => c.id === id) ?? null;
  const className = (id) => (classOf(id) ? classLabel(classOf(id)) : "A deleted class");
  const dayWords = (d) => (d === todayIso() ? "today" : `on ${formatWithWeekday(d)}`);
  // Who has a job this week: students' names, or a table job's seat; null when nobody.
  const whoHas = (c, job) => {
    const row = c?.jobs.find((r) => r.job.id === job.id);
    return row ? (row.job.perTable ? seatMark(row.seat, c.seats) : row.students.map((x) => x.short ?? x.name).join(", ")) : null;
  };
  const jobMark = (c, job) => {
    const who = whoHas(c, job);
    return h("span", { class: "job" }, who ? [who, h("small", {}, ` · ${job.name.trim()}`)] : job.name.trim());
  };

  // What's on the tables, from the Out and Away lines in order: by the end
  // of each section ({ on, clash }) and after each step ("s:t" → on).
  function tablesOf(L, c) {
    const known = knownMaterials(c, ctx);
    const jobs = extras.jobData.jobs;
    let on = [];
    let any = false;
    const secs = [];
    const steps = new Map();
    L.forEach((sec, s) => {
      const clash = [];
      sec.steps.forEach((st, t) => {
        for (const ln of st.lines) {
          if (!onTableKind(ln.kind)) continue;
          any = true;
          const text = wordsOf(ln);
          const mats = expandSets(c, ctx, materialsIn(jobAtStart(text, jobs)?.rest ?? text, known));
          on = ln.kind === "out" ? unique([...on, ...mats]) : on.filter((n) => !mats.some((m) => sameMaterial(m, n)));
          for (const [a, b] of clashes(on)) if (!clash.some(([x, y]) => x === a && y === b)) clash.push([a, b]);
        }
        steps.set(`${s}:${t}`, on);
      });
      secs.push({ on, clash });
    });
    return { secs, steps, any };
  }

  // ── The day ────────────────────────────
  function classDaysOn(d) {
    if (!extras) return [];
    const c = { ...ctx, onlyClassIds: null };
    return (dayEntries([d], c).get(d) ?? []).map((e) => classDay(e, d, extras, c)).sort(byPeriod);
  }
  function current() {
    if (!classId) return null;
    const c = { ...ctx, onlyClassIds: new Set([classId]) };
    const entry = dayEntries([date], c).get(date)?.[0];
    return entry ? classDay(entry, date, extras, c) : null;
  }
  const lengthOf = (c) => (c?.period ? Math.max(1, toMinutes(c.period.end) - toMinutes(c.period.start)) : DEFAULT_LENGTH);
  const scriptOf = (c) => (c ? findScript(scripts, c.classId, date, c.units) : null);

  // Minutes into class right now, or null when it isn't going on.
  function nowMinute(c) {
    if (!c?.period || date !== todayIso()) return null;
    const d = new Date();
    const m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 - toMinutes(c.period.start);
    return m >= 0 && m < lengthOf(c) ? m : null;
  }
  function nowStep(L, m) {
    if (m == null) return null;
    for (const [s, sec] of L.entries())
      for (const [t, st] of sec.steps.entries()) if (m >= st.at && m < st.at + st.min) return { s, t };
    return null;
  }

  // ── Saving ─────────────────────────────
  // Saves at once in memory (so quick key presses add up), then in the database.
  function store(c, changes, label) {
    const before = scriptOf(c) ?? newScript(c.classId, date, c.units);
    const next = { ...before, ...changes };
    if (changes.sections) next.sections = timeByMarks(changes.sections);
    scripts = [...scripts.filter((s) => s.id !== next.id), next];
    saveScript(next, label);
    return next;
  }
  function setSections(c, sections, label) {
    store(c, { sections }, label);
  }
  // Where an Out line's new materials go: the running folder's Main
  // materials, or (no folder) the remembered list with the material sets.
  const newMaterialsHome = (c) => {
    const u = c ? runningUnit(c.units) : null;
    return u ? `Main materials of ${unitName(u.unit)}` : "remembered materials";
  };
  // The materials the Out lines name that aren't known yet.
  function freshMaterials(c, lines) {
    const known = knownMaterials(c, ctx);
    const jobs = extras.jobData.jobs;
    return unique(lines.filter((ln) => ln.kind === "out").flatMap((ln) => newMaterialsIn(jobAtStart(wordsOf(ln), jobs)?.rest ?? wordsOf(ln), known)));
  }
  // Saves the script and its new materials as one Undo step.
  function setSectionsWithMaterials(c, sections, label, fresh) {
    const before = scriptOf(c) ?? newScript(c.classId, date, c.units);
    const next = { ...before, sections: timeByMarks(sections) };
    scripts = [...scripts.filter((s) => s.id !== next.id), next];
    const u = runningUnit(c.units);
    if (u) addToFolder(u.unit, fresh); // known at once, before the database answers
    else rememberMaterials(fresh);
    write(
      ["scripts", "units"],
      async (tx) => {
        await tx.objectStore("scripts").put(next);
        if (u) {
          const unit = await tx.objectStore("units").get(u.unit.id);
          if (unit && addToFolder(unit, fresh)) await tx.objectStore("units").put({ ...unit, updatedAt: new Date().toISOString() });
        } else {
          const settings = tx.objectStore(SETTINGS_STORE);
          await settings.put(withKnown((await settings.get("materialSets")) ?? { sets: [], apart: [] }, fresh), "materialSets");
        }
      },
      { label },
    ).then(() => !u && document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "materialSets" } })));
    announce(`Added to ${newMaterialsHome(c)}: ${fresh.join(", ")}`);
  }

  // ── Opening ────────────────────────────
  function schoolDay(from, direction) {
    let d = from;
    for (let i = 0; i < 30 && !isSchoolDay(d, ctx.schedule.closed); i++) d = addDays(d, direction);
    return isSchoolDay(d, ctx.schedule.closed) ? d : from;
  }
  // The first day after (or before) `from` that any of these classes meets
  // (ids: a Set, or null for every class), about a year out; or null.
  function findMeeting(from, direction, ids = null) {
    for (let i = 1; i <= 400; i += 40) {
      const dates = Array.from({ length: 40 }, (_, k) => addDays(from, (i + k) * direction));
      const found = dayEntries(dates, { ...ctx, onlyClassIds: ids });
      const day = dates.find((d) => isSchoolDay(d, ctx.schedule.closed) && found.get(d)?.length);
      if (day) return day;
    }
    return null;
  }
  // The day to open on: today if a class meets, else the next day one
  // does, else (after the last day of school) the last day one did.
  function openingDay() {
    const today = todayIso();
    if (isSchoolDay(today, ctx.schedule.closed) && classDaysOn(today).length) return today;
    return findMeeting(today, 1) ?? findMeeting(today, -1) ?? schoolDay(today, 1);
  }
  function pickClass(d) {
    const list = classDaysOn(d);
    if (!list.length) return classId ?? ctx.classes[0]?.id ?? null;
    const now = d === todayIso() ? classNow(list) : null;
    if (now) return now.classId;
    return list.some((c) => c.classId === classId) ? classId : list[0].classId;
  }
  function goToClass(id, d) {
    finishEditing();
    classId = id;
    date = d;
    sel = null;
    lastNow = null;
    render({ follow: true });
  }

  // ── Moving around ──────────────────────
  function stepClass(direction) {
    const list = classDaysOn(date);
    if (!list.length) return cantDo(`No classes meet ${dayWords(date)}. {key:teach-go-to} goes to any class and day.`);
    const i = list.findIndex((c) => c.classId === classId);
    const next = i < 0 ? list[direction > 0 ? 0 : list.length - 1] : list[i + direction];
    if (!next) return cantDo(`That’s the ${direction < 0 ? "first" : "last"} class ${dayWords(date)}. {key:teach-${direction < 0 ? "prev" : "next"}-meeting} goes to this class’s ${direction < 0 ? "previous" : "next"} meeting.`);
    goToClass(next.classId, date);
  }
  function stepMeeting(direction) {
    if (!classOf(classId)) return cantDo("No class to follow yet. Add classes and a schedule in Setup.");
    const next = findMeeting(date, direction, new Set([classId]));
    if (!next) return cantDo(`${className(classId)} has no ${direction < 0 ? "earlier" : "later"} meeting. {key:teach-go-to} goes to another class.`);
    announce(`${className(classId)} · ${formatWithWeekday(next)}`);
    goToClass(classId, next);
  }
  // Any class, any day: last rotation's classes, or one months ahead.
  async function goToDay() {
    if (!ctx.classes.length) return cantDo("No classes yet. Add classes and a schedule in Setup.");
    finishEditing();
    const spot = await openGoToDay({
      classes: ctx.classes,
      schedule: ctx.schedule,
      classId: classOf(classId) ? classId : ctx.classes[0].id,
      date,
      scriptsFor: (id, dates) => {
        const ready = new Map();
        for (const [d, [entry]] of dayEntries(dates, { ...ctx, onlyClassIds: new Set([id]) })) {
          const script = entry ? findScript(scripts, id, d, entry.units) : null;
          if (script?.sections.length) ready.set(d, [script.title || "Untitled day"]);
        }
        return ready;
      },
    });
    if (spot) goToClass(spot.classId, spot.date);
  }
  function goNow() {
    const today = todayIso();
    const list = classDaysOn(today);
    const on = classNow(list, { onlyNow: true });
    if (on) return goToClass(on.classId, today);
    const next = classNow(list);
    if (next) {
      goToClass(next.classId, today);
      return announce(`No class is going on right now. Next: ${className(next.classId)} at ${formatTime(next.period.start)}.`);
    }
    return cantDo(`No class is going on right now, and none later ${dayWords(today)}.`);
  }

  // ── Selecting ──────────────────────────
  function sectionsNow() {
    return scriptOf(current())?.sections ?? [];
  }
  function needScript() {
    const c = current();
    if (!c) return cantDo(`${className(classId)} doesn’t meet ${dayWords(date)}.`) && null;
    if (!sectionsNow().length) return cantDo("No script for this day yet. Choose how to start it in the middle.") && null;
    return c;
  }
  function select(next, { scroll = true } = {}) {
    sel = next;
    render();
    if (scroll) scrollToSel();
  }
  function moveSel(by) {
    if (!needScript()) return;
    const list = stepPositions(sectionsNow());
    let i = sel ? list.findIndex((p) => p.s === sel.s && p.t === sel.t) : -1;
    if (i < 0 && sel) i = list.findIndex((p) => p.s === sel.s) - (by > 0 ? 1 : 0);
    select(list[Math.max(0, Math.min(list.length - 1, i + by))]);
  }
  function moveSection(by) {
    if (!needScript()) return;
    const n = sectionsNow().length;
    const s = sel ? (by < 0 && sel.t != null ? sel.s : sel.s + by) : by > 0 ? 0 : n - 1;
    select({ s: Math.max(0, Math.min(n - 1, s)), t: null });
  }
  function scrollToSel() {
    if (!sel) return;
    const el = main.querySelector(sel.t == null ? `[data-sec="${sel.s}"]` : `.step[data-s="${sel.s}"][data-t="${sel.t}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }

  // ── Changing blocks ────────────────────
  function resize(by, { cut = false } = {}) {
    const c = needScript();
    if (!c) return;
    if (!sel) return cantDo("Select a step first ({key:teach-next-step}).");
    const L = sectionsNow();
    const pos = sel.t == null ? { s: sel.s, t: L[sel.s].steps.length - 1 } : sel;
    const step = L[pos.s].steps[pos.t];
    if (stepMark(step) != null) return cantDo(MARKED);
    if (by < 0 && step.min <= 0) return cantDo("This step has no minutes yet.");
    const { sections, removed } = resizeStep(L, pos, by, { cut });
    setSections(c, sections, by > 0 ? "Longer step" : "Shorter step");
    if (removed.length) {
      // Positions after a deleted block move up; keep the grown step selected.
      const id = step.id;
      sections.forEach((sec, s) => sec.steps.forEach((st, t) => st.id === id && (sel = sel.t == null ? { s, t: null } : { s, t })));
      announce(`Cut ${removed.join(" and ")} (it was covered). {key:undo} brings it back.`);
    }
    render();
  }
  const MARKED = "This step’s minutes come from the number ending its line (“do: Find seats 2m” = takes 2 minutes). {key:teach-edit} to change that number.";
  // Number keys type the selected step's minutes: 1 then 2 quickly makes 12.
  let typed = null; // { id, value, at }
  function typeMinute(digit) {
    const c = needScript();
    if (!c) return;
    if (!sel || sel.t == null) return cantDo("Select a step first ({key:teach-next-step}), then type its minutes.");
    const L = sectionsNow();
    const step = L[sel.s].steps[sel.t];
    if (stepMark(step) != null) return cantDo(MARKED);
    const now = Date.now();
    const more = typed && typed.id === step.id && now - typed.at < 1200 && typed.value * 10 + digit <= 300;
    const value = more ? typed.value * 10 + digit : digit;
    typed = { id: step.id, value, at: now };
    setSections(c, setMinutes(L, sel, value), "Step minutes");
    render();
  }
  function add(kind) {
    const c = current();
    if (!c) return cantDo(`${className(classId)} doesn’t meet ${dayWords(date)}.`);
    const L = sectionsNow();
    const r = kind === "section" || !L.length ? addSection(L, sel?.s ?? null) : addStep(L, sel);
    setSections(c, r.sections, kind === "section" ? "New section" : "New step");
    sel = r.pos;
    startEditing();
  }
  function move(dir) {
    const c = needScript();
    if (!c) return;
    if (!sel) return cantDo("Select a step or section first ({key:teach-next-step}).");
    const r = moveBlock(sectionsNow(), sel, dir);
    if (!r) return cantDo(`Already the ${dir < 0 ? "first" : "last"}.`);
    setSections(c, r.sections, sel.t == null ? "Move section" : "Move step");
    select(r.pos);
  }
  function removeSelected() {
    const c = needScript();
    if (!c) return;
    if (!sel) return cantDo("Select a step or section first ({key:teach-next-step}).");
    const L = sectionsNow();
    const whole = sel.t == null || L[sel.s].steps.length === 1;
    setSections(c, removeBlock(L, sel), whole ? "Delete section" : "Delete step");
    announce(`Deleted ${whole ? `the section “${L[sel.s].title}”` : "the step"}. {key:undo} brings it back.`);
    const n = stepPositions(removeBlock(L, sel)).length;
    sel = n ? (whole ? { s: Math.min(sel.s, L.length - 2), t: null } : { s: sel.s, t: Math.max(0, sel.t - 1) }) : null;
    render();
  }
  function start(how) {
    const c = current();
    const sections = how === "work" ? sectionsFromWork(c.work) : blankSections();
    setSections(c, sections, "Start script");
    sel = { s: 0, t: 0 };
    announce(`${how === "work" ? `Made ${sections.length} ${sections.length === 1 ? "section" : "sections"} from the day’s classwork. ` : ""}Select a step and type its minutes; each section adds them up.`);
    render();
  }

  // ── Copying ────────────────────────────
  // A class's day: { date, c (classDay), script (or null) }.
  function dayOf(id, d) {
    const entry = dayEntries([d], { ...ctx, onlyClassIds: new Set([id]) }).get(d)?.[0];
    const c = entry ? classDay(entry, d, extras, { ...ctx, onlyClassIds: new Set([id]) }) : null;
    return c ? { date: d, c, script: findScript(scripts, id, d, c.units) } : null;
  }
  // Where a copy for another class lands: that class's day of the same
  // folder (when it has the folder), else its meeting on this date (or
  // the next one). { date, c, script, noFolder } or null.
  function landing(id, u) {
    const p = u ? ctx.placements.find((x) => x.kind === "unit" && x.unitId === u.unit.id && x.classId === id) : null;
    if (p) {
      const d = unitDates(p, ctx.itemsByUnit.get(u.unit.id) ?? [], ctx.schedule).days[u.day - 1];
      const found = d ? dayOf(id, d) : null;
      if (found) return found;
    }
    const d = meetsOn(id, date, ctx.schedule) ? date : nextMeeting(id, date, ctx.schedule);
    const found = d ? dayOf(id, d) : null;
    return found ? { ...found, noFolder: Boolean(u) } : null;
  }
  const dayName = (c, d) => {
    const u = runningUnit(c.units);
    return u ? `${unitName(u.unit)}, day ${u.day} · ${formatShort(d)}` : `${formatShort(d)} only`;
  };
  const fitWords = (len, total) => (len === total ? `${len} min` : `${len} min, so ${Math.abs(len - total)} ${total > len ? "over" : "left"}`);

  async function copyTo() {
    const c = needScript();
    if (!c) return;
    const source = scriptOf(c);
    const u = runningUnit(c.units);
    const total = totalMinutes(source.sections);
    const spots = new Map();
    for (const k of ctx.classes) {
      if (k.id === c.classId) continue;
      const at = landing(k.id, u);
      if (at) spots.set(k.id, at);
    }
    if (!spots.size) return cantDo("No other class has a meeting to copy this script to. Add classes and a schedule in Setup.");
    const ids = await openPickDialog({
      title: "Copy this script to…",
      intro: `${source.title || "Untitled day"} · ${u ? `${unitName(u.unit)}, day ${u.day}` : formatShort(date)} · ${total} min. Copies keep their times; ticks aren’t copied.`,
      items: [...spots].map(([id, at]) => ({
        id,
        label: className(id),
        detail: [at.noFolder ? "doesn’t have this folder" : null, dayName(at.c, at.date), fitWords(lengthOf(at.c), total), at.script?.sections.length ? "has a script: it will be replaced" : null]
          .filter(Boolean)
          .join(" · "),
      })),
      searchPlaceholder: "Search classes",
    });
    if (!ids?.length) return;
    const chosen = ids.map((id) => ({ id, ...spots.get(id) }));
    const replacing = chosen.filter((x) => x.script?.sections.length);
    if (replacing.length) {
      const ok = await confirmAction({
        title: "Replace scripts?",
        message: `${replacing.map((x) => className(x.id)).join(", ")} already ${replacing.length === 1 ? "has a script" : "have scripts"} for that day. Replace ${replacing.length === 1 ? "it" : "them"} with this one? {key:undo} brings ${replacing.length === 1 ? "it" : "them"} back.`,
        confirmLabel: "Replace",
      });
      if (!ok) return;
    }
    const copies = chosen.map((x) => copyScript(source, x.script ?? newScript(x.id, x.date, x.c.units)));
    scripts = [...scripts.filter((sc) => !copies.some((k) => k.id === sc.id)), ...copies];
    await saveScripts(copies, copies.length === 1 ? "Copy script" : "Copy scripts");
    announce(`Copied to ${chosen.map((x) => className(x.id)).join(", ")}. {key:undo} takes it back.`);
  }

  // One step or section, copied to paste into any script (this one or
  // another class's or day's). Text picked with the mouse copies as usual.
  function copyBlock() {
    const picked = document.getSelection()?.toString() ?? "";
    if (picked.trim()) return navigator.clipboard?.writeText(picked).catch(() => {});
    const c = needScript();
    if (!c) return;
    if (!sel) return cantDo("Select a step or section first ({key:teach-next-step}), then copy it.");
    const sec = sectionsNow()[sel.s];
    clip = sel.t == null ? { kind: "section", block: structuredClone(sec) } : { kind: "step", block: structuredClone(sec.steps[sel.t]) };
    const what = clip.kind === "section" ? `the section “${sec.title}”` : "the step";
    announce(`Copied ${what}. Select where it goes, in this script or another class’s or day’s, and press {key:teach-paste-block}.`);
  }
  function pasteHere() {
    const c = current();
    if (!c) return cantDo(`${className(classId)} doesn’t meet ${dayWords(date)}.`);
    if (!clip) return cantDo("Nothing copied yet. Select a step or section and press {key:teach-copy-block}.");
    const r = pasteBlock(sectionsNow(), sel, clip);
    setSections(c, r.sections, clip.kind === "section" ? "Paste section" : "Paste step");
    select(r.pos);
    announce(`Pasted the ${clip.kind}. {key:undo} takes it back.`);
  }

  // Scripts that could start this empty day, the likeliest first: the same
  // folder day in other classes, this class's other days, then the rest.
  function copySources(c) {
    const u = runningUnit(c.units);
    const groups = [
      { label: "Same folder day, other classes", list: [] },
      { label: "This class, other days", list: [] },
      { label: "Other classes, other days", list: [] },
    ];
    const recent = (a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (a.unitId ?? "").localeCompare(b.unitId ?? "") || (b.day ?? 0) - (a.day ?? 0);
    for (const sc of [...scripts].sort(recent)) {
      if (!sc.sections?.length || !classOf(sc.classId)) continue;
      const sameDay = u && sc.unitId === u.unit.id && sc.day === u.day;
      if (sc.classId === c.classId && (sameDay || (!u && sc.date === date))) continue; // this day itself
      groups[sameDay ? 0 : sc.classId === c.classId ? 1 : 2].list.push(sc);
    }
    const unitById = new Map(ctx.units.map((x) => [x.id, x]));
    const where = (sc) => (sc.unitId ? `${unitById.has(sc.unitId) ? unitName(unitById.get(sc.unitId)) : "A folder"}, day ${sc.day}` : formatShort(sc.date));
    return groups
      .filter((g) => g.list.length)
      .map((g, i) => ({
        label: g.label,
        options: g.list.map((sc) => ({ id: sc.id, text: [g.label.startsWith("This class") ? null : className(sc.classId), where(sc), sc.title || null, `${totalMinutes(sc.sections)} min`].filter(Boolean).join(" · ") })),
      }));
  }
  function copyFrom(c, id) {
    const source = scripts.find((sc) => sc.id === id);
    if (!source) return cantDo("Choose a script to copy first.");
    store(c, copyScript(source, scriptOf(c) ?? newScript(c.classId, date, c.units)), "Copy script");
    sel = { s: 0, t: 0 };
    announce(`Copied from ${className(source.classId)}. The times stay as they were; select a step and type its minutes to change them.`);
    render();
  }

  // ── Printing ───────────────────────────
  // The class's meetings in the week ahead (for the Week ahead slide).
  function weekAhead(id) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(date, i);
      if (!isSchoolDay(d, ctx.schedule.closed)) continue;
      const day = classDaysOn(d).find((x) => x.classId === id);
      if (day) week.push({ date: d, day });
    }
    return week;
  }
  function agendaOf(c) {
    const start = c.period ? toMinutes(c.period.start) : null;
    return layout(scriptOf(c)?.sections ?? []).map((sec) => ({ time: start == null ? "" : clockText(start + sec.at), title: sec.title, min: sec.min }));
  }
  // A line's words as printed: a Say line in quotes, a Job line's holder in bold.
  function printParts(c, line) {
    const ln = { ...line, text: wordsOf(line) };
    if (ln.kind === "say") return `“${ln.text}”`;
    if (ln.kind !== "job" && !onTableKind(ln.kind)) return ln.text;
    const found = jobAtStart(ln.text, extras.jobData.jobs);
    if (!found) return ln.text;
    const who = whoHas(c, found.job);
    return who ? [h("span", { class: "sp-who" }, who), ` (${found.job.name.trim()})`, found.rest] : [h("span", { class: "sp-who" }, found.job.name.trim()), found.rest];
  }
  function programOf(c, script) {
    const L = layout(script.sections);
    const start = c.period ? toMinutes(c.period.start) : null;
    const at = (min) => (start == null ? `${min}′` : clockText(start + min));
    const u = runningUnit(c.units);
    const done = doneOn(script, date);
    const tables = tablesOf(L, c);
    const docs = [...c.work.filter((w) => isQuick(w.item.type)).map((w) => `${typeLabel(w.item.type)} slip (${itemName(w.item)})`), ...linesOf(script.docs)];
    return {
      title: script.title || "Untitled day",
      sub: [className(c.classId), c.period?.name, formatWithWeekday(date), c.period ? `${formatTime(c.period.start)}–${formatTime(c.period.end)}` : null, `${lengthOf(c)} min`, u ? `${unitName(u.unit)}, day ${u.day} of ${u.total}` : null]
        .filter(Boolean)
        .join(" · "),
      overview: L.map((sec) => ({ time: at(sec.at), title: sec.title, min: sec.min, transition: sec.transition })),
      total: totalMinutes(L),
      docs: docs.map((text) => ({ text, done: done.has(text) })),
      prep: unique(linesOf(script.prep)).map((text) => ({ text, done: done.has(text) })),
      jobs: c.jobs.map((r) => ({ name: r.job.name.trim(), who: whoHas(c, r.job) })),
      sections: L.map((sec, s) => ({
        title: sec.title,
        transition: sec.transition,
        when: sec.min ? `${sec.min} min · ${at(sec.at)}–${at(sec.at + sec.min)}` : "no minutes yet",
        // "nothing" only once something has been put away
        tables:
          tables.secs[s].on.length || tables.secs[s].clash.length || tables.secs.slice(0, s).some((x) => x.on.length)
            ? [`On tables: ${tables.secs[s].on.join(", ") || "nothing"}`, ...tables.secs[s].clash.map(([a, b]) => `⚠ ${a} and ${b} out together`)].join(" · ")
            : null,
        steps: sec.steps.map((st) => ({
          time: st.min || sec.steps.length > 1 ? at(st.at) : null,
          min: st.min,
          lines: st.lines.filter((ln) => ln.text.trim()).map((ln) => ({ kind: ln.kind, label: kindLabel(ln.kind), indent: ln.indent, parts: printParts(c, ln) })),
        })),
      })),
    };
  }
  async function print() {
    if (!extras) return cantDo("Still loading. Try again in a moment.");
    const c = current();
    if (!c) return cantDo(`${className(classId)} doesn’t meet ${dayWords(date)}. {key:teach-next-meeting} goes to its next meeting.`);
    finishEditing();
    const script = scriptOf(c);
    const slips = allSlipsForDay([c], { students: extras.grades.students, standards: extras.standards, targets: extras.targets, classes: ctx.classes });
    const saved = (await getSetting("teachPrint")) ?? {};
    // Slides and slips can have a translation under the English.
    const language = await languageField([...c.work.flatMap((w) => [...itemRows(w.item, extras.targets), ...slipWordRows(w.item, c.units.find((u) => u.unit.id === w.item.unitId)?.unit)]), ...c.units.filter((u) => !u.paused).flatMap((u) => unitRows(u.unit, extras.targets))]);
    const choice = await chooseTeachPrint({
      heading: `${className(c.classId)} · ${formatShort(date)}`,
      kind: saved.kind ?? "script",
      notes: Boolean(saved.notes),
      slides: (await getSetting("itinerarySlides")) ?? undefined,
      slips: slips.map((sl) => ({ key: sl.key, label: slipLabel(sl), students: sl.students, sheets: sheetsFor(sl) })),
      language,
    });
    if (!choice) return;
    if (language && choice.kind !== "script") await rememberPrintLanguage(language.value());
    const tr = await loadPrintLanguage(language?.value());
    setSetting("teachPrint", { kind: choice.kind, notes: choice.kind === "script" ? choice.notes : Boolean(saved.notes) });
    if (choice.kind === "slip") return printSlips(slips.filter((sl) => choice.keys.includes(sl.key)), tr);
    if (choice.kind === "slides") {
      setSetting("itinerarySlides", choice.slides);
      return openSlides(date, [c], choice.slides, { extras, weekFor: (x) => weekAhead(x.classId), agendaFor: agendaOf, tr });
    }
    if (!script?.sections.length) return cantDo("No script for this day yet. Start one in the middle, then print it.");
    printScript(programOf(c, script), { notes: choice.notes });
  }

  // ── Changing a step's words ────────────
  function startEditing() {
    if (!sel) {
      if (!needScript()) return;
      return cantDo("Select a step first ({key:teach-next-step}).");
    }
    const sec = sectionsNow()[sel.s];
    if (!sec) return;
    editing = { ...sel };
    draft = sel.t == null ? { title: sec.title, transition: Boolean(sec.transition) } : { min: sec.steps[sel.t].min, lines: sec.steps[sel.t].lines.map((l) => ({ ...l })) };
    if (draft.lines && !draft.lines.length) draft.lines.push(newLine());
    announce("Changing this {0} · {key:Escape} done".replace("{0}", sel.t == null ? "section" : "step"));
    render();
    const first = main.querySelector(".editing input[type=text], .editing textarea");
    first?.focus();
    // A section's title is picked whole (so typing replaces "New section"); a step's cursor goes to the end.
    if (first?.tagName === "INPUT") first.select();
    else first?.setSelectionRange(first.value.length, first.value.length);
  }
  function finishEditing() {
    if (!editing) return;
    const c = current();
    const L = sectionsNow();
    const at = editing;
    const d = draft;
    editing = null;
    draft = null;
    if (!c || !L[at.s]) return render();
    const next = L.map((sec) => ({ ...sec, steps: [...sec.steps] }));
    if (at.t == null) {
      next[at.s] = { ...next[at.s], title: d.title.trim() || "Untitled section", transition: d.transition };
    } else {
      const lines = d.lines.filter((l) => l.text.trim()).map((l) => ({ ...l, text: l.text.trim() }));
      next[at.s].steps[at.t] = { ...next[at.s].steps[at.t], min: Math.max(0, Math.round(Number(d.min) || 0)), lines };
    }
    const fresh = at.t == null ? [] : freshMaterials(c, next[at.s].steps[at.t].lines);
    announce("");
    if (fresh.length) setSectionsWithMaterials(c, next, "Change step", fresh);
    else if (JSON.stringify(next) !== JSON.stringify(L)) setSections(c, next, at.t == null ? "Change section" : "Change step");
    render();
  }

  // The lines of the step being changed, each a text box with its kind.
  function lineEditor() {
    const box = h("div", { class: "lines-edit" });
    const c = current();
    const jobs = extras.jobData.jobs;
    const known = knownMaterials(c, ctx);
    // What Tab finishes from the words before the cursor: a job's name at
    // the start (Job, Out and Away lines), or a material (Out and Away).
    // { from, text }: the words from `from` on become `text`.
    const finishOf = (ln, before) => {
      if (ln.kind !== "job" && !onTableKind(ln.kind)) return null;
      const job = jobToFinish(before, jobs);
      if (job) return { from: before.length - before.trimStart().length, text: job.name.trim() };
      if (!onTableKind(ln.kind)) return null;
      const mat = materialToFinish(before, known);
      return mat ? { from: mat.from, text: mat.name } : null;
    };
    // Under a Job, Out or Away line: what it recognized (the job and who
    // has it, the materials), or what Tab would finish.
    const jobHint = (ln) => {
      if (ln.kind !== "job" && !onTableKind(ln.kind)) return "";
      const found = jobAtStart(ln.text, jobs);
      const parts = [];
      if (found) {
        const who = whoHas(c, found.job);
        parts.push(h("span", {}, `✓ ${found.job.name.trim()}`, who ? [": ", who] : null));
      }
      if (onTableKind(ln.kind)) {
        const sets = setNames(dayMaterials(c, ctx));
        const mats = materialsIn(found?.rest ?? ln.text, known).map((n) => (sets.has(n) ? `${n} (${sets.get(n).join(", ")})` : n));
        if (mats.length) parts.push(`${found ? "" : "✓ "}${mats.join(", ")}`);
      }
      // New materials (not while Tab could finish a known one: "get pen" is on its way to "pencils").
      const next = finishOf(ln, ln.text);
      const fresh = ln.kind === "out" ? newMaterialsIn(found?.rest ?? ln.text, known) : [];
      if (fresh.length && !next) parts.push(`New: ${fresh.join(", ")} → added to ${newMaterialsHome(c)} when done`);
      if (next) parts.push(keyed(`{key:Tab} ${next.text}`));
      else if (onTableKind(ln.kind) && ln.text.trim() && !fresh.length && !materialsIn(ln.text, known).length)
        parts.push(ln.kind === "out" ? "No material recognized: name it after the verb (“get sponges”)" : "No material recognized");
      return parts.flatMap((p, i) => (i ? [" · ", p] : [p]));
    };
    // Everything under a line: the job/material hint, then its minute mark.
    const lineHint = (ln) => {
      const mark = lineMark(ln.text);
      const parts = jobHint({ ...ln, text: wordsOf(ln) }) || [];
      return mark ? [...parts, ...(parts.length ? [" · "] : []), `✓ takes ${mark.min} min`] : parts;
    };
    const draw = (focusAt = null, caret = null) => {
      syncMin();
      const top = window.scrollY;
      fill(box, draft.lines.map((ln, i) => lineRow(ln, i)));
      // Each box gets its height right away: while they're all one line
      // high the page is shorter, and the browser would scroll it up.
      for (const ta of box.querySelectorAll("textarea")) (ta.fit ? ta : autoGrow(ta)).fit?.();
      if (focusAt != null) {
        const ta = box.querySelectorAll("textarea")[focusAt];
        if (window.scrollY !== top) window.scrollTo(0, top);
        ta?.focus({ preventScroll: true });
        if (ta && caret != null) ta.setSelectionRange(caret, caret);
        keepInView(ta);
      }
    };
    // The line being typed stays on screen, with room under it.
    const keepInView = (ta) => ta?.closest(".line-edit")?.scrollIntoView({ block: "nearest" });
    const lineRow = (ln, i) => {
      const kind = h(
        "select",
        { class: "kind-pick", "aria-label": `Kind of line ${i + 1}` },
        KINDS.map((k) => h("option", { value: k.id, selected: k.id === ln.kind, title: k.help }, k.label)),
      );
      kind.addEventListener("change", () => (ln.kind = kind.value) && draw(i));
      const ta = h("textarea", { rows: 1, class: "line-text", "aria-label": `Line ${i + 1}`, placeholder: KINDS.find((k) => k.id === ln.kind)?.help }, ln.text);
      ta.addEventListener("input", () => {
        // The space typed after "say:" (once the kind has switched) isn't kept.
        if (!ln.text && !ta.value.trim()) ta.value = "";
        const sh = shorthand(ta.value);
        ln.text = sh ? sh.text : ta.value;
        fill(hint, lineHint(ln));
        syncMin();
        keepInView(ta);
        if (sh) {
          // "say:" typed at the start: the line becomes a Say line and the cursor stays put.
          ln.kind = sh.kind;
          draw(i, Math.max(0, ta.selectionStart - (ta.value.length - ln.text.length)));
        }
      });
      ta.addEventListener("keydown", (e) => {
        const at = ta.selectionStart;
        const atEnd = at === ta.value.length && ta.selectionEnd === at;
        if (e.key === "Escape") {
          e.preventDefault();
          finishEditing();
        } else if (e.key === "Enter" && !e.shiftKey) {
          // A new line after this one (the words after the cursor move to it).
          e.preventDefault();
          ln.text = ta.value.slice(0, at);
          draft.lines.splice(i + 1, 0, newLine(["job", "say", "out", "away"].includes(ln.kind) ? ln.kind : "do", ta.value.slice(ta.selectionEnd), ln.indent));
          draw(i + 1, 0);
        } else if (e.key === "Backspace" && at === 0 && ta.selectionEnd === 0 && i > 0) {
          // Joins this line to the one before.
          e.preventDefault();
          const prev = draft.lines[i - 1];
          const caret = prev.text.length;
          prev.text += ta.value;
          draft.lines.splice(i, 1);
          draw(i - 1, caret);
        } else if (e.key === "Tab" && !e.shiftKey && ta.selectionEnd === at && /^(\s|$)/.test(ta.value.slice(at)) && finishOf(ln, ta.value.slice(0, at))) {
          // Tab finishes a job's name or a material.
          e.preventDefault();
          const f = finishOf(ln, ta.value.slice(0, at));
          const after = ta.value.slice(at);
          const head = ta.value.slice(0, f.from) + f.text + (after ? "" : " ");
          ln.text = head + after;
          draw(i, head.length);
        } else if (e.key === "Tab") {
          e.preventDefault();
          ln.indent = Math.max(0, Math.min(3, ln.indent + (e.shiftKey ? -1 : 1)));
          draw(i, at);
        } else if (e.key === "ArrowUp" && at === 0 && i > 0) {
          e.preventDefault();
          draw(i - 1, draft.lines[i - 1].text.length);
        } else if (e.key === "ArrowDown" && atEnd && i < draft.lines.length - 1) {
          e.preventDefault();
          draw(i + 1, 0);
        }
      });
      autoGrow(ta);
      const hint = h("span", { class: "job-hint muted small" }, lineHint(ln));
      return h("div", { class: `line-edit kind-${ln.kind}`, style: `--indent:${ln.indent}` }, kind, ta, hint);
    };
    draw();
    return box;
  }

  // ── Drawing ────────────────────────────
  function render({ follow = false } = {}) {
    if (!ctx) return;
    const c = current();
    const sv = isStudentView();
    setPanels?.({ left: !sv && Boolean(c), right: !sv });
    if (sv) {
      fill(left);
      fill(main, h("h1", { class: "visually-hidden" }, "Teach"), agenda(c));
      return;
    }
    const script = scriptOf(c);
    const L = layout(script?.sections ?? []);
    const m = nowMinute(c);
    const ns = nowStep(L, m);
    renderTimeline(c, L, m);
    fill(main, h("h1", { class: "visually-hidden" }, "Teach"), heading(c, script, m), body(c, script, L, m, ns));
    renderPanel(c, script);
    // The script keeps the step going on now in view (when it moves on, or on N).
    const key = ns ? `${classId}:${ns.s}:${ns.t}` : null;
    if (ns && !editing && (follow || key !== lastNow)) main.querySelector(".step.now")?.scrollIntoView({ block: "center" });
    lastNow = key;
    if (editing) {
      const el = main.querySelector(".editing");
      if (el && !el.contains(document.activeElement)) el.querySelector("textarea, input[type=text]")?.focus();
    }
  }

  function heading(c, script, m) {
    if (!classOf(classId)) return h("div", { class: "t-head" }, h("h2", {}, "Teach"));
    const u = c?.units.find((x) => !x.paused);
    const len = lengthOf(c);
    const title = h("input", {
      type: "text",
      class: "t-title",
      value: script?.title ?? "",
      placeholder: "Untitled day",
      "aria-label": "The day’s title",
      disabled: !c,
    });
    enterSaves(title, () => title.blur());
    title.addEventListener("change", () => {
      if (c && title.value.trim() !== (script?.title ?? "")) store(c, { title: title.value.trim() }, "Day title");
    });
    // Two short lines instead of one long one: who and which day, then
    // the time, length and folder. Each piece stays whole when it wraps.
    const pieces = (list) => list.filter(Boolean).map((w, i) => [i ? " · " : null, h("span", { class: "nowrap" }, w)]);
    const who = pieces([className(classId), c?.period?.name, formatWithWeekday(date) + (date === todayIso() ? " (today)" : "")]);
    const time = pieces([c?.period ? `${formatTime(c.period.start)}–${formatTime(c.period.end)}` : null, c ? `${len} min` : null]);
    return h(
      "div",
      { class: "t-head" },
      h(
        "div",
        { class: "t-title-row" },
        title,
        m != null ? h("span", { class: "t-mode small" }, "● In class") : date > todayIso() ? h("span", { class: "t-mode small muted" }, "Preparing") : null,
        // By the title, not on the toolbar (it is full at 1093×520). Private: not in student view.
        c
          ? h(
              "span",
              { class: "t-head-actions private" },
              script?.sections.length ? h("button", { type: "button", class: "small-button", onclick: () => copyTo() }, "Copy to… ", keyed("{key:teach-copy}")) : null,
              h("button", { type: "button", class: "small-button", onclick: () => print() }, "Print… ", keyed("{key:teach-print}")),
            )
          : null,
      ),
      h(
        "p",
        { class: "t-sub small" },
        h("span", { class: "num" }, who),
      ),
      c
        ? h(
            "p",
            { class: "t-sub small" },
            h("span", { class: "num" }, time),
            h(
              "span",
              { class: "muted", title: u ? "This script belongs to this folder day and comes back the next time this class is taught it" : "No folder runs this day, so this script is for this date only" },
              " · ",
              h("span", { class: "nowrap" }, u ? `${unitName(u.unit)}, day ${u.day} of ${u.total}` : "this date only"),
            ),
          )
        : null,
      checkLines(c),
    );
  }

  // Under the heading, when a class check is planned for this folder day or
  // was taken: what's up, and its button. Two folders running: a line each.
  function checkLines(c) {
    const running = c?.units.filter((x) => !x.paused) ?? [];
    return running.map(({ unit, day }) => {
      const taken = findCheck(classChecks, c.classId, date, unit.id);
      if (!taken && !checkDaysOf(unit).includes(day)) return null;
      const hands = taken ? mostHands(taken) : 0;
      const text = taken ? `Class check taken · ${hands} ${hands === 1 ? "hand" : "hands"}` : `Class check planned ${date === todayIso() ? "today" : "this day"}`;
      return h(
        "p",
        { class: "t-check small" },
        h("span", { class: "num" }, checkMark(taken ? "all" : "none"), ` ${text}`, running.length > 1 ? h("span", { class: "muted" }, ` · ${unitName(unit)}`) : null),
        h("button", { type: "button", class: "small-button", onclick: () => classCheck() }, taken ? "Change class check… " : "Class check… ", keyed("{key:teach-class-check}")),
      );
    });
  }

  function body(c, script, L, m, ns) {
    const closed = ctx.schedule.closed.get(date) ?? null;
    if (!ctx.classes.length) return h("p", {}, "Add classes and a schedule in Setup to see them here.");
    if (!classOf(classId)) return h("p", { class: "muted" }, `No classes meet ${dayWords(date)}.`);
    if (closed) return h("p", { class: "muted" }, `No school: ${closed}`);
    if (!c) return h("p", { class: "muted" }, keyed(`${className(classId)} doesn’t meet ${dayWords(date)}. {key:teach-next-meeting} goes to its next meeting; Choose date… ({key:teach-go-to}) for any class and day.`));
    if (!L.length) return emptyDay(c);
    const start = c.period ? toMinutes(c.period.start) : null;
    const at = (min) => (start == null ? `${min}′` : clockText(start + min));
    const items = new Map(c.work.map((w) => [w.item.id, w.item]));
    const tables = tablesOf(L, c);
    const onTables = (on, clash) => [
      on.length ? `On tables: ${on.join(", ")}` : null,
      clash.map(([a, b]) => h("span", { class: "mat-clash" }, `⚠ ${a} and ${b} out together`)),
    ];
    const box = h(
      "div",
      { class: "script" },
      L.map((sec, s) => [
        h(
          "div",
          {
            class: `sec-head${sec.transition ? " transition" : ""}${sel?.s === s && sel.t == null ? " sel" : ""}${editing?.s === s && editing.t == null ? " editing" : ""}`,
            "data-sec": s,
            ...dragHandle(s, sec),
            onclick: () => !editing && select({ s, t: null }, { scroll: false }),
            ondblclick: () => {
              sel = { s, t: null };
              startEditing();
            },
          },
          editing?.s === s && editing.t == null ? sectionEditor() : h("h3", {}, sec.title),
          h("span", { class: "t num small" }, sec.min ? `${sec.min} min · ${at(sec.at)}–${at(sec.at + sec.min)}` : "no minutes yet"),
        ),
        sec.itemId && items.has(sec.itemId) ? h("p", { class: "sec-from small muted" }, `from ${typeLabel(items.get(sec.itemId).type)}: ${itemName(items.get(sec.itemId))}`) : null,
        tables.any && (tables.secs[s].on.length || tables.secs[s].clash.length)
          ? h("p", { class: "sec-tables small", title: "What’s on the tables by the end of this section (from the Out and Away lines)" }, onTables(tables.secs[s].on, tables.secs[s].clash))
          : null,
        sec.steps.map((st, t) => stepBox(c, sec, st, s, t, { m, ns, at, onTable: tables.any ? tables.steps.get(`${s}:${t}`) : null })),
      ]),
    );
    box.addEventListener("dragover", (e) => {
      if (dragSec == null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      markDrop(box, dropGap(box, e.clientY));
    });
    box.addEventListener("dragleave", (e) => {
      if (!box.contains(e.relatedTarget)) clearDropMarks();
    });
    box.addEventListener("drop", (e) => {
      if (dragSec == null) return;
      e.preventDefault();
      const r = moveSectionTo(L, dragSec, dropGap(box, e.clientY));
      dragSec = null;
      clearDropMarks();
      if (!r) return;
      setSections(c, r.sections, "Move section");
      select(r.pos, { scroll: false });
    });
    return box;
  }

  // ── Dragging a section ─────────────────
  // A section is dragged by its heading or any of its steps. It lands in the gap between
  // sections nearest the pointer (0 = before the first, n = after the
  // last); a line shows where. Alt+↑/↓ does the same from the keyboard.
  let dragSec = null; // the index of the section being dragged
  // A section's heading and steps all grab the whole section (so pressing
  // and moving on a step drags instead of selecting its words). Not while
  // anything is being changed, so the boxes can still select text.
  function dragHandle(s, sec) {
    if (editing) return {};
    const parts = () => main.querySelectorAll(`.sec-head[data-sec="${s}"], .step[data-s="${s}"]`);
    return {
      draggable: "true",
      ondragstart: (e) => {
        dragSec = s;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", sec.title);
        parts().forEach((el) => el.classList.add("dragging"));
      },
      ondragend: () => {
        dragSec = null;
        main.querySelectorAll(".dragging").forEach((el) => el.classList.remove("dragging"));
        clearDropMarks();
      },
    };
  }
  function dropGap(script, y) {
    const heads = [...script.querySelectorAll(".sec-head")];
    const lines = [...heads.map((el) => el.getBoundingClientRect().top), script.getBoundingClientRect().bottom];
    let best = 0;
    lines.forEach((top, i) => Math.abs(y - top) < Math.abs(y - lines[best]) && (best = i));
    return best;
  }
  function clearDropMarks() {
    main.querySelectorAll(".drop-here").forEach((el) => el.classList.remove("drop-here"));
    main.querySelector(".script.drop-end")?.classList.remove("drop-end");
  }
  function markDrop(script, gap) {
    clearDropMarks();
    // No line where the section already is: dropping there changes nothing.
    if (gap === dragSec || gap === dragSec + 1) return;
    const head = script.querySelectorAll(".sec-head")[gap];
    if (head) head.classList.add("drop-here");
    else script.classList.add("drop-end");
  }

  function sectionEditor() {
    const title = h("input", { type: "text", value: draft.title, "aria-label": "Section title" });
    title.addEventListener("input", () => (draft.title = title.value));
    title.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        finishEditing();
      }
    });
    const tr = h("input", { type: "checkbox", id: "sec-transition", checked: draft.transition });
    tr.addEventListener("change", () => (draft.transition = tr.checked));
    const box = h("span", { class: "sec-edit" }, title, h("label", { class: "small" }, tr, " Transition"));
    // Clicking away saves it, like a step. A click inside (the Transition
    // box; Safari doesn't focus a clicked checkbox) puts the cursor back
    // in the title, so Enter and Esc still finish it.
    const mine = editing;
    let pressing = false;
    box.addEventListener("pointerdown", () => (pressing = true));
    box.addEventListener("click", () => {
      pressing = false;
      if (!box.contains(document.activeElement) || document.activeElement === tr) title.focus();
    });
    box.addEventListener("focusout", () =>
      setTimeout(() => {
        if (editing === mine && !pressing && !box.contains(document.activeElement)) finishEditing();
      }),
    );
    return box;
  }

  function stepBox(c, sec, st, s, t, { m, ns, at, onTable }) {
    const isNow = ns?.s === s && ns.t === t;
    const done = m != null && st.at + st.min <= m;
    const isEditing = editing?.s === s && editing.t === t;
    // A step whose lines carry minute marks shows no time of its own: each
    // line says its minutes and the section heading says the total.
    const time = isNow
      ? h("b", {}, `now · ${Math.ceil(st.at + st.min - m)} min left`)
      : stepMark(st) != null
        ? null
        : st.min
        ? `${st.min} min · ${at(st.at)}`
        : h("span", { title: "Select the step and type its minutes" }, "– min");
    let content;
    if (isEditing) {
      const min = h("input", { type: "number", min: 0, max: 300, value: draft.min, class: "step-min num", "aria-label": "Minutes" });
      // A line ending in a number sets the minutes instead of this box.
      syncMin = () => {
        const marked = stepMark(draft) != null;
        min.disabled = marked;
        min.title = marked ? "Set by the number ending a line" : "";
      };
      syncMin();
      min.addEventListener("input", () => (draft.min = min.value));
      min.addEventListener("keydown", (e) => {
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          finishEditing();
        }
      });
      content = [
        h("div", { class: "st-time small" }, h("label", {}, min, " min"), h("span", { class: "muted" }, keyed(" · or end a line with how long it takes (“Find seats 2m”) · {key:Enter} new line · {key:Tab} indent · {key:Shift+Tab} undo indent · type “say:”, “cue:”, “cfu:”… to change a line’s kind · {key:Escape} done"))),
        lineEditor(),
      ];
    } else {
      let ran = 0; // the step's minute marks so far, for each line's "until" time
      content = [
        time ? h("span", { class: "st-time num small" }, time) : null,
        st.lines.some((ln) => ln.text.trim())
          ? st.lines.filter((ln) => ln.text.trim()).map((ln) => lineView(c, ln, (n) => at(st.at + (ran += n))))
          : h("p", { class: "muted small step-empty" }, keyed("Empty: {key:teach-edit} or double-click to write it.")),
        isNow && onTable?.length ? h("p", { class: "step-tables small muted" }, `On tables: ${onTable.join(", ")}`) : null,
      ];
    }
    const box = h(
      "div",
      {
        class: `step${sel?.s === s && sel.t === t ? " sel" : ""}${isNow ? " now" : ""}${done ? " done" : ""}${isEditing ? " editing" : ""}`,
        "data-s": s,
        "data-t": t,
        ...dragHandle(s, sec),
        onclick: () => !isEditing && !editing && select({ s, t }, { scroll: false }),
        ondblclick: () => {
          if (isEditing) return;
          finishEditing();
          sel = { s, t };
          startEditing();
        },
      },
      content,
    );
    // Clicking away from the step finishes it (only this edit, not a later one).
    if (isEditing) {
      const mine = editing;
      box.addEventListener("focusout", () =>
        setTimeout(() => {
          if (editing === mine && !box.contains(document.activeElement)) finishEditing();
        }),
      );
    }
    return box;
  }

  // One line of a step, as it reads while teaching.
  function lineView(c, ln, clock) {
    const mark = lineMark(ln.text);
    const said = mark ? mark.text : ln.text;
    let text = said;
    if (ln.kind === "say") text = `“${said}”`;
    if (ln.kind === "job" || onTableKind(ln.kind)) {
      const found = jobAtStart(said, extras.jobData.jobs);
      const rest = found ? found.rest : said;
      const words = onTableKind(ln.kind) ? markMaterials(rest, knownMaterials(c, ctx)) : rest;
      text = found ? [jobMark(c, found.job), words] : words;
    }
    // A line about the class check gets its button (only when a folder
    // is running: a day with no folder has no class check).
    const check = /class check/i.test(ln.text) && c.units.some((u) => !u.paused)
      ? h("button", { type: "button", class: "small-button inline-act", onclick: (e) => (e.stopPropagation(), classCheck()) }, "Class check…")
      : null;
    return h(
      "div",
      { class: `line kind-${ln.kind}`, style: `--indent:${ln.indent}` },
      h("span", { class: "k" }, kindLabel(ln.kind)),
      h("span", { class: "x" }, text, check ? [" ", check] : null),
      mark ? h("span", { class: "mark num small muted", title: `Takes ${mark.min} min` }, `${mark.min} min · until ${clock(mark.min)}`) : null,
    );
  }

  function emptyDay(c) {
    const len = lengthOf(c);
    const u = c.units.find((x) => !x.paused);
    const work = c.work.map((w) => `${typeLabel(w.item.type)}: ${itemName(w.item)}`).join(" · ");
    return h(
      "div",
      { class: "t-empty" },
      h("p", {}, `No script for ${u ? `day ${u.day} of ${unitName(u.unit)}` : "this day"} yet. ${len} minutes to fill.`),
      h(
        "button",
        { type: "button", class: "choice", disabled: !c.work.length, onclick: () => start("work") },
        h("strong", {}, "Start from the day’s classwork"),
        h("br"),
        h("span", { class: "muted small" }, c.work.length ? `One section for each piece: ${work}. Then type each step’s minutes.` : "No classwork this day."),
      ),
      h(
        "button",
        { type: "button", class: "choice", onclick: () => start("blank") },
        h("strong", {}, "Start blank"),
        h("br"),
        h("span", { class: "muted small" }, "One section, “Class”, to fill in."),
      ),
      copyFromChoice(c),
    );
  }

  function copyFromChoice(c) {
    const groups = copySources(c);
    if (!groups.length)
      return h("div", { class: "choice copy-from" }, h("strong", {}, "Copy from…"), h("br"), h("span", { class: "muted small" }, "No other scripts yet. Once one class has a script, it can be copied here."));
    const pick = h(
      "select",
      { id: "t-copy-from", "aria-label": "Script to copy" },
      groups.map((g) => h("optgroup", { label: g.label }, g.options.map((o) => h("option", { value: o.id }, o.text)))),
    );
    return h(
      "div",
      { class: "choice copy-from" },
      h("label", { for: "t-copy-from" }, h("strong", {}, "Copy from…")),
      h("div", { class: "copy-from-row" }, pick, h("button", { type: "button", class: "small-button", onclick: () => copyFrom(c, pick.value) }, "Copy")),
      h("span", { class: "muted small" }, "The likeliest first. The copy keeps its times; ticks aren’t copied."),
    );
  }

  // ── Left panel: the timeline ───────────
  function renderTimeline(c, L, m) {
    if (!c) return fill(left);
    const len = lengthOf(c);
    const total = L.reduce((sum, sec) => sum + sec.min, 0);
    const span = Math.max(len, total);
    const pct = (min) => `${(min / span) * 100}%`;
    const start = c.period ? toMinutes(c.period.start) : null;
    const ticks = [];
    for (let k = 0; k <= len; k += 5)
      ticks.push(h("div", { class: "tl-tick num", style: `top:${pct(k)}`, "aria-hidden": "true" }, start == null ? `${k}′` : clockText(start + k)));
    const cur = m != null ? L.findIndex((sec) => m >= sec.at && m < sec.at + sec.min) : -1;
    const blocks = L.map((sec, s) =>
      h(
        "button",
        {
          type: "button",
          class: `tl-blk${sec.transition ? " transition" : ""}${cur === s ? " cur" : ""}${sel?.s === s ? " sel" : ""}${sec.min / span < 0.05 ? " thin" : ""}`,
          style: `top:${pct(sec.at)};height:${pct(sec.min)}`,
          title: `${sec.title} · ${sec.min} min`,
          onclick: () => select({ s, t: null }),
        },
        h("span", { class: "n" }, sec.title),
        h("span", { class: "m num" }, sec.min),
      ),
    );
    const now = m != null ? [h("div", { class: "tl-past", style: `height:${pct(m)}`, "aria-hidden": "true" }), h("div", { class: "tl-now", style: `top:${pct(m)}`, "aria-hidden": "true" })] : null;
    const off = total !== len;
    fill(
      left,
      L.length ? h("div", { class: "tl", "aria-label": "Timeline" }, ticks, blocks, now) : h("p", { class: "muted small" }, "No script yet."),
      L.length
        ? h("p", { class: `tl-total label num${off ? " off" : ""}` }, `${total} of ${len} min ${off ? `· ${Math.abs(total - len)} ${total > len ? "over" : "left"}` : "✓"}`)
        : null,
    );
  }

  // ── Right panel ────────────────────────
  // A checklist whose ticks are kept for this class meeting only.
  // entries: [{ text, own }]; own lines (the script's) can be removed.
  function tickList(c, script, id, entries, prop, addLabel) {
    const done = doneOn(script, date);
    const list = h(
      "ul",
      { class: "plain-list checklist" },
      entries.map((e, i) => {
        const boxId = `${id}-${i}`;
        const check = h("input", { type: "checkbox", id: boxId, checked: done.has(e.text) });
        check.addEventListener("change", () => {
          store(c, setDone(scriptOf(c) ?? newScript(c.classId, date, c.units), date, e.text, check.checked), check.checked ? "Tick" : "Untick");
          renderPanel(c, scriptOf(c));
          document.getElementById(boxId)?.focus();
        });
        const remove = e.own
          ? h(
              "button",
              {
                type: "button",
                class: "note-delete checklist-remove",
                "aria-label": `Remove ${e.text}`,
                title: "Remove",
                onclick: () => {
                  store(c, { [prop]: linesOf(scriptOf(c)?.[prop]).filter((x) => x !== e.text).join("\n") }, "Remove");
                  renderPanel(c, scriptOf(c));
                },
              },
              "×",
            )
          : null;
        return h("li", { class: `checklist-item pick-item${done.has(e.text) ? " done" : ""}` }, check, h("label", { for: boxId }, e.text), remove);
      }),
    );
    const input = h("input", { type: "text", id: `${id}-add`, class: "checklist-add", placeholder: `+ ${addLabel}`, "aria-label": addLabel, autocomplete: "off" });
    enterSaves(input, () => {
      const words = input.value.trim();
      if (!words) return;
      store(c, { [prop]: [...linesOf(scriptOf(c)?.[prop]), words].join("\n") }, addLabel);
      renderPanel(c, scriptOf(c));
      document.getElementById(`${id}-add`)?.focus();
    });
    return [entries.length ? list : h("p", { class: "muted small" }, "None yet."), input];
  }

  function renderPanel(c, script) {
    if (!c) return showDetail(h("p", { class: "muted" }, "Nothing here for this day."));
    const docs = [
      ...c.work.filter((w) => isQuick(w.item.type)).map((w) => ({ text: `${typeLabel(w.item.type)} slip (${itemName(w.item)})` })),
      ...linesOf(script?.docs).map((text) => ({ text, own: true })),
    ];
    // Things to do ahead (lay out the trays…). Materials stay in Plans and Setup.
    const prepList = unique(linesOf(script?.prep)).map((text) => ({ text, own: true }));
    const note = ctx.dayNotes.find((n) => n.classId === c.classId && n.date === date) ?? null;
    const noteBox = h("textarea", { id: "day-note", rows: 3, placeholder: "Just for this class, this day" }, note?.text ?? "");
    let timer = null;
    const saveNote = () => {
      clearTimeout(timer);
      setDayNote(ctx.dayNotes.find((n) => n.classId === c.classId && n.date === date) ?? null, c.classId, date, noteBox.value);
    };
    noteBox.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(saveNote, 600);
    });
    noteBox.addEventListener("change", saveNote);
    showDetail(
      h(
        "div",
        { class: "cv-panel t-panel" },
        h("section", {}, h("h3", { class: "label" }, `Documents · ${className(c.classId)}`), tickList(c, script, "t-docs", docs, "docs", "Add a document")),
        h(
          "section",
          {},
          h("h3", { class: "label" }, "Preparation"),
          tickList(c, script, "t-prep", prepList, "prep", "Add preparation"),
          h("p", { class: "muted small" }, "What to do before class. Ticks are for this class meeting."),
        ),
        c.jobs.length
          ? h(
              "section",
              {},
              h("h3", { class: "label" }, "Jobs · this week"),
              h(
                "ul",
                { class: "plain-list small" },
                c.jobs.map((r) => h("li", {}, `${r.job.name}: `, r.job.perTable ? seatMark(r.seat, c.seats) : r.students.map((s) => s.short ?? s.name).join(", "))),
              ),
            )
          : null,
        h(
          "section",
          { class: "private" },
          h("h3", { class: "label" }, "Check in · private"),
          c.checkIns.length
            ? h("ul", { class: "plain-list small" }, c.checkIns.map((x) => h("li", {}, h("strong", {}, x.student.name), h("span", { class: "muted" }, ` (${x.reasons.join("; ")})`))))
            : h("p", { class: "muted small" }, "No one today."),
        ),
        h("section", {}, h("div", { class: "form-row" }, h("label", { for: "day-note" }, "Day note"), noteBox)),
      ),
    );
  }

  // ── Student view: the agenda ───────────
  function agenda(c) {
    const script = scriptOf(c);
    const L = layout(script?.sections ?? []);
    const m = nowMinute(c);
    const start = c?.period ? toMinutes(c.period.start) : null;
    return h(
      "div",
      { class: "t-agenda" },
      h("h2", {}, script?.title || "Agenda"),
      h("p", { class: "muted" }, c ? `${className(c.classId)} · ${formatWithWeekday(date)}` : `No class ${dayWords(date)}.`),
      L.length
        ? h(
            "ol",
            { class: "agenda" },
            L.map((sec) => {
              const past = m != null && sec.at + sec.min <= m;
              const cur = m != null && m >= sec.at && m < sec.at + sec.min;
              return h(
                "li",
                { class: `${sec.transition ? "transition" : ""}${past ? " past" : ""}${cur ? " cur" : ""}` },
                h("span", { class: "mark", "aria-hidden": "true" }, cur ? "▸" : past ? "✓" : ""),
                h("span", { class: "num" }, start == null ? "" : clockText(start + sec.at)),
                h("span", { class: "n" }, sec.title, cur ? h("span", { class: "visually-hidden" }, " (now)") : null),
                h("span", { class: "m num" }, `${sec.min} min`),
              );
            }),
          )
        : c
          ? h("p", { class: "muted" }, "No agenda for this class yet.")
          : null,
    );
  }

  // ── Class check ────────────────────────
  // One check covers the whole folder running that day (its learning
  // targets); a day with no folder running has none.
  function classCheck() {
    const c = current();
    if (!c) return cantDo(`${className(classId)} doesn’t meet ${dayWords(date)}.`);
    const running = c.units.filter((u) => !u.paused);
    if (!running.length) return cantDo(`No folder is running for ${className(c.classId)} ${dayWords(date)}, so there’s nothing to check.`);
    const targetById = new Map(extras.targets.map((t) => [t.id, t]));
    const folders = running
      .map(({ unit }) => ({
        unit,
        criteria: folderTargetIds(unit).map((tid) => ({ targetId: tid, text: targetById.get(tid)?.text?.trim() })).filter((t) => t.text),
        saved: findCheck(classChecks, c.classId, date, unit.id),
      }))
      .filter((f) => f.criteria.length || f.saved);
    if (!folders.length) {
      const names = running.map((u) => unitName(u.unit)).join(" and ");
      return cantDo(`${names} ${running.length > 1 ? "have" : "has"} no ${targetWords().many} yet. Add them under Learning goals on the folder’s cover in Plans.`);
    }
    return openClassCheck({
      classId: c.classId,
      title: className(c.classId),
      date,
      folders,
      rosterSize: extras.grades.students.filter((s) => s.classId === c.classId).length,
    });
  }

  // ── Loading ────────────────────────────
  let loading = null;
  let again = false;
  function refresh() {
    if (loading) {
      again = true;
      return loading;
    }
    loading = (async () => {
      do {
        again = false;
        await load();
      } while (again);
      loading = null;
    })();
    return loading;
  }
  let first = true;
  async function load() {
    let dayNotes;
    [ctx, extras, scripts, classChecks, dayNotes] = await Promise.all([loadCalendarContext(), loadItineraryExtras(), listScripts(), listClassChecks(), listDayNotes(), loadMaterialSets()]);
    ctx.dayNotes = dayNotes;
    if (first) {
      first = false;
      if (pending) ({ classId, date } = pending);
      else {
        date = openingDay();
        classId = pickClass(date);
      }
      pending = null;
      return render({ follow: true });
    }
    if (!classOf(classId)) classId = pickClass(date);
    // Don't redraw what's being typed in (a step, the title, the day note, an add box).
    const typing = editing || ["day-note", "t-docs-add", "t-prep-add"].includes(document.activeElement?.id) || document.activeElement?.classList.contains("t-title");
    if (typing) return;
    const focusId = document.activeElement?.id;
    render();
    if (focusId && document.activeElement === document.body) document.getElementById(focusId)?.focus();
  }

  whileConnected(main, "datachange", refresh);
  whileConnected(main, "settingschange", (e) => {
    if (["all", "materialSets"].includes(e.detail?.name)) refresh();
  });
  // The now line moves on its own.
  const timer = setInterval(() => {
    if (!main.isConnected) return clearInterval(timer);
    if (!editing && dragSec == null && !main.contains(document.activeElement)) render();
  }, 20000);

  // A shortcut pressed while the page is still loading waits for it,
  // instead of acting on (or complaining about) a page with no class yet.
  const whenLoaded = (fn) => (...args) => (first ? (loading ?? refresh()).then(() => fn(...args)) : fn(...args));
  const actions = {
    stepClass,
    stepMeeting,
    goToDay,
    goNow,
    moveSel,
    moveSection,
    edit: startEditing,
    addStep: () => add("step"),
    addSection: () => add("section"),
    longer: () => resize(1),
    shorter: () => resize(-1),
    longerCut: () => resize(1, { cut: true }),
    typeMinute,
    move,
    removeSelected,
    classCheck,
    copyTo,
    copyBlock,
    pasteHere,
    print,
  };
  return {
    left,
    main,
    refresh,
    ...Object.fromEntries(Object.entries(actions).map(([name, fn]) => [name, whenLoaded(fn)])),
  };
}

export const teachPage = {
  path: "teach",
  title: "Teach",
  glyph: "▤",
  shortcut: "t",
  cheatSheet: [
    {
      title: "Moving around",
      rows: [
        { ids: ["teach-prev-class", "teach-next-class"], text: "Previous / next class today" },
        { ids: ["teach-prev-meeting", "teach-next-meeting"], text: "This class’s previous / next meeting" },
        { ids: ["teach-go-to"], text: "Other days and past scripts (Choose date…): any class, any day" },
        { ids: ["teach-now"], text: "The class going on now" },
        { ids: ["teach-prev-step", "teach-next-step"], text: "Previous / next step" },
        { ids: ["teach-prev-section", "teach-next-section"], text: "Previous / next section" },
      ],
    },
    {
      title: "The script",
      rows: [
        { ids: ["teach-edit"], text: "Change the selected step or section (Esc: done)" },
        { ids: ["teach-add-step"], text: "New step after the selected one" },
        { ids: ["teach-add-section"], text: "New section" },
        { ids: ["teach-min-0", "teach-min-9"], text: "Type the selected step’s minutes (0 to 9; two numbers quickly for 10 or more)" },
        { ids: ["teach-longer", "teach-shorter"], text: "A minute longer / shorter (later blocks move)" },
        { ids: ["teach-longer-cut"], text: "A minute longer, cutting into the next block" },
        { ids: ["teach-move-up", "teach-move-down"], text: "Move the step or section up / down (or drag a section by its heading or a step)" },
        { ids: ["teach-delete"], text: "Delete the step or section" },
        { ids: ["teach-class-check"], text: "Class check (count hands for each of the folder’s targets)" },
        { ids: ["teach-copy-block", "teach-paste-block"], text: "Copy the selected step or section / paste it after the selected one (any class or day)" },
        { ids: ["teach-copy"], text: "Copy this script to other classes" },
        { ids: ["teach-print"], text: "Print the script, make slides, or print slips for this class" },
      ],
    },
  ],
  actions: [
    { id: "teach-prev-class", key: "ArrowLeft", label: "‹ Class", group: "Class", description: "Previous class today", run: () => view?.stepClass(-1) },
    { id: "teach-next-class", key: "ArrowRight", label: "Class ›", group: "Class", description: "Next class today", run: () => view?.stepClass(1) },
    { id: "teach-prev-meeting", key: "Shift+ArrowLeft", label: "‹ Meeting", group: "Meeting", description: "This class’s previous meeting", run: () => view?.stepMeeting(-1) },
    { id: "teach-next-meeting", key: "Shift+ArrowRight", label: "Meeting ›", group: "Meeting", description: "This class’s next meeting", run: () => view?.stepMeeting(1) },
    { id: "teach-go-to", key: "Shift+G", label: "Choose date…", description: "Other days and past scripts", run: () => view?.goToDay() },
    { id: "teach-now", key: "n", label: "Now", description: "The class going on now", run: () => view?.goNow() },
    { id: "teach-add-step", key: "a", label: "+ Step", description: "New step after the selected one", run: () => view?.addStep(), private: true },
    { id: "teach-add-section", key: "Shift+A", label: "+ Section", description: "New section", run: () => view?.addSection(), private: true },
    { id: "teach-copy", key: "Shift+C", label: "Copy to…", description: "Copy this script to other classes", run: () => view?.copyTo(), private: true, toolbar: false },
    { id: "teach-copy-block", key: isMac ? "Meta+c" : "Ctrl+c", description: "Copy the selected step or section", run: () => view?.copyBlock(), private: true, toolbar: false },
    { id: "teach-paste-block", key: isMac ? "Meta+v" : "Ctrl+v", description: "Paste the copied step or section after the selected one", run: () => view?.pasteHere(), private: true, toolbar: false },
    { id: "teach-print", key: "Shift+P", label: "Print…", description: "Print the script, make slides, or print slips", run: () => view?.print(), private: true, toolbar: false },
    { id: "teach-class-check", key: "k", label: "Class check…", description: "Count hands for each of the folder’s targets", run: () => view?.classCheck() },
    { id: "teach-prev-step", key: "ArrowUp", description: "Previous step", run: () => view?.moveSel(-1), toolbar: false },
    { id: "teach-next-step", key: "ArrowDown", description: "Next step", run: () => view?.moveSel(1), toolbar: false },
    { id: "teach-prev-section", key: "Shift+ArrowUp", description: "Previous section", run: () => view?.moveSection(-1), toolbar: false },
    { id: "teach-next-section", key: "Shift+ArrowDown", description: "Next section", run: () => view?.moveSection(1), toolbar: false },
    { id: "teach-edit", key: "Enter", description: "Change the selected step or section", run: () => view?.edit(), toolbar: false, private: true },
    ...Array.from({ length: 10 }, (_, d) => ({
      id: `teach-min-${d}`,
      key: String(d),
      description: `Step minutes: ${d}`,
      run: () => view?.typeMinute(d),
      toolbar: false,
      private: true,
      hidden: d !== 0 && d !== 9,
    })),
    { id: "teach-longer", key: "=", description: "A minute longer (later blocks move)", run: () => view?.longer(), toolbar: false, private: true },
    { id: "teach-shorter", key: "-", description: "A minute shorter (later blocks move)", run: () => view?.shorter(), toolbar: false, private: true },
    { id: "teach-longer-cut", key: "+", description: "A minute longer, cutting into the next block", run: () => view?.longerCut(), toolbar: false, private: true },
    { id: "teach-move-up", key: "Alt+ArrowUp", description: "Move the step or section up", run: () => view?.move(-1), toolbar: false, private: true },
    { id: "teach-move-down", key: "Alt+ArrowDown", description: "Move the step or section down", run: () => view?.move(1), toolbar: false, private: true },
    { id: "teach-delete", key: "Backspace", description: "Delete the step or section", run: () => view?.removeSelected(), toolbar: false, private: true },
  ],
  render: ({ showDetail, setPanels }) => {
    view = createView(showDetail, setPanels);
    view.refresh();
    return {
      leftTitle: "Timeline",
      left: view.left,
      main: view.main,
      rightTitle: "Class",
      right: h("p", { class: "muted" }, "Loading…"),
    };
  },
};
