// Translations of student-facing text, kept on the record they translate:
//
//   record.translations = { [language code]: { [field]: { text, from } } }
//     on a folder (title), an objective (text), a learning target (text),
//     and classwork (title, prompt), and inside a quiz's questions
//     (text; a choice's, a pair's and an extra answer's text and match).
//     from: the English it was translated from. If the English has been
//     changed since, the translation is out of date (see isStale).
//
// Copies of folders and classwork bring their translations along.

import { write } from "./db.js";
import { typeLabel } from "./classwork.js";
import { putWithRepeats } from "./repeats.js";
import { words } from "./target-words.js";
import { slipWords } from "./vocabulary.js";
import { familyWords, familyTargets } from "./family-slip.js";
import { PRINT_WORDS, printWords, putPrintWords } from "./print-words.js";

// Saved translation of one field: { text, from } or null.
export const translationOf = (record, code, field) => record?.translations?.[code]?.[field] ?? null;

export const isStale = (translation, english) => Boolean(translation) && translation.from !== (english ?? "").trim();

// One row of the Translations window: which text, and where it's kept.
//   path: where inside the record, when not on the record itself:
//     [["objectives", id]], or [["questions", id], ["choices", id]]
const row = (label, store, record, field, path = [], holder = record) => ({
  key: `${store}:${record.id}:${path.map(([, id]) => id).join("/")}:${field}`,
  label,
  store,
  id: record.id,
  path,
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
    ...unit.objectives.flatMap((o) => [row("Objective", "units", unit, "text", [["objectives", o.id]], o), ...targetRows(o.targetIds, targets)]),
    ...targetRows(unit.targetIds.filter((id) => !placed.has(id)), targets),
  ]);
}

// A folder's vocabulary. Kept apart from unitRows, so its words don't count
// as missing when printing learning goals or making slides of the day.
export function vocabularyRows(unit) {
  return written(
    (unit.vocabulary ?? []).flatMap((w) => {
      const at = [["vocabulary", w.id]];
      return [row("Word", "units", unit, "word", at, w), row("What it means", "units", unit, "meaning", at, w)];
    }),
  );
}

// The vocabulary words on a do-now's or exit ticket's slip (just the words:
// their meanings aren't printed there).
export const slipWordRows = (item, unit) => slipWords(item, unit).map((w) => row("Word", "units", unit, "word", [["vocabulary", w.id]], w));

// From a piece of classwork: its title, question and the targets it covers.
export function itemRows(item, targets) {
  return written([
    row("Title", "assignments", item, "title"),
    row(`${typeLabel(item.type)}: question`, "assignments", item, "prompt"),
    ...targetRows(item.targetIds, targets),
  ]);
}

// From a quiz's questions: what students read (not the sample answers,
// which are for the answer key). Kept apart from itemRows, so a quiz's
// questions don't count as missing when printing slips or slides.
export function questionRows(item) {
  return written(
    (item.questions ?? []).flatMap((q, i) => {
      const at = [["questions", q.id]];
      const name = `Question ${i + 1}`;
      const letter = (n) => String.fromCharCode(65 + n);
      return [
        row(name, "assignments", item, "text", at, q),
        ...(q.kind === "choice" ? q.choices ?? [] : []).map((c, n) => row(`${name}: choice ${letter(n)}`, "assignments", item, "text", [...at, ["choices", c.id]], c)),
        ...(q.kind === "matching" ? q.pairs ?? [] : []).flatMap((p, n) => [
          row(`${name}: pair ${n + 1}`, "assignments", item, "text", [...at, ["pairs", p.id]], p),
          row(`${name}: pair ${n + 1}, its match`, "assignments", item, "match", [...at, ["pairs", p.id]], p),
        ]),
        ...(q.kind === "matching" ? q.extras ?? [] : []).map((x) => row(`${name}: extra answer`, "assignments", item, "text", [...at, ["extras", x.id]], x)),
        ...(q.kind === "label" ? q.labels ?? [] : []).map((l, n) => row(`${name}: label ${n + 1}`, "assignments", item, "text", [...at, ["labels", l.id]], l)),
      ];
    }),
  );
}

// The fixed words on printed pages (see print-words.js), as rows.
export async function wordRows(languages, words = PRINT_WORDS) {
  const byCode = await Promise.all(languages.map(async (l) => [l.code, await printWords(l.code)]));
  return words.map((english) => ({
    key: `words:${english}`,
    label: "On the page",
    store: "words",
    english,
    translations: Object.fromEntries(byCode.filter(([, fixed]) => fixed[english]).map(([code, fixed]) => [code, { text: fixed[english], from: english }])),
  }));
}

// A folder's family slip: its title, message and success criteria, and the
// short texts on it.
export async function familyRows(unit, slip, settings, targets, languages) {
  const at = [["familySlips", slip.id]];
  return [
    ...written([row("Title", "units", unit, "title"), row("Message", "units", unit, "making", at, slip), ...(slip.criteria ? familyTargets(unit, targets).map((t) => row(words().One, "targets", t, "text")) : [])]),
    ...(await wordRows(languages, familyWords(slip, settings))),
  ];
}

// What a path leads to inside a record (see row), or undefined.
const holderAt = (record, path) => path.reduce((holder, [list, id]) => holder?.[list]?.find((x) => x.id === id), record);

// The record with one change made (a changed copy).
function withChange(record, { row, code, text, from }) {
  const change = (holder) => {
    const fields = { ...holder.translations?.[code] };
    if (text.trim()) fields[row.field] = { text: text.trim(), from };
    else delete fields[row.field];
    return { ...holder, translations: { ...holder.translations, [code]: fields } };
  };
  const along = (holder, path) => {
    if (!path.length) return change(holder);
    const [[list, id], ...rest] = path;
    return { ...holder, [list]: (holder[list] ?? []).map((x) => (x.id === id ? along(x, rest) : x)) };
  };
  return along(record, row.path ?? []);
}

// Make the same changes to records open on screen, in place, so an editor
// that saves its own copy a moment later keeps the translations.
// (Objectives and questions are changed in place too: their boxes hold on to them.)
export function applyTranslations(changes, records) {
  for (const c of changes) {
    const holder = holderAt(records.find((r) => r?.id === c.row.id), c.row.path ?? []);
    if (holder) holder.translations = withChange(holder, { ...c, row: { ...c.row, path: [] } }).translations;
  }
}

// Save changes in one step. changes: [{ row, code, text, from }]; empty
// text takes the translation away. Each record is read again here, so
// nothing else about it is overwritten.
export async function saveTranslations(changes) {
  const fixed = changes.filter((c) => c.row.store === "words");
  const onRecords = changes.filter((c) => c.row.store !== "words");
  await write([...new Set(onRecords.map((c) => c.row.store))], async (tx) => {
    if (fixed.length) await putPrintWords(tx, fixed.map((c) => ({ code: c.code, english: c.row.english, text: c.text })));
    for (const c of onRecords) {
      const store = tx.objectStore(c.row.store);
      const record = await store.get(c.row.id);
      if (!record) continue;
      const changed = { ...withChange(record, c), updatedAt: new Date().toISOString() };
      if (c.row.store === "assignments") await putWithRepeats(tx, changed);
      else await store.put(changed);
    }
  }, { label: "Translate" });
  if (fixed.length) document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "printWords" } }));
}
