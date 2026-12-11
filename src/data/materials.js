// Material sets and which materials can't share the tables.
//
// A material set is a named list of materials a kind of work needs
// ("Clay": clay, slip, clay tools, mats), set up once in Setup → Material
// sets and added to a folder or a piece of classwork in Plans in one go.
// A pair "not with" ("pencils" not with "clay") marks two materials that
// shouldn't be out at the same time; Teach warns when a script has both
// on the tables (its Out and Away lines).
//
// The data setting "materialSets" (in backups):
//   { sets: [{ id, name, items }], apart: [[a, b]] }
//     items: text, one material per line (like Plans' materials).
//     apart: pairs of material names, matched without caring about
//            capitals or a plural s.

import { getSetting, setDataSetting, newId } from "./db.js";

const linesOf = (text) => String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

const SETTING = "materialSets";
const EMPTY = { sets: [], apart: [] };

// Kept in memory too, so Plans' materials lists (drawn at once, not
// waiting for the database) can offer the sets.
let cache = EMPTY;
export const cachedMaterialSets = () => cache;

export async function loadMaterialSets() {
  const saved = (await getSetting(SETTING)) ?? EMPTY;
  cache = { sets: saved.sets ?? [], apart: saved.apart ?? [] };
  return cache;
}
document.addEventListener("settingschange", (e) => {
  if ([SETTING, "all"].includes(e.detail?.name)) loadMaterialSets();
});
loadMaterialSets();

async function change(fn) {
  const next = structuredClone(await loadMaterialSets());
  const result = fn(next);
  cache = next;
  await setDataSetting(SETTING, next);
  return result;
}

export const addSet = (name) => change((m) => {
  const set = { id: newId(), name, items: "" };
  m.sets.push(set);
  return set;
});
export const changeSet = (id, changes) => change((m) => {
  const set = m.sets.find((s) => s.id === id);
  if (set) Object.assign(set, changes);
});
export const moveSet = (id, by) => change((m) => {
  const i = m.sets.findIndex((s) => s.id === id);
  const to = i + by;
  if (i < 0 || to < 0 || to >= m.sets.length) return;
  [m.sets[i], m.sets[to]] = [m.sets[to], m.sets[i]];
});
export const deleteSet = (id) => change((m) => {
  m.sets = m.sets.filter((s) => s.id !== id);
});
export const addApart = (a, b) => change((m) => {
  if (!a.trim() || !b.trim() || sameMaterial(a, b)) return;
  if (m.apart.some(([x, y]) => (sameMaterial(x, a) && sameMaterial(y, b)) || (sameMaterial(x, b) && sameMaterial(y, a)))) return;
  m.apart.push([a.trim(), b.trim()]);
});
export const deleteApart = (i) => change((m) => {
  m.apart.splice(i, 1);
});

// ── Matching names ────────────────────────
// "Pencils", "pencil" and "pencil(s)" are the same material.
// "Brushes" and "brush", "glasses" and "glass" too.
export const baseName = (name) => {
  const n = String(name).trim().toLowerCase().replace(/\s*\(s\)$/, "");
  if (/(s|sh|ch|x|z)es$/.test(n)) return n.slice(0, -2);
  return /[^s]s$/.test(n) ? n.slice(0, -1) : n;
};
export const sameMaterial = (a, b) => baseName(a) === baseName(b);

// Every material named in the sets, in order, without repeats.
export function setMaterials(m = cache) {
  return unique(m.sets.flatMap((s) => linesOf(s.items)));
}
export function unique(names) {
  const seen = new Set();
  return names.filter((n) => {
    const key = baseName(n);
    return key && !seen.has(key) && seen.add(key);
  });
}

// Material sets as names an Out or Away line can use, each standing for
// every material in its set: "Clay set" always, and the set's own name
// ("Glazing") too when no material has that name (a set "Clay" holding
// clay: "clay" is the material, "clay set" the whole set).
// Returns a Map: the name → the set's materials.
export function setNames(materials, m = cache) {
  const refs = new Map();
  for (const s of m.sets) {
    const name = String(s.name ?? "").trim();
    const items = linesOf(s.items);
    if (!name || !items.length) continue;
    if (!/\bset$/i.test(name)) refs.set(`${name} set`, items);
    if (!materials.some((x) => sameMaterial(x, name))) refs.set(name, items);
  }
  return refs;
}

// The materials named in a line of text ("Tool managers get pencils and
// clay" → ["pencils", "clay"]), as known names. A longer name wins over
// a shorter one inside it ("clay tools" over "clay").
export function materialsIn(text, known) {
  const t = ` ${String(text).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const found = [];
  const taken = [];
  for (const name of [...known].sort((a, b) => b.length - a.length)) {
    const base = baseName(name).replace(/[^a-z0-9]+/g, " ").trim();
    if (!base) continue;
    for (const form of [`${base}es`, `${base}s`, base]) {
      const at = t.indexOf(` ${form} `);
      if (at < 0) continue;
      const span = [at, at + form.length + 1];
      if (taken.some(([a, b]) => span[0] < b && a < span[1])) continue;
      taken.push(span);
      found.push({ name, at });
      break;
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.name);
}

// The material the last word(s) before the cursor could be finished as
// with Tab ("Tool managers get pen" → "pencils"), or null.
// Returns { name, from } where from is where the finished words start.
export function materialToFinish(before, known) {
  const words = [...before.matchAll(/\S+/g)];
  if (!words.length || /\s$/.test(before)) return null;
  for (let k = Math.min(3, words.length); k >= 1; k--) {
    const from = words[words.length - k].index;
    const part = before.slice(from).toLowerCase();
    if (part.length < 2) continue;
    const name = known.find((n) => n.toLowerCase().startsWith(part) && n.toLowerCase() !== part);
    if (name) return { name, from };
  }
  return null;
}

// Pairs of materials (from `on`) that shouldn't be out together.
export function clashes(on, apart = cache.apart) {
  const list = [];
  for (const [a, b] of apart) {
    const x = on.find((n) => sameMaterial(n, a));
    const y = on.find((n) => sameMaterial(n, b));
    if (x && y) list.push([x, y]);
  }
  return list;
}
