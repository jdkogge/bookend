// How much space the app's data takes, and the limit for scans kept in it.
//
// Why a limit: a backup is built as one piece of text with every kept scan
// inside it, and browsers can't make one piece of text much bigger than
// about 500 MB (Chrome). Scans grow by a third inside a backup, so above
// roughly 400 MB of kept scans, backups would start to fail. The browser
// itself would allow far more. The app is meant to hold what you're
// grading now; the cloud folder holds everything else.

import { getAll, getSetting, setSetting, RECORD_STORES } from "./db.js";

export const SCAN_LIMIT_CHOICES = [100, 200, 300, 400]; // MB
export const DEFAULT_SCAN_LIMIT = 300;
const MB = 1e6;

export async function scanLimitBytes() {
  const mb = Number(await getSetting("scanLimitMB", DEFAULT_SCAN_LIMIT));
  return (SCAN_LIMIT_CHOICES.includes(mb) ? mb : DEFAULT_SCAN_LIMIT) * MB;
}

export const setScanLimit = (mb) => setSetting("scanLimitMB", mb);

// Scans kept in the app: the total, and each task's share, largest first.
// Scans of classwork in Recently deleted still take space (trashed).
//   { total, trashed, byScan: [{ scan, bytes }] }
export async function scanUsage() {
  const scans = await getAll("scans");
  const keptBytes = (scan) => scan.files.filter((f) => f.where === "app").reduce((n, f) => n + (f.size || 0), 0);
  const trashed = (await getAll("trash"))
    .flatMap((e) => e.records.filter((x) => x.store === "scans"))
    .reduce((n, x) => n + keptBytes(x.record), 0);
  const byScan = scans
    .map((scan) => ({ scan, bytes: keptBytes(scan) }))
    .filter((x) => x.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  return { total: byScan.reduce((n, x) => n + x.bytes, trashed), trashed, byScan };
}

// Pictures on a piece of classwork's questions (data/questions.js keeps
// each one's bytes on the question itself).
const imageBytes = (item) => (item.questions ?? []).reduce((n, q) => n + (q.image?.bytes?.byteLength ?? 0), 0);

// Pictures on a folder's vocabulary (kept on each word) and family slip.
const unitImageBytes = (unit) => [...(unit.vocabulary ?? []), ...(unit.familySlips ?? [])].reduce((n, w) => n + (w.image?.bytes?.byteLength ?? 0), 0);
const picturesIn = (store, record) => (store === "assignments" ? imageBytes(record) : store === "units" ? unitImageBytes(record) : 0);

// Everything else (classes, plans, grades...), roughly: its size as text,
// plus question and vocabulary pictures (which don't count as text). Scans in Recently
// deleted are counted with the scans instead.
export async function otherDataBytes() {
  let bytes = 0;
  for (const store of RECORD_STORES) {
    if (store === "scanFiles") continue;
    const records = await getAll(store);
    bytes += JSON.stringify(records).length;
    bytes += records.reduce((n, record) => n + picturesIn(store, record), 0);
    if (store === "trash") bytes += records.reduce((n, e) => n + e.records.reduce((m, x) => m + picturesIn(x.store, x.record), 0), 0);
  }
  return bytes;
}

// Question pictures, largest first: [{ item, question, number, bytes }]
// (number: the question's place in its quiz, from 1).
export async function questionImages() {
  return (await getAll("assignments"))
    .flatMap((item) => (item.questions ?? []).map((question, i) => ({ item, question, number: i + 1, bytes: question.image?.bytes?.byteLength ?? 0 })))
    .filter((x) => x.question.image)
    .sort((a, b) => b.bytes - a.bytes);
}

// Vocabulary pictures, largest first: [{ unit, word, bytes }]
export async function wordImages() {
  return (await getAll("units"))
    .flatMap((unit) => (unit.vocabulary ?? []).filter((word) => word.image).map((word) => ({ unit, word, bytes: word.image.bytes?.byteLength ?? 0 })))
    .sort((a, b) => b.bytes - a.bytes);
}

// Recently deleted, largest first, each with about how much it takes:
// [{ entry, bytes }]
export async function trashSizes() {
  const kept = (scan) => scan.files.filter((f) => f.where === "app").reduce((n, f) => n + (f.size || 0), 0);
  return (await getAll("trash"))
    .map((entry) => ({
      entry,
      bytes:
        JSON.stringify(entry.records).length +
        entry.records.reduce((n, { store, record }) => n + (store === "scans" ? kept(record) : picturesIn(store, record)), 0),
    }))
    .sort((a, b) => b.bytes - a.bytes);
}

// What the browser says: { usage, quota } in bytes, or null if it can't say.
export async function browserEstimate() {
  try {
    const { usage, quota } = (await navigator.storage?.estimate?.()) ?? {};
    return typeof quota === "number" ? { usage: usage ?? 0, quota } : null;
  } catch {
    return null;
  }
}

// About how much kept files will take (photos are shrunk when kept, so
// they count as at most 1.5 MB each).
export const estimateKeptSize = (files) =>
  files.reduce((n, f) => n + (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? f.size : Math.min(f.size, 1.5 * MB)), 0);
