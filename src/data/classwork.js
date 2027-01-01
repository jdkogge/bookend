// Units and classwork.
//
// unit: { id, title, grade, objectives, standardIds, targetIds,
//         materials, links, basedOn, createdAt }
//   A unit of work, e.g. "Coil pots", planned once and used by any class.
//   objectives: [{ id, text, standardIds, targetIds }]
//     What students will learn. Planned as a tree (2026-12-11): each
//     objective comes from one of the unit's standards (standardIds holds
//     at most one), and each of the unit's targets is tied to one objective
//     at most. (Units from before 2026-12-07
//     had one `objective` text; withObjectives turns it into a list.)
//   materials, links: text, one per line. materialsDone: the material
//     lines ticked off in Plans' checklists. Classwork not in a folder
//     has these too; classwork in a folder doesn't (its folder's list is
//     the one list, see fold-materials.js).
//   grasps: { goal, role, audience, situation, product, standards }, an
//     optional Overview (once called GRASPS) opened from the folder's cover.
//     Older folders had a one-line `idea` (big idea); withGrasps moves it
//     into the goal.
//   vocabulary: the folder's words and what they mean (see vocabulary.js)
//   checkDays: the class days a class check is planned on (see class-checks.js)
//   outline: an optional first draft of its days (see outline.js)
//   basedOn: for a copy made for another grade, the master unit's id
//     (see "Masters and copies")
//
// item: { id, unitId, title, type, startDay, days, prompt, notes,
//         standardIds, targetIds, grade, createdAt }
//   One piece of classwork. In a unit, it sits on the unit's timeline:
//   it starts on class day `startDay` (1 = the unit's first day) and lasts
//   `days` class days. Items may overlap. A standalone item has
//   unitId = null and its own grade (for choosing standards).
//   basedOn: in a unit reused for another grade, the classwork it was
//   copied from (see "Masters and copies")
//   prompt: the question, for do-nows and exit tickets
//   space:  room to answer on their printed slip: "blank" for empty paper;
//     "vocabulary" for some of the folder's words, each with lines beside
//     it (wordIds, see vocabulary.js); missing or "lines" for writing lines
//   notes:  lesson notes ("Day 2: practice rolling coils")
//   blueprint: for quizzes and tests, see blueprint.js
//   setupStep: only while new classwork is being set up: the next question
//     to ask (see views/parts/classwork-setup.js)
//
// target: { id, text, standardIds }  an "I can..." statement in the library
//
// Folders, objectives, items and targets can also have `translations`
// (see translations.js).
//
// (Items are kept in the "assignments" store, their name before units.)

import { getAll, get, put, remove, write, newId } from "./db.js";
import { removeScansWhere } from "./scans.js";
import { removeChecksWhere } from "./class-checks.js";
import { deleteToTrash, TRASH_STORE } from "./trash.js";
import { foldItemMaterials } from "./fold-materials.js";
import { putWithRepeats } from "./repeats.js";

// many: the type's name above an open folder's sheets ("Do-nows 12").
export const ITEM_TYPES = [
  { id: "lesson", label: "Lesson / work day", many: "Lessons" },
  { id: "do-now", label: "Do-now / warm-up", many: "Do-nows", quick: true },
  { id: "exit-ticket", label: "Exit ticket", many: "Exit tickets", quick: true },
  { id: "quiz", label: "Assessment", many: "Assessments" },
  { id: "project-work", label: "Project work", many: "Projects" },
  { id: "critique", label: "Feedback", many: "Feedback" }, // stored as "critique" (its first name)
  { id: "reading-response", label: "Reading response", many: "Reading responses" },
  { id: "routine", label: "Routine / break", many: "Routines", quick: true }, // movement breaks, clean-up
  { id: "other", label: "Other", many: "Other" },
];

export const typeLabel = (id) => ITEM_TYPES.find((t) => t.id === id)?.label ?? "Other";
export const isQuick = (type) => Boolean(ITEM_TYPES.find((t) => t.id === type)?.quick);
// Do-nows and exit tickets ask a question, answered on a printed slip.
export const asksQuestion = (type) => type === "do-now" || type === "exit-ticket";
// Quick classwork (do-now, exit ticket, routine) is always one class day. Saving and
// reading both apply this, so older multi-day ones show as one day.
export const oneDay = (item) => (item && isQuick(item.type) && item.days !== 1 ? { ...item, days: 1 } : item);

