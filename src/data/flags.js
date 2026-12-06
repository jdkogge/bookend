// Flags: the teacher's own markers for student work, like "Needs
// conversation" or "Come back later". One list for the whole app, so flags
// mean the same thing in every class (and add up across classes later).
//
// flag: { id, name, color, order }
//   color: one of FLAG_COLORS (nine, one per F number).
//   shape: one of FLAG_SHAPES, chosen separately from the color, so a flag
//          is never told apart by color alone. Older flags have no shape
//          saved and use their color's usual shape (markShape below).
//   order: its place in the list; the first flag is F 1, the second F 2...
//
// A student's flags on one piece of work are kept in their submission:
//   submission.flags = [flagId, ...]

import { getAll, write, newId } from "./db.js";

export const MAX_FLAGS = 9; // F 1 to F 9

export const FLAG_COLORS = [
  { id: "red", label: "Red", shape: "●" },
  { id: "orange", label: "Orange", shape: "▲" },
  { id: "yellow", label: "Yellow", shape: "◆" },
  { id: "green", label: "Green", shape: "■" },
  { id: "blue", label: "Blue", shape: "★" },
  { id: "purple", label: "Purple", shape: "✚" },
  // Shapes repeat from here, each paired with a color far from the first
  // one with that shape (teal vs orange, pink vs green, brown vs blue).
  { id: "teal", label: "Teal", shape: "▲" },
  { id: "pink", label: "Pink", shape: "■" },
  { id: "brown", label: "Brown", shape: "★" },
];

// The shapes a flag or color label can have. A new one starts with its
// color's usual shape; the teacher can pick any shape with any color.
export const FLAG_SHAPES = [
  { id: "circle", label: "Circle", shape: "●" },
  { id: "triangle", label: "Triangle", shape: "▲" },
  { id: "diamond", label: "Diamond", shape: "◆" },
  { id: "square", label: "Square", shape: "■" },
  { id: "star", label: "Star", shape: "★" },
  { id: "cross", label: "Cross", shape: "✚" },
];

export const flagColor = (flag) => FLAG_COLORS.find((c) => c.id === flag?.color) ?? FLAG_COLORS[0];

// The shape a flag or label shows: its own, or else its color's usual one.
export const markShape = (record) => FLAG_SHAPES.find((s) => s.id === record?.shape)?.shape ?? flagColor(record).shape;
// The id of that shape (for the Shape menu).
export const markShapeId = (record) => FLAG_SHAPES.find((s) => s.shape === markShape(record)).id;

// The flags a new workspace starts with (renamed or deleted in Settings).
export const STARTER_FLAGS = [
  { name: "Needs conversation", color: "red" },
  { name: "Misconception", color: "orange" },
  { name: "Come back later", color: "yellow" },
  { name: "Great example", color: "green" },
].map((f, order) => ({ ...f, id: `starter-flag-${order + 1}`, order }));

export async function listFlags() {
  return (await getAll("flags")).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function saveFlag(flag, label = "Edit flag") {
  return write(["flags"], (tx) => tx.objectStore("flags").put({ ...flag, updatedAt: new Date().toISOString() }), { label });
}

// Change some of a flag's fields (name, color, shape), reading the flag fresh, so
// quick changes one after another all stick.
export function updateFlag(id, changes, label = "Edit flag") {
  return write(["flags"], async (tx) => {
    const store = tx.objectStore("flags");
    const flag = await store.get(id);
    if (flag) await store.put({ ...flag, ...changes, updatedAt: new Date().toISOString() });
  }, { label });
}

export async function addFlag() {
  const flags = await listFlags();
  if (flags.length >= MAX_FLAGS) return null;
  // The first color not used yet.
  const color = FLAG_COLORS.find((c) => !flags.some((f) => f.color === c.id)) ?? FLAG_COLORS[flags.length % FLAG_COLORS.length];
  const flag = { id: newId(), name: `Flag ${flags.length + 1}`, color: color.id, shape: markShapeId({ color: color.id }), order: flags.length };
  await saveFlag(flag, "Add flag");
  return flag;
}

// Move a flag up (-1) or down (+1) the list; that changes its number.
export async function moveFlag(id, by) {
  const flags = await listFlags();
  const i = flags.findIndex((f) => f.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= flags.length) return;
  [flags[i], flags[j]] = [flags[j], flags[i]];
  await write(["flags"], async (tx) => {
    for (const [order, f] of flags.entries()) await tx.objectStore("flags").put({ ...f, order });
  }, { label: "Reorder flags" });
}

// How many pieces of work have this flag.
export async function flagUseCount(id) {
  return (await getAll("submissions")).filter((s) => s.flags?.includes(id)).length;
}

// Delete a flag, and take it off all work, in one step.
export async function deleteFlag(id) {
  await write(["flags", "submissions"], async (tx) => {
    const store = tx.objectStore("submissions");
    for (const s of await store.getAll()) {
      if (s.flags?.includes(id)) await store.put({ ...s, flags: s.flags.filter((f) => f !== id) });
    }
    await tx.objectStore("flags").delete(id);
    const rest = (await tx.objectStore("flags").getAll()).sort((a, b) => a.order - b.order);
    for (const [order, f] of rest.entries()) if (f.order !== order) await tx.objectStore("flags").put({ ...f, order });
  }, { label: "Delete flag" });
}
