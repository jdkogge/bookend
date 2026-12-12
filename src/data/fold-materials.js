// Classwork in a folder has no materials list of its own (2026-12-12):
// the folder's Main materials is the one list. foldItemMaterials moves
// any classwork's materials into its folder's list (no repeats, ticks
// kept) and empties the classwork's. Classwork not in a folder keeps its
// own list.
//
// Runs inside a database step (tx) wherever classwork with materials
// could arrive in a folder: the database upgrade, opening a backup,
// merging a backup, copying classwork into a folder.
// Kept free of other imports so db.js can use it.

const linesOf = (text) => String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

// "Pencils", "pencil" and "pencil(s)" are the same material.
// "Brushes" and "brush", "glasses" and "glass" too.
export const baseName = (name) => {
  const n = String(name).trim().toLowerCase().replace(/\s*\(s\)$/, "");
  if (/(s|sh|ch|x|z)es$/.test(n)) return n.slice(0, -2);
  return /[^s]s$/.test(n) ? n.slice(0, -1) : n;
};

// Adds lines to a folder (unit) record, without repeats. done: lines
// that were ticked where they came from. Returns true when it changed.
export function addToFolder(unit, lines, done = []) {
  const have = linesOf(unit.materials);
  const seen = new Set(have.map(baseName));
  const added = lines.map((l) => l.trim()).filter((l) => l && !seen.has(baseName(l)) && seen.add(baseName(l)));
  if (!added.length) return false;
  unit.materials = [...have, ...added].join("\n");
  const ticked = added.filter((l) => done.includes(l));
  if (ticked.length) unit.materialsDone = [...(unit.materialsDone ?? []), ...ticked];
  return true;
}

// itemIds: only these classwork (default: all of it).
export async function foldItemMaterials(tx, itemIds = null) {
  const items = tx.objectStore("assignments");
  const units = tx.objectStore("units");
  const all = itemIds ? await Promise.all(itemIds.map((id) => items.get(id))) : await items.getAll();
  for (const item of all) {
    if (!item?.unitId || !(item.materials ?? "").trim()) continue;
    const unit = await units.get(item.unitId);
    if (!unit) continue;
    if (addToFolder(unit, linesOf(item.materials), item.materialsDone ?? [])) await units.put(unit);
    const { materials, materialsDone, ...rest } = item;
    await items.put(rest);
  }
}