// The order things happen in a class period: warm-up first, exit ticket last.
const CLASS_ORDER = ["do-now", "lesson", "reading-response", "project-work", "critique", "quiz", "other", "routine", "exit-ticket"];
export const classOrder = (type) => {
  const i = CLASS_ORDER.indexOf(type);
  return i === -1 ? CLASS_ORDER.indexOf("other") : i;
};

// Timeline order: by start day; classwork starting the same day goes in
// the order the teacher dragged it (item.row), or else class order
// (do-now first, exit ticket last), then oldest first.
// Classwork with no day yet (startDay null, waiting in the folder) comes last.
export const onTimeline = (item) => item.startDay != null;
export const timelineOrder = (a, b) =>
  (a.startDay ?? Infinity) - (b.startDay ?? Infinity) || (a.row ?? classOrder(a.type)) - (b.row ?? classOrder(b.type)) || (a.createdAt ?? "").localeCompare(b.createdAt ?? "");

const newest = (a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "");

// ── Units ──────────────────────────────────

export async function listUnits() {
  return (await getAll("units")).map((u) => withGrasps(withObjectives(u))).sort(newest);
}

export const getUnit = async (id) => {
  const u = await get("units", id);
  return u && withGrasps(withObjectives(u));
};
export const saveUnit = (u, options) => put("units", tidyObjectives(withGrasps(withObjectives(u))), options);

// A folder's Overview, in the order shown, each part with the question it
// answers. Called GRASPS until 2026-12-31; the code and the saved keys (goal,
// product, standards, situation…) keep the old names so old data still works.
export const GRASPS = [
  { key: "goal", label: "Big idea", question: "What is this unit about, and why does it matter?" },
  { key: "product", label: "Final work", question: "What will students make, do, or show by the end?" },
  { key: "standards", label: "Success", question: "How will you know students got there?" },
  { key: "situation", label: "Context", question: "What real-life or course connection does it have?" },
  { key: "audience", label: "Audience", question: "Who will see or use the work?" },
  { key: "role", label: "Student role", question: "Are students taking on a role (scientist, critic, designer)?" },
];

// A unit with its own GRASPS record. An older unit's big idea becomes the goal.
export function withGrasps(u) {
  const { idea, ...rest } = u;
  const grasps = { ...u.grasps };
  if (idea?.trim() && !grasps.goal?.trim()) grasps.goal = idea;
  return { ...rest, grasps };
}

export const newObjective = (text = "") => ({ id: newId(), text, standardIds: [], targetIds: [] });

// A unit with an objectives list (older units, backups included, had one
// `objective` text instead).
export function withObjectives(u) {
  if (Array.isArray(u.objectives)) return u;
  const { objective, ...rest } = u;
  return { ...rest, objectives: objective?.trim() ? [{ ...newObjective(objective), id: `${u.id}-objective` }] : [] };
}

// Objectives only point at standards and targets the unit still has, each
// comes from one standard (an older one tied to several keeps the first),
// and each target is tied to one objective at most (the first one keeps it).
function tidyObjectives(u) {
  const taken = new Set();
  const objectives = u.objectives.map((o) => {
    const targetIds = (o.targetIds ?? []).filter((id) => u.targetIds.includes(id) && !taken.has(id));
    targetIds.forEach((id) => taken.add(id));
    return { ...o, standardIds: (o.standardIds ?? []).filter((id) => u.standardIds.includes(id)).slice(0, 1), targetIds };
  });
  return { ...u, objectives };
}

// The objective a unit's target is tied to, if any.
export const objectiveOf = (u, targetId) => u.objectives?.find((o) => o.targetIds.includes(targetId)) ?? null;

// shelfId: a hand-made shelf to put the new folder on, in the same step.
export async function createUnit({ title = "", grade = "", gradeTo = "", shelfId = null } = {}) {
  const unit = tidyObjectives(withGrasps(withObjectives({
    id: newId(),
    title,
    grade,
    ...(gradeTo ? { gradeTo } : {}),
    objectives: [],
    standardIds: [],
    targetIds: [],
    materials: "",
    links: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })));
  await write(["units", "folders"], async (tx) => {
    await tx.objectStore("units").put(unit);
    const shelf = shelfId ? await tx.objectStore("folders").get(shelfId) : null;
    if (shelf) await tx.objectStore("folders").put({ ...shelf, members: [...(shelf.members ?? []), unit.id], updatedAt: unit.updatedAt });
  }, { label: "New folder" });
  return unit;
}

