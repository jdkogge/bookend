// Translations of student-facing text, kept on the record they translate:
//
//   record.translations = { [language code]: { [field]: { text, from } } }
//     on a folder (title), an objective (text), a learning target (text),
//     and classwork (title, prompt).
//     from: the English it was translated from. If the English has been
//     changed since, the translation is out of date (see isStale).
//
// Copies of folders and classwork bring their translations along.

import { write } from "./db.js";
import { typeLabel } from "./classwork.js";
import { words } from "./target-words.js";

// Saved translation of one field: { text, from } or null.
export const translationOf = (record, code, field) => record?.translations?.[code]?.[field] ?? null;

export const isStale = (translation, english) => Boolean(translation) && translation.from !== (english ?? "").trim();

// One row of the Translations window: which text, and where it's kept.
const row = (label, store, record, field, objectiveId = null, holder = record) => ({
  key: `${store}:${record.id}:${objectiveId ?? ""}:${field}`,
  label,
  store,
  id: record.id,
  objectiveId,
  field,
  english: (holder[field] ?? "").trim(),
  translations: Object.fromEntries(Object.entries(holder.translations ?? {}).map(([code, fields]) => [code, fields[field]]).filter(([, t]) => t)),
});
const written = (rows) => rows.filter((r) => r.english);
const targetRows = (ids, targets) => (ids ?? []).map((id) => targets.find((t) => t.id === id)).filter(Boolean).map((t) => row(words().One, "targets", t, "text"));

// Everything students may see from a folder: its title and learning goals.
export function unitRows(unit, targets) {
  const placed = new Set(unit.objectives.flatMap((o) => o.targetIds));
  return written([
    row("Title", "units", unit, "title"),
    ...unit.objectives.flatMap((o) => [row("Objective", "units", unit, "text", o.id, o), ...targetRows(o.targetIds, targets)]),
    ...targetRows(unit.targetIds.filter((id) => !placed.has(id)), targets),
  ]);
}

// From a piece of classwork: its title, question and the targets it covers.
export function itemRows(item, targets) {
  return written([
    row("Title", "assignments", item, "title"),
    row(`${typeLabel(item.type)}: question`, "assignments", item, "prompt"),
    ...targetRows(item.targetIds, targets),
  ]);
}

// The record with one change made (a changed copy).
function withChange(record, { row, code, text, from }) {
  const change = (holder) => {
    const fields = { ...holder.translations?.[code] };
    if (text.trim()) fields[row.field] = { text: text.trim(), from };
    else delete fields[row.field];
    return { ...holder, translations: { ...holder.translations, [code]: fields } };
  };
  if (!row.objectiveId) return change(record);
  return { ...record, objectives: record.objectives.map((o) => (o.id === row.objectiveId ? change(o) : o)) };
}

// Make the same changes to records open on screen, in place, so an editor
// that saves its own copy a moment later keeps the translations.
// (Objectives are changed in place too: their boxes hold on to them.)
export function applyTranslations(changes, records) {
  for (const c of changes) {
    const record = records.find((r) => r?.id === c.row.id);
    if (!record) continue;
    const holder = c.row.objectiveId ? record.objectives.find((o) => o.id === c.row.objectiveId) : record;
    if (holder) holder.translations = withChange(holder, { ...c, row: { ...c.row, objectiveId: null } }).translations;
  }
}

// Save changes in one step. changes: [{ row, code, text, from }]; empty
// text takes the translation away. Each record is read again here, so
// nothing else about it is overwritten.
export function saveTranslations(changes) {
  return write([...new Set(changes.map((c) => c.row.store))], async (tx) => {
    for (const c of changes) {
      const store = tx.objectStore(c.row.store);
      const record = await store.get(c.row.id);
      if (record) await store.put({ ...withChange(record, c), updatedAt: new Date().toISOString() });
    }
  }, { label: "Translate" });
}
