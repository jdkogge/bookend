// Shelves in Plans, like Lightroom's collections. On screen these are
// "shelves" (and "smart shelves"); a unit is called a "folder" (2026-12-08).
// The stored names (the "folders" store, kind "folder") stay, so setups and
// backups keep working.
//
// folder: { id, name, kind, members, rules, order, createdAt }
//   kind "folder"  a hand-picked set (like a collection): members = [ids of
//                  units and standalone classwork]. One unit can be in many
//                  folders; removing it from a folder never deletes it.
//   kind "smart"   fills itself: rules = { match: "all" | "any", conditions }
//                  condition = { field, value, not }
//   order          place among folders of the same kind (set by dragging;
//                  folders without one sort by name after).
//
// Like kinds sit together: folders, then smart folders.
// (Folder groups were removed 2026-12-05. Groups in older data or
// backups are skipped, and their folders simply aren't in a group.)
//
// A "thing" in Classwork: { kind: "unit", record, items },
//                         { kind: "item", record } (standalone), or
//                         { kind: "unit-item", record, unit } (in a unit;
//                         listed under Classwork, and in folders it was
//                         added to from the timeline).

import { getAll, put, write } from "./db.js";
import { words } from "./target-words.js";
import { addDays, mondayOf, todayIso } from "./dates.js";
import { ITEM_TYPES } from "./classwork.js";
import { GRADES, coversGrade } from "./grades.js";
import { fitsBand, bandRangeText } from "./grade-bands.js";
import { rotationOn } from "./schedule.js";
import { unitDates, effectiveDate } from "./scheduling.js";

export async function listFolders() {
  return sortFolders((await getAll("folders")).filter((f) => f.kind !== "group"));
}

export const saveFolder = ({ parentId, ...f }) => put("folders", { ...f, name: f.name.trim() }, { label: f.id ? "Edit shelf" : `New ${f.kind === "smart" ? "smart shelf" : "shelf"}` });

export async function deleteFolder(folder) {
  await write(["folders"], (tx) => tx.objectStore("folders").delete(folder.id), { label: "Delete shelf" });
}

const KIND_RANK = { folder: 0, smart: 1 };

// Folders in the order they're listed (see the top of this file).
export function sortFolders(list) {
  return [...list].sort(
    (a, b) =>
      (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9) ||
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

// Move a folder by dragging: in front of another folder of the same kind
// (beforeId), or to the end. Renumbers its kind, all in one step (one Undo).
export async function moveFolder(id, { beforeId = null } = {}) {
  await write(
    ["folders"],
    async (tx) => {
      const store = tx.objectStore("folders");
      const all = (await store.getAll()).filter((f) => f.kind !== "group");
      const moving = all.find((f) => f.id === id);
      if (!moving) return;
      const siblings = sortFolders(all.filter((f) => f.id !== id && f.kind === moving.kind));
      const at = beforeId ? siblings.findIndex((f) => f.id === beforeId) : -1;
      siblings.splice(at === -1 ? siblings.length : at, 0, moving);
      for (const [i, { parentId, ...f }] of siblings.entries()) await store.put({ ...f, order: i });
    },
    { label: "Move shelf" },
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
//   ctx: { standards, targets, classes, placements, schedule, labels, bands, today }

const codesOf = (thing, ctx) => {
  const ids = new Set([...(thing.record.standardIds ?? []), ...(thing.items ?? []).flatMap((i) => i.standardIds ?? [])]);
  return ctx.standards.filter((s) => ids.has(s.id)).map((s) => s.code.toLowerCase());
};
const targetTexts = (thing, ctx) => {
  const ids = new Set([...(thing.record.targetIds ?? []), ...(thing.items ?? []).flatMap((i) => i.targetIds ?? [])]);
  return ctx.targets.filter((t) => ids.has(t.id)).map((t) => t.text.toLowerCase());
};
const allText = (thing) =>
  [thing.record.title, ...(thing.record.objectives ?? []).map((o) => o.text), thing.record.objective, thing.record.notes, thing.record.materials, thing.record.prompt, ...(thing.items ?? []).flatMap((i) => [i.title, i.notes, i.prompt])]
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
      options: [["unit", "Folder"], ["item", "Classwork not in a folder"]],
      test: (t, v) => t.kind === v,
    },
    type: {
      label: "Has classwork of type",
      options: ITEM_TYPES.map((x) => [x.id, x.label]),
      test: (t, v) => (t.kind !== "unit" ? t.record.type === v : (t.items ?? []).some((i) => i.type === v)),
    },
    // Color labels (only once there are some).
    ...(ctx.labels?.length
      ? {
          label: {
            label: "Has classwork with the color label",
            options: ctx.labels.map((l) => [l.id, l.name]),
            test: (t, v) => (t.kind !== "unit" ? [t.record] : t.items ?? []).some((i) => i.labels?.includes(v)),
          },
        }
      : {}),
    // Matches work for that grade alone or for a range that includes it.
    grade: {
      label: "Grade includes",
      options: GRADES.map((g) => [g.id, g.label]),
      test: (t, v) => coversGrade(t.unit ?? t.record, v), // classwork in a unit: the unit's grades
    },
    // Work whose whole range fits inside the band (Setup → Grade bands).
    ...(ctx.bands?.length
      ? {
          band: {
            label: "Grade band is",
            options: ctx.bands.map((b) => [b.id, b.name || bandRangeText(b)]),
            test: (t, v) => fitsBand(t.unit ?? t.record, ctx.bands.find((b) => b.id === v)),
          },
        }
      : {}),
    standard: {
      label: "Uses a standard whose code contains",
      input: "text",
      test: (t, v) => Boolean(v) && codesOf(t, ctx).some((c) => c.includes(v.toLowerCase())),
    },
    target: {
      label: `Covers a ${words().one} containing`,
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

// What shows when no shelf is chosen: every folder, and the classwork
// that isn't in one. It's the first row in the Shelves list.
export const EVERYTHING = { id: "lib:all", name: "All folders", test: () => true };

// Built-in shelves at the top of the list (not editable). Only All
// folders: built-in shelves that couldn't be deleted were confusing
// (2026-12-08). A smart shelf can still fill itself with "Not scheduled"
// or "Scheduled this week".
export const LIBRARY = [EVERYTHING];

// Not a shelf of things in Plans: folders and classwork deleted in the
// last 30 days (trash.js), which the page lists with Restore.
export const RECENTLY_DELETED = { id: "lib:trash", name: "Recently deleted", test: () => false };

// Which things a library view, folder, or smart folder shows.
// (Classwork inside a unit, kind "unit-item", shows only in hand-made
// folders it was added to; views and smart folders list units instead.)
export function contentsOf(source, things, fields) {
  const top = things.filter((t) => t.kind !== "unit-item");
  if (!source) return top;
  if (source.test) return top.filter(source.test);
  if (source.rules) return top.filter((t) => matchesRules(t, source.rules, fields));
  if (source.kind === "folder") return things.filter((t) => source.members?.includes(t.record.id));
  return top;
}