// Remove scheduled placements that point at deleted units or items
// (inside the same save step as the delete, so nothing is left dangling).
async function removePlacements(tx, { unitIds = [], itemIds = [] }) {
  const store = tx.objectStore("scheduled");
  for (const p of await store.getAll()) {
    if (unitIds.includes(p.unitId) || itemIds.includes(p.itemId)) await store.delete(p.id);
  }
}

// Remove the grades for deleted classwork (in the same save step).
// Also their class checks.
async function removeSubmissions(tx, itemIds) {
  await removeChecksWhere(tx, (c) => itemIds.includes(c.itemId));
  const store = tx.objectStore("submissions");
  for (const itemId of itemIds) {
    for (const key of await store.index("itemId").getAllKeys(itemId)) await store.delete(key);
  }
  await removeScansWhere(tx, (scan) => itemIds.includes(scan.itemId));
}

// Deletes the unit, its classwork, and where it was scheduled, in one step.
export function deleteUnit(unitId) {
  return deleteUnits([unitId]);
}

// Copies the unit and all its classwork, in one Undo step.
//   changes: fields the copy gets instead (title, grade...)
//   link: the copy remembers what it was based on (see reuseUnit)
async function copyUnit(unit, changes, { label, link = false }) {
  const now = new Date().toISOString();
  return write(["units", "assignments"], async (tx) => {
    const items = await tx.objectStore("assignments").index("unitId").getAll(unit.id);
    const { id, updatedAt, ...rest } = unit;
    const copy = tidyObjectives(withGrasps(withObjectives({ ...rest, ...changes, id: newId(), createdAt: now, updatedAt: now })));
    await tx.objectStore("units").put(copy);
    for (const item of items) {
      const { id: itemId, updatedAt: u, ...itemRest } = item;
      const itemCopy = { ...itemRest, id: newId(), unitId: copy.id, createdAt: now, updatedAt: now };
      if (link) itemCopy.basedOn = itemId;
      await tx.objectStore("assignments").put(itemCopy);
    }
    return copy;
  }, { label });
}

export function duplicateUnit(unit) {
  return copyUnit(unit, { title: `${unit.title || "Untitled folder"} (copy)` }, { label: "Duplicate folder" });
}

// ── Masters and copies ─────────────────────
// A unit can be reused for another grade (Fiber art for 5th grade, then
// a copy for 3rd grade). The copy is edited freely; it only remembers what
// it was based on: unit.basedOn is the master's id (and each copied
// classwork's basedOn is the classwork it came from). Lists show masters,
// with their copies under them. A copy of a copy points at the master, so
// there is only ever one level. If the master is deleted, its copies stay
// and are listed as masters themselves.

// The unit's master, if it is a copy and the master still exists.
export const masterOf = (unit, units) => (unit?.basedOn ? units.find((u) => u.id === unit.basedOn) ?? null : null);

// Copies of this unit (oldest first).
export const copiesOf = (unit, units) =>
  units.filter((u) => u.basedOn === unit.id).sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));

// Copies the unit and its classwork for another grade (grade, gradeTo).
// The copy keeps the title, standards, objectives and targets as a rough
// start; the teacher edits them for the new grade.
export async function reuseUnit(unit, { grade, gradeTo = "" }) {
  const masterId = unit.basedOn && (await get("units", unit.basedOn)) ? unit.basedOn : unit.id;
  return copyUnit(unit, { grade, gradeTo, basedOn: masterId }, { label: "Reuse folder for another grade", link: true });
}

export function unitName(u) {
  return u.title?.trim() || "Untitled folder";
}

// How many class days the unit's timeline spans (at least 1).
// Classwork with no day yet doesn't count.
export function unitLength(items) {
  return Math.max(1, ...items.filter(onTimeline).map((i) => i.startDay + (i.days ?? 1) - 1));
}

// The first open day for new (or repeated) classwork of this type: for
// main classwork, the first day no main classwork is on; for a quick
// check or routine, the first day without one of its kind. Gaps fill first.
export function nextOpenDay(items, type = "lesson") {
  const taken = new Set();
  for (const i of items.filter(onTimeline)) {
    if (isQuick(type) ? i.type !== type : isQuick(i.type)) continue;
    for (let d = i.startDay; d < i.startDay + (i.days ?? 1); d++) taken.add(d);
  }
  let day = 1;
  while (taken.has(day)) day++;
  return day;
}

// ── Classwork items ────────────────────────

