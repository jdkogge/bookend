// Materials Setup keeps: material sets, materials remembered from Teach,
// and which materials can't share the tables.
//
// A material set is a named list of materials a kind of work needs
// ("Clay": clay, slip, clay tools, mats), set up once in Setup → Material
// sets and added to a folder or a piece of classwork in Plans in one go.
// A pair "not with" ("pencils" not with "clay") marks two materials that
// shouldn't be out at the same time; Teach warns when a script has both
// on the tables (its Out and Away lines).
//
// The data setting "materialSets" (in backups):
//   { sets: [{ id, name, items }], apart: [[a, b]], known: [name] }
//     items: text, one material per line (like Plans' materials).
//     apart: pairs of material names, matched without caring about
//            capitals or a plural s.
//     known: materials first written on a Teach Out line on a day with
//            no folder (a folder's go into its Main materials), so they
//            are recognized from then on.

import { getSetting, setDataSetting, newId } from "./db.js";
import { baseName } from "./fold-materials.js";

const linesOf = (text) => String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

const SETTING = "materialSets";
const EMPTY = { sets: [], apart: [], known: [] };

// Kept in memory too, so Plans' materials lists (drawn at once, not
// waiting for the database) can offer the sets.
let cache = EMPTY;
export const cachedMaterialSets = () => cache;

export async function loadMaterialSets() {
  const saved = (await getSetting(SETTING)) ?? EMPTY;
  cache = { sets: saved.sets ?? [], apart: saved.apart ?? [], known: saved.known ?? [] };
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
// Remembered materials (not in a set or in Plans), shown in Setup → Materials.
export const addKnown = (name) => change((m) => {
  Object.assign(m, withKnown(m, [name.trim()].filter(Boolean)));
});
export const forgetKnown = (name) => change((m) => {
  m.known = (m.known ?? []).filter((n) => n !== name);
});

// ── Matching names ────────────────────────
// "Pencils", "pencil" and "pencil(s)" are the same material.
// "Brushes" and "brush", "glasses" and "glass" too.
export { baseName };
export const sameMaterial = (a, b) => baseName(a) === baseName(b);

// Every material named in the sets (and remembered from Out lines), in
// order, without repeats.
export function setMaterials(m = cache) {
  return unique([...m.sets.flatMap((s) => linesOf(s.items)), ...(m.known ?? [])]);
}
// Remembered at once in memory (Teach saves the setting itself, in the
// same Undo step as the script).
export function rememberMaterials(names) {
  cache = withKnown(cache, names);
}
// The setting with names added to `known` (used inside a database step).
export function withKnown(m, names) {
  return { ...m, known: unique([...(m.known ?? []), ...names]) };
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

// ── New materials on an Out line ─────────
// The materials an Out line names that aren't known yet ("Table
// managers get sponges and water buckets" → ["Sponges", "Water buckets"]
// when neither is known). text: the line without its job name. The line
// is split on commas, "and", "&" and "+"; a leading verb ("get", "gets",
// "passes out"), words like "the" or "each", and a phrase after the
// material ("for each table", "out of the bin") are left off. Pieces
// longer than four words are skipped, so a whole sentence never becomes
// a material.
const VERBS = ["pass out", "hand out", "put out", "set out", "lay out", "bring out", "take out", "give out", "get out", "pass around", "grab", "get", "bring", "fetch", "collect", "take", "put", "set", "pass", "hand", "give", "use"];
const LEADING = /^(the|a|an|some|their|your|our|his|her|each|every|all|more|extra|new|enough|one|two|three|four|five|six|\d+)\s+/i;
const AFTER = /\s+(out|ready|away|for|to|on|onto|at|from|in|into|by|with|per|so|until|when|while|before|after)\b.*$/i;
const NOT_MATERIALS = new Set(["it", "them", "this", "that", "these", "those", "everything", "everyone", "things", "stuff", "supplies", "materials", "out", "ready"]);
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function newMaterialsIn(text, known) {
  const found = [];
  for (let piece of String(text).split(/,|;|\band\b|&|\+/i)) {
    piece = piece.replace(/[.!?:"“”()]+/g, " ").replace(/\s+/g, " ").trim();
    for (const v of VERBS) {
      // "get out" also matches "gets out" ("sets of brushes" isn't a verb).
      const [verb, ...rest] = v.split(" ");
      const m = piece.match(new RegExp(`^${[`${verb}(?:e?s)?`, ...rest].join(" ")}\\b(?!\\s+of\\b)\\s*`, "i"));
      if (m) {
        piece = piece.slice(m[0].length);
        break;
      }
    }
    while (LEADING.test(piece)) piece = piece.replace(LEADING, "");
    piece = piece.replace(AFTER, "").trim();
    if (!piece || NOT_MATERIALS.has(piece.toLowerCase())) continue;
    if (piece.split(" ").length > 4 || !/^[a-z][a-z' -]*$/i.test(piece)) continue;
    if (materialsIn(piece, known).length) continue;
    found.push(capital(piece));
  }
  return unique(found);
}
