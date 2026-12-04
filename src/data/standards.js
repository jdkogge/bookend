// Standards and standards packs.
//
// pack:     { id, name, subject, source, attribution, anchors, builtIn }
// standard: { id, packId, code, text, level, grades: ["3"], anchor, strand, retired }
//   level   how the source labels the grade, e.g. "3rd" or "HS Introductory"
//   grades  the class grade levels it applies to (for filtering)
//   retired kept for old assignments, but no longer offered when planning

import { getAll, getAllByIndex, put, putMany, remove, write } from "./db.js";
import { GRADES } from "./grades.js";
import { NCAS_ANCHORS_PACK } from "../standards/ncas-anchors.js";

// Anchor order (1-11) when a pack has anchors, then by code.
const byCode = (a, b) =>
  (a.anchor ?? Infinity) - (b.anchor ?? Infinity) || a.code.localeCompare(b.code, undefined, { numeric: true });

export async function listPacks() {
  return (await getAll("standardPacks")).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listStandards(packId) {
  const standards = packId ? await getAllByIndex("standards", "packId", packId) : await getAll("standards");
  return standards.sort(byCode);
}

// Standards to offer for a class's grade (active ones only by default).
export async function standardsForGrade(grade, { includeRetired = false } = {}) {
  return (await listStandards()).filter((s) => (includeRetired || !s.retired) && s.grades?.includes(grade));
}

export const saveStandard = (standard) => put("standards", standard);
export const deleteStandard = (id) => remove("standards", id, { label: "Delete standard" });
export const savePack = (pack) => put("standardPacks", pack);

// Delete a pack and all its standards, in one step.
export async function deletePack(packId) {
  await write(["standardPacks", "standards"], async (tx) => {
    const store = tx.objectStore("standards");
    for (const key of await store.index("packId").getAllKeys(packId)) await store.delete(key);
    await tx.objectStore("standardPacks").delete(packId);
  }, { label: "Delete standards pack" });
}

// Add a pack and its standards. Returns the new pack.
export async function addPack(pack, standards) {
  const saved = await savePack(pack);
  await putMany(
    "standards",
    standards.map((s) => ({ ...s, packId: saved.id, retired: false })),
  );
  return saved;
}

// The free built-in pack. Adding it twice does nothing.
export async function addBuiltInAnchors() {
  const packs = await listPacks();
  if (packs.some((p) => p.builtIn === NCAS_ANCHORS_PACK.pack.builtIn)) return null;
  return addPack(NCAS_ANCHORS_PACK.pack, NCAS_ANCHORS_PACK.standards);
}

// ── Reading pasted or CSV standards ────────

// "K-2" -> ["K","1","2"]; "9-12" or "HS" -> high school; "All" -> every grade;
// "3, 4" -> ["3","4"]. Unknown text -> [] (shown as a problem to fix).
export function parseGrades(text) {
  const ids = GRADES.map((g) => g.id);
  const normalize = (t) => {
    const x = t.trim().toUpperCase().replace(/(ST|ND|RD|TH)$/, "").replace(/^GRADE\s*/, "");
    if (x === "PRE-K" || x === "PREK") return "PK";
    if (x === "KINDER" || x === "KINDERGARTEN") return "K";
    if (x === "OTHER" || x === "MIXED") return "other";
    return x;
  };
  const result = new Set();
  for (const part of String(text).split(/[,;/]/)) {
    const p = part.trim();
    if (!p) continue;
    const upper = p.toUpperCase();
    if (upper === "ALL" || upper === "ALL GRADES") ids.forEach((id) => result.add(id));
    else if (upper === "HS" || upper.startsWith("HIGH SCHOOL") || upper.startsWith("HS ")) ["9", "10", "11", "12"].forEach((id) => result.add(id));
    else if (ids.includes(normalize(p))) result.add(normalize(p)); // e.g. "Pre-K" before ranges
    else if (/[–-]/.test(p)) {
      const [from, to] = p.split(/[–-]/).map(normalize);
      const a = ids.indexOf(from);
      const b = ids.indexOf(to);
      if (a !== -1 && b !== -1 && a <= b) ids.slice(a, b + 1).forEach((id) => result.add(id));
    }
  }
  return ids.filter((id) => result.has(id)); // in grade order
}

// Split one line of CSV (with "quoted, fields") or tab-separated text.
function splitLine(line) {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      cells.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

// Rows of "code, grade(s), standard text" from a CSV file or pasted
// spreadsheet cells. A header row (with "code" in it) is skipped.
// Returns { rows: [{ code, level, grades, text }], problems: ["line 4: ..."] }
export function parseStandardsText(text) {
  const rows = [];
  const problems = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    const cells = splitLine(line);
    if (index === 0 && /code/i.test(cells[0] ?? "")) return; // header
    const [code, level, ...rest] = cells;
    const standardText = rest.join(", ").trim();
    const grades = parseGrades(level ?? "");
    if (!code || !standardText) problems.push(`Line ${index + 1}: needs a code, a grade, and the standard’s text.`);
    else if (!grades.length) problems.push(`Line ${index + 1}: couldn’t read the grade “${level}”.`);
    else rows.push({ code, level, grades, text: standardText });
  });
  return { rows, problems };
}


// ── Several at once ────────────────────────

export async function deleteStandards(ids) {
  await write(["standards"], async (tx) => {
    for (const id of ids) await tx.objectStore("standards").delete(id);
  }, { label: `Delete ${ids.length === 1 ? "standard" : `${ids.length} standards`}` });
}

// Retire (or restore) several standards in one step.
export async function setRetired(ids, retired) {
  const now = new Date().toISOString();
  await write(["standards"], async (tx) => {
    const store = tx.objectStore("standards");
    for (const id of ids) {
      const s = await store.get(id);
      if (s) await store.put({ ...s, retired, updatedAt: now });
    }
  }, { label: `${retired ? "Retire" : "Restore"} ${ids.length === 1 ? "standard" : `${ids.length} standards`}` });
}