// Every classwork item (in units and standalone).
export const listAllItems = async () => (await getAll("assignments")).map(oneDay);

// A unit's items in timeline order, or (with no unitId) standalone items.
export async function listItems(unitId = null) {
  const all = await getAll("assignments");
  const mine = all.filter((i) => (i.unitId ?? null) === unitId).map(oneDay);
  return unitId
    ? mine.sort(timelineOrder)
    : mine.sort(newest);
}

export const getItem = async (id) => oneDay(await get("assignments", id));
// Days identical to it (repeats.js) change with it. repeats: their ids, if
// the page being edited already knows them ([] for none).
export async function saveItem(item, { label = "Edit", repeats = null } = {}) {
  const record = { ...oneDay(item), id: item.id ?? newId(), updatedAt: new Date().toISOString() };
  await write(["assignments"], (tx) => putWithRepeats(tx, record, repeats), { label });
  return record;
}
export const deleteItem = (id) => deleteItems([id]);

export function createItem({ unitId = null, type = "lesson", startDay = 1, days = 1, grade = "", title = "", notes = "", setupStep = null } = {}) {
  return saveItem({
    unitId,
    title,
    type,
    startDay,
    days,
    prompt: "",
    notes,
    standardIds: [],
    targetIds: [],
    grade,
    ...(setupStep ? { setupStep } : {}),
    createdAt: new Date().toISOString(),
  }, { label: "New classwork" });
}

export async function duplicateItem(item) {
  const { id, updatedAt, ...copy } = item;
  return saveItem({ ...copy, title: `${item.title || typeLabel(item.type)} (copy)`, createdAt: new Date().toISOString() });
}

// "Untitled do-now" when no title yet.
export function itemName(item) {
  return item.title?.trim() || `Untitled ${typeLabel(item.type).split(" /")[0].toLowerCase()}`;
}

// Classwork done several times in a folder (a movement break on eight days)
// is a separate record each time. Plans shows them together: identical ones
// as one page (repeats.js), others with the same type and title under one
// sheet that unfolds. Untitled classwork is never a repeat.
export const repeatKey = (item) => (item.title?.trim() ? `${item.type}|${item.title.trim().toLowerCase()}` : `id|${item.id}`);

// [[item, its repeats...], ...], in the order given.
export function groupRepeats(items, keyOf = repeatKey) {
  const groups = new Map();
  for (const i of items) {
    const key = keyOf(i);
    if (groups.has(key)) groups.get(key).push(i);
    else groups.set(key, [i]);
  }
  return [...groups.values()];
}

// ── Learning targets ───────────────────────

export async function listTargets() {
  return (await getAll("targets")).sort((a, b) => a.text.localeCompare(b.text));
}

export const saveTarget = (t) => put("targets", { ...t, text: t.text.trim(), standardIds: t.standardIds ?? [] });
// A new target written in a folder: the target and the folder that now has
// it, saved as one Undo step.
export async function saveUnitWithNewTarget(u, target) {
  const updatedAt = new Date().toISOString();
  await write(["targets", "units"], async (tx) => {
    await tx.objectStore("targets").put({ ...target, updatedAt });
    await tx.objectStore("units").put({ ...tidyObjectives(withGrasps(withObjectives(u))), updatedAt });
  }, { label: "Add target" });
}
export const deleteTarget = (id) => remove("targets", id);

// A target taken out of the library has three ways to go (Jesse,
// 2026-12-11): rewritten in the folders and classwork that use it, deleted
// everywhere, or hidden (retired: kept where it's used, no longer offered).

// The folders (units) and classwork (items, their rubrics and blueprints included) that
// use a target. Inside a write(), pass its tx (reading through another
// transaction would let the write's own close early).
export async function targetUses(id, tx = null) {
  const has = (ids) => (ids ?? []).includes(id);
  const all = (store) => (tx ? tx.objectStore(store).getAll() : getAll(store));
  const units = (await all("units")).map(withObjectives).filter((u) => has(u.targetIds) || u.objectives.some((o) => has(o.targetIds)));
  const items = (await all("assignments")).filter((i) => has(i.targetIds) || (i.scoring?.criteria ?? []).some((c) => has(c.targetIds)) || (i.blueprint?.areas ?? []).some((a) => has(a.targetIds)));
  return { units, items };
}

