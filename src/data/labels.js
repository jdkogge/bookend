// Color labels: the teacher's own markers for classwork, like "High rigor",
// "Non-academic" or "Reading focus". They show as colored marks on the
// Schedule and in Plans, so the mix of work is easy to see at a glance.
// One list for the whole app; optional (the list starts empty).
//
// label: { id, name, color, order }
//   color: one of FLAG_COLORS (nine, one per L number).
//   shape: one of FLAG_SHAPES, chosen separately (missing on older labels:
//          they use their color's usual shape). Same as flags.
//   order: its place in the list; the first label is L 1, the second L 2...
//
// A classwork item's labels are kept on the item:
//   item.labels = [labelId, ...]

import { getAll, write, newId } from "./db.js";
import { FLAG_COLORS, markShapeId } from "./flags.js";

export const MAX_LABELS = 9; // L 1 to L 9
export const LABEL_COLORS = FLAG_COLORS;
export const labelColor = (label) => LABEL_COLORS.find((c) => c.id === label?.color) ?? LABEL_COLORS[0];

export async function listLabels() {
  return (await getAll("labels")).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

// The labels on one item, in the list's order (missing ones skipped).
export const labelsOf = (item, labels) => labels.filter((l) => item?.labels?.includes(l.id));

// Change some of a label's fields (name, color, shape), reading it fresh.
export function updateLabel(id, changes, label = "Edit color label") {
  return write(["labels"], async (tx) => {
    const store = tx.objectStore("labels");
    const record = await store.get(id);
    if (record) await store.put({ ...record, ...changes, updatedAt: new Date().toISOString() });
  }, { label });
}

export async function addLabel() {
  const labels = await listLabels();
  if (labels.length >= MAX_LABELS) return null;
  const color = LABEL_COLORS.find((c) => !labels.some((l) => l.color === c.id)) ?? LABEL_COLORS[labels.length % LABEL_COLORS.length];
  const record = { id: newId(), name: `Label ${labels.length + 1}`, color: color.id, shape: markShapeId({ color: color.id }), order: labels.length, updatedAt: new Date().toISOString() };
  await write(["labels"], (tx) => tx.objectStore("labels").put(record), { label: "Add color label" });
  return record;
}

// Move a label up (-1) or down (+1) the list; that changes its number.
export async function moveLabel(id, by) {
  const labels = await listLabels();
  const i = labels.findIndex((l) => l.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= labels.length) return;
  [labels[i], labels[j]] = [labels[j], labels[i]];
  await write(["labels"], async (tx) => {
    for (const [order, l] of labels.entries()) await tx.objectStore("labels").put({ ...l, order });
  }, { label: "Reorder color labels" });
}

// How many classwork items have this label.
export async function labelUseCount(id) {
  return (await getAll("assignments")).filter((i) => i.labels?.includes(id)).length;
}

// Delete a label, and take it off all classwork, in one step.
export async function deleteLabel(id) {
  await write(["labels", "assignments"], async (tx) => {
    const items = tx.objectStore("assignments");
    for (const i of await items.getAll()) {
      if (i.labels?.includes(id)) await items.put({ ...i, labels: i.labels.filter((x) => x !== id) });
    }
    const store = tx.objectStore("labels");
    await store.delete(id);
    const rest = (await store.getAll()).sort((a, b) => a.order - b.order);
    for (const [order, l] of rest.entries()) if (l.order !== order) await store.put({ ...l, order });
  }, { label: "Delete color label" });
}

// Put a label on several items, or take it off: if every one already has
// it, it comes off all of them; otherwise it goes on all of them (like
// Lightroom). Returns true if it was put on.
export async function toggleLabel(itemIds, labelId) {
  let on = false;
  await write(["assignments"], async (tx) => {
    const store = tx.objectStore("assignments");
    const items = (await Promise.all(itemIds.map((id) => store.get(id)))).filter(Boolean);
    on = !items.every((i) => i.labels?.includes(labelId));
    for (const i of items) {
      const rest = (i.labels ?? []).filter((x) => x !== labelId);
      await store.put({ ...i, labels: on ? [...rest, labelId] : rest });
    }
  }, { label: "Color label" });
  return on;
}
