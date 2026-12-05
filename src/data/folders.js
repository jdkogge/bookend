// Organizing Classwork, like Lightroom's collections.
//
// folder: { id, name, kind, parentId, members, rules, createdAt }
//   kind "folder"  a hand-picked set (like a collection): members = [ids of
//                  units and standalone classwork]. One unit can be in many
//                  folders; removing it from a folder never deletes it.
//   kind "smart"   fills itself: rules = { match: "all" | "any", conditions }
//                  condition = { field, value, not }
//   kind "group"   holds folders (like a collection set); parentId on a
//                  folder points at its group.
//   order          place among folders of the same kind and group (set by
//                  dragging; folders without one sort by name after).
//
// Like kinds sit together: groups, then folders, then smart folders.
//
// A "thing" in Classwork: { kind: "unit", record, items },
//                         { kind: "item", record } (standalone), or
//                         { kind: "unit-item", record } (in a unit; added
//                         to a folder from the timeline).

import { getAll, put, write } from "./db.js";
import { addDays, mondayOf, todayIso } from "./dates.js";
import { ITEM_TYPES } from "./classwork.js";
import { GRADES } from "./grades.js";
import { rotationOn } from "./schedule.js";
import { unitDates, effectiveDate } from "./scheduling.js";

export async function listFolders() {
  return (await getAll("folders")).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export const saveFolder = (f) => put("folders", { ...f, name: f.name.trim() }, { label: f.id ? "Edit folder" : `New ${f.kind === "group" ? "folder group" : f.kind === "smart" ? "smart folder" : "folder"}` });

// Deleting a group keeps its folders (they move out of the group).
export async function deleteFolder(folder) {
  await write(
    ["folders"],
    async (tx) => {
      const store = tx.objectStore("folders");
      if (folder.kind === "group") {
        for (const f of await store.getAll()) if (f.parentId === folder.id) await store.put({ ...f, parentId: null });
      }
      await store.delete(folder.id);
    },
    { label: `Delete ${folder.kind === "group" ? "folder group" : "folder"}` },
  );
}

const KIND_RANK = { group: 0, folder: 1, smart: 2 };

// Folders in the order they're listed (see the top of this file).
export function sortFolders(list) {
  return [...list].sort(
    (a, b) =>
      (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9) ||
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

// Move a folder by dragging: into a group (or out of one, parentId null),
// and in front of another folder of the same kind (beforeId), or to the
// end. Renumbers its new neighbors, all in one step (one Undo).
export async function moveFolder(id, { parentId = null, beforeId = null } = {}) {
  await write(
    ["folders"],
    async (tx) => {
      const store = tx.objectStore("folders");
      const all = await store.getAll();
      const moving = all.find((f) => f.id === id);
      if (!moving) return;
      if (moving.kind === "group") parentId = null; // groups don't nest
      const siblings = sortFolders(all.filter((f) => f.id !== id && f.kind === moving.kind && (f.parentId ?? null) === parentId));
      const at = beforeId ? siblings.findIndex((f) => f.id === beforeId) : -1;
      siblings.splice(at === -1 ? siblings.length : at, 0, { ...moving, parentId });
      for (const [i, f] of siblings.entries()) await store.put({ ...f, order: i });
    },
    { label: "Move folder" },
  );
}

export async function addToFolder(folder, ids) {
  const members = [...new Set([...(folder.members ?? []), ...ids])];
  return put("folders", { ...folder, members }, { label: `Add to ${folder.name}` });
}

export async function removeFromFolder(folder, ids) {
  return put("folders", { ...folder, members: (folder.members ?? []).filter((id) => !ids.includes(id)) }, { label: `Remove from ${folder.name}` });
}

// ── Rules ──────────────────────────────────

// Everything a rule might need to look at.
//   ctx: { standards, targets, classes, placements, schedule, today }

const codesOf = (thing, ctx) => {
  const ids = new Set([...(thing.record.standardIds ?? []), ...(thing.items ?? []).flatMap((i) => i.standardIds ?? [])]);
  return ctx.standards.filter((s) => ids.has(s.id)).map((s) => s.code.toLowerCase());
};
const targetTexts = (thing, ctx) => {
  const ids = new Set([...(thing.record.targetIds ?? []), ...(thing.items ?? []).flatMap((i) => i.targetIds ?? [])]);
  return ctx.targets.filter((t) => ids.has(t.id)).map((t) => t.text.toLowerCase());
};
const allText = (thing) =>
  [thing.record.title, thing.record.objective, thing.record.notes, thing.record.materials, thing.record.prompt, ...(thing.items ?? []).flatMap((i) => [i.title, i.notes, i.prompt])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
const placementsOf = (thing, ctx) =>
  ctx.placements.filter((p) => (thing.kind === "unit" ? p.kind === "unit" && p.unitId === thing.record.id : p.kind === "item" && p.itemId === thing.record.id));

// [start, end] of each class's dates for this thing.
function scheduledRanges(thing, ctx) {
  return placementsOf(thing, ctx)
    .map((p) => {
      if (thing.kind === "unit") {
        const d = unitDates(p, thing.items ?? [], ctx.schedule);
        return d.start ? [d.start, d.end] : null;
      }
      const date = effectiveDate(p, ctx.schedule).date;
      return date ? [date, date] : null;
    })
    .filter(Boolean);
}

function periodRange(value, ctx) {
  const today = ctx.today;
  const monday = mondayOf(today);
  if (value === "this-week") return [monday, addDays(monday, 6)];
  if (value === "next-week") return [addDays(monday, 7), addDays(monday, 13)];
  if (value === "next-14") return [today, addDays(today, 13)];
  if (value === "this-block") {
    const block = rotationOn(today, ctx.schedule.rotations);
    return block ? [block.start, block.end] : null;
  }
  return null;
}

// Each field: label, how its value is chosen, and the test.
export function ruleFields(ctx) {
  return {
    kind: {
      label: "Kind",
      options: [["unit", "Unit"], ["item", "Standalone classwork"]],
      test: (t, v) => t.kind === v,
    },
    type: {
      label: "Has classwork of type",
      options: ITEM_TYPES.map((x) => [x.id, x.label]),
      test: (t, v) => (t.kind === "item" ? t.record.type === v : (t.items ?? []).some((i) => i.type === v)),
    },
    // Color labels (only once there are some).
    ...(ctx.labels?.length
      ? {
          label: {
            label: "Has classwork with the color label",
            options: ctx.labels.map((l) => [l.id, l.name]),
            test: (t, v) => (t.kind === "item" ? [t.record] : t.items ?? []).some((i) => i.labels?.includes(v)),
          },
        }
      : {}),
    grade: {
      label: "Grade",
      options: GRADES.map((g) => [g.id, g.label]),
      test: (t, v) => t.record.grade === v,
    },
    standard: {
      label: "Uses a standard whose code contains",
      input: "text",
      test: (t, v) => Boolean(v) && codesOf(t, ctx).some((c) => c.includes(v.toLowerCase())),
    },
    target: {
      label: "Covers a learning target containing",
      input: "text",
      test: (t, v) => Boolean(v) && targetTexts(t, ctx).some((x) => x.includes(v.toLowerCase())),
    },
    text: {
      label: "Title, objective, or notes contain",
      input: "text",
      test: (t, v) => Boolean(v) && allText(t).includes(v.toLowerCase()),
    },
    edited: {
      label: "Edited in the last (days)",
      input: "number",
      test: (t, v) => {
        const since = addDays(ctx.today, -(Number(v) || 0));
        return [t.record, ...(t.items ?? [])].some((r) => (r.updatedAt ?? r.createdAt ?? "").slice(0, 10) >= since);
      },
    },
    class: {
      label: "Scheduled for class",
      options: ctx.classes.map((c) => [c.id, c.room ? `${c.name} (${c.room})` : c.name]),
      test: (t, v) => placementsOf(t, ctx).some((p) => p.classId === v),
    },
    scheduled: {
      label: "Scheduled",
      options: [["yes", "for at least one class"], ["no", "for no class yet"]],
      test: (t, v) => (placementsOf(t, ctx).length > 0) === (v === "yes"),
    },
    when: {
      label: "Scheduled during",
      options: [["this-week", "this week"], ["next-week", "next week"], ["next-14", "the next 14 days"], ["this-block", "this rotation or semester"]],
      test: (t, v) => {
        const range = periodRange(v, ctx);
        return Boolean(range) && scheduledRanges(t, ctx).some(([a, b]) => a <= range[1] && b >= range[0]);
      },
    },
    graded: {
      label: "Graded classwork",
      options: [["yes", "has some"], ["no", "has none"]],
      test: (t, v) => {
        const records = t.kind === "item" ? [t.record] : t.items ?? [];
        const graded = records.some((r) => (r.scoring ? r.scoring.kind !== "none" : r.type !== "lesson"));
        return graded === (v === "yes");
      },
    },
  };
}

export function matchesRules(thing, rules, fields) {
  const conditions = (rules?.conditions ?? []).filter((c) => fields[c.field]);
  if (!conditions.length) return false; // an empty smart folder shows nothing
  const check = (c) => fields[c.field].test(thing, c.value) !== Boolean(c.not);
  return rules.match === "any" ? conditions.some(check) : conditions.every(check);
}

// Built-in views at the top of the list (not editable).
export const LIBRARY = [
  { id: "lib:all", name: "All classwork", test: () => true },
  { id: "lib:units", name: "Units", test: (t) => t.kind === "unit" },
  { id: "lib:standalone", name: "Standalone", test: (t) => t.kind === "item" },
  { id: "lib:unscheduled", name: "Not scheduled", rules: { match: "all", conditions: [{ field: "scheduled", value: "no" }] } },
  { id: "lib:this-week", name: "Scheduled this week", rules: { match: "all", conditions: [{ field: "when", value: "this-week" }] } },
];

// Which things a library view, folder, smart folder, or group shows.
// (Classwork inside a unit, kind "unit-item", shows only in hand-made
// folders it was added to; views and smart folders list units instead.)
export function contentsOf(source, things, folders, fields) {
  const top = things.filter((t) => t.kind !== "unit-item");
  if (!source) return top;
  if (source.test) return top.filter(source.test);
  if (source.rules) return top.filter((t) => matchesRules(t, source.rules, fields));
  if (source.kind === "folder") return things.filter((t) => source.members?.includes(t.record.id));
  if (source.kind === "group") {
    const children = folders.filter((f) => f.parentId === source.id);
    const seen = new Set(children.flatMap((f) => contentsOf(f, things, folders, fields)).map((t) => t.record.id));
    return things.filter((t) => seen.has(t.record.id));
  }
  return top;
}