// Swap one target for another everywhere in a unit or item (to = null
// takes it out). Order is kept; a target already there isn't doubled.
const swapIds = (ids, from, to) => (ids ? [...new Set(ids.flatMap((x) => (x === from ? (to ? [to] : []) : [x])))] : ids);
function swapTarget(record, from, to) {
  const out = { ...record, targetIds: swapIds(record.targetIds, from, to), updatedAt: new Date().toISOString() };
  if (record.objectives) out.objectives = record.objectives.map((o) => ({ ...o, targetIds: swapIds(o.targetIds, from, to) }));
  if (record.scoring?.criteria) out.scoring = { ...record.scoring, criteria: record.scoring.criteria.map((c) => ({ ...c, targetIds: swapIds(c.targetIds, from, to) })) };
  if (record.blueprint?.areas) out.blueprint = { ...record.blueprint, areas: record.blueprint.areas.map((a) => ({ ...a, targetIds: swapIds(a.targetIds, from, to) })) };
  return out;
}

// The same swap on a record open on screen, so its next autosave doesn't
// bring the old target back. Changed in place, objectives and criteria
// included, since the page holds on to them.
export function swapTargetIn(record, from, to) {
  if (record.targetIds) record.targetIds = swapIds(record.targetIds, from, to);
  for (const o of record.objectives ?? []) o.targetIds = swapIds(o.targetIds, from, to);
  for (const c of record.scoring?.criteria ?? []) c.targetIds = swapIds(c.targetIds, from, to);
  for (const a of record.blueprint?.areas ?? []) a.targetIds = swapIds(a.targetIds, from, to);
}

async function swapEverywhere(tx, from, to, { unitIds = null, itemIds = null } = {}) {
  const { units, items } = await targetUses(from, tx);
  for (const u of units) if (!unitIds || unitIds.includes(u.id)) await tx.objectStore("units").put(swapTarget(u, from, to));
  for (const i of items) if (!itemIds || itemIds.includes(i.id)) await tx.objectStore("assignments").put(swapTarget(i, from, to));
  return units.length + items.length;
}

// New wording in the chosen folders and classwork: a new target takes the
// old one's place there. The old one leaves the library: deleted when
// nothing uses it any more, otherwise hidden. Returns the new target.
export async function rewriteTarget(old, text, { unitIds, itemIds }) {
  const now = new Date().toISOString();
  const fresh = { id: newId(), text: text.trim(), standardIds: [...(old.standardIds ?? [])], createdAt: now, updatedAt: now };
  if (old.translations) fresh.translations = old.translations; // marked as out of date (see translations.js)
  await write(["targets", "units", "assignments"], async (tx) => {
    await tx.objectStore("targets").put(fresh);
    const { units, items } = await targetUses(old.id, tx);
    await swapEverywhere(tx, old.id, fresh.id, { unitIds, itemIds });
    const left = units.filter((u) => !unitIds.includes(u.id)).length + items.filter((i) => !itemIds.includes(i.id)).length;
    if (left) await tx.objectStore("targets").put({ ...old, retired: true, updatedAt: now });
    else await tx.objectStore("targets").delete(old.id);
  }, { label: "Rewrite target" });
  return fresh;
}

// Out of the library and out of every folder, objective, classwork and
// rubric criterion (the criteria themselves stay).
export function deleteTargetEverywhere(id) {
  return write(["targets", "units", "assignments"], async (tx) => {
    await swapEverywhere(tx, id, null);
    await tx.objectStore("targets").delete(id);
  }, { label: "Delete target everywhere" });
}

// Kept where it's used, no longer offered in the library.
export const hideTarget = (t) => put("targets", { ...t, retired: true }, { label: "Hide target" });

// ── Several at once ────────────────────────

const DELETE_STORES = ["units", "assignments", "scheduled", "submissions", "scans", "scanFiles", "classChecks", "scripts", TRASH_STORE];

// Delete several classwork items (and where they were scheduled) in one
// step. Each goes to Recently deleted (trash.js).
export async function deleteItems(ids) {
  await write(DELETE_STORES, async (tx) => {
    for (const id of ids) {
      const item = await tx.objectStore("assignments").get(id);
      if (!item) continue;
      await deleteToTrash(tx, { kind: "item", title: itemName(item) }, async (t) => {
        await t.objectStore("assignments").delete(id);
        await removePlacements(t, { itemIds: [id] });
        await removeSubmissions(t, [id]);
      });
    }
  }, { label: `Delete ${ids.length === 1 ? "classwork" : `${ids.length} classwork items`}` });
}

// Delete several units (with their classwork and schedules) in one step.
// Each goes to Recently deleted (trash.js).
export async function deleteUnits(ids) {
  await write(DELETE_STORES, async (tx) => {
    for (const unitId of ids) {
      const unit = await tx.objectStore("units").get(unitId);
      if (!unit) continue;
      await deleteToTrash(tx, { kind: "unit", title: unitName(unit) }, async (t) => {
        await t.objectStore("units").delete(unitId);
        const items = t.objectStore("assignments");
        const itemIds = await items.index("unitId").getAllKeys(unitId);
        for (const key of itemIds) await items.delete(key);
        await removePlacements(t, { unitIds: [unitId], itemIds });
        await removeSubmissions(t, itemIds);
        await removeChecksWhere(t, (c) => c.unitId === unitId); // the folder's class checks
        const scripts = t.objectStore("scripts");
        for (const s of await scripts.getAll()) if (s.unitId === unitId) await scripts.delete(s.id);
      });
    }
  }, { label: `Delete ${ids.length === 1 ? "folder" : `${ids.length} folders`}` });
}

// Save several items at once (e.g. after moving a group on the timeline).
export async function saveItems(items, { label = "Move classwork" } = {}) {
  const now = new Date().toISOString();
  await write(["assignments"], async (tx) => {
    for (const item of items) await tx.objectStore("assignments").put(oneDay({ ...item, updatedAt: now }));
  }, { label });
}

// ── Reusing classwork ──────────────────────
// Copies classwork into a unit's timeline (unitId) or into the library
// (unitId null), in one Undo step. Copies are separate: editing one leaves
// the others alone, and each keeps its own grades.
//   startDay: where the first copy starts in the unit (the others keep
//     their distance from it); without it, copies keep their own days.
// Into a unit, standards and targets a copy covers that the unit doesn't
// have yet are added to the unit, so its checkboxes show them.
// Returns { copies, addedStandards, addedTargets } (counts for the last two).
// standards: "add" puts standards and targets the copies cover on the unit
// too (the default); "drop" takes the ones the unit doesn't have off the
// copies instead; "keep" leaves both alone (a repeat in the same unit).
export async function copyItems(ids, unitId, { startDay = null, standards = "add" } = {}) {
  const now = new Date().toISOString();
  return write(["assignments", "units"], async (tx) => {
    const store = tx.objectStore("assignments");
    const sources = [];
    for (const id of ids) {
      const found = await store.get(id);
      if (found) sources.push(found);
    }
    // Classwork with no day yet keeps none, unless startDay places it.
    const first = Math.min(...sources.filter(onTimeline).map((i) => i.startDay));
    const copies = sources.map((src) => {
      const { id, updatedAt, ...rest } = src;
      const day = startDay ? (onTimeline(src) ? startDay + src.startDay - first : startDay) : src.startDay ?? null;
      return { ...rest, id: newId(), unitId, startDay: day === null ? null : Math.max(1, day), days: isQuick(src.type) ? 1 : src.days ?? 1, standardIds: [...(src.standardIds ?? [])], targetIds: [...(src.targetIds ?? [])], createdAt: now, updatedAt: now };
    });
    for (const copy of copies) await store.put(copy);
    let addedStandards = 0;
    let addedTargets = 0;
    if (unitId) {
      const units = tx.objectStore("units");
      const unit = await units.get(unitId);
      if (unit && standards === "drop") {
        for (const c of copies) {
          c.standardIds = c.standardIds.filter((x) => (unit.standardIds ?? []).includes(x));
          c.targetIds = c.targetIds.filter((x) => (unit.targetIds ?? []).includes(x));
          await store.put(c);
        }
      } else if (unit && standards !== "keep") {
        const std = new Set(unit.standardIds ?? []);
        const tgt = new Set(unit.targetIds ?? []);
        const before = [std.size, tgt.size];
        for (const c of copies) {
          c.standardIds.forEach((x) => std.add(x));
          c.targetIds.forEach((x) => tgt.add(x));
        }
        addedStandards = std.size - before[0];
        addedTargets = tgt.size - before[1];
        if (addedStandards || addedTargets) await units.put({ ...unit, standardIds: [...std], targetIds: [...tgt], updatedAt: now });
      }
    }
    // A copy's own materials join the folder's list.
    if (unitId) await foldItemMaterials(tx, copies.map((c) => c.id));
    return { copies, addedStandards, addedTargets };
  }, { label: ids.length === 1 ? "Copy classwork" : `Copy ${ids.length} classwork items` });
}
