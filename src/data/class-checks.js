// Class checks: a quick show of hands for the whole class on one piece of
// classwork's learning targets / success criteria. For each one the
// teacher counts hands for "got it", "almost" and "not yet".
//
// One record per class, date and classwork (itemId null when nothing was
// planned that day):
//   { id, classId, date, itemId, rows: [{ targetId, text, got, almost, notYet }] }
// Each row keeps the criterion's text as it read that day, so results still
// make sense if the target is edited or deleted later. Rows typed on the
// spot have targetId null and are saved with this check only.
//
// No names are kept: only counts.

import { getAll, write, newId } from "./db.js";

export const STORE = "classChecks";

export const COUNTS = [
  { key: "got", label: "Got it" },
  { key: "almost", label: "Almost" },
  { key: "notYet", label: "Not yet" },
];

export const listClassChecks = () => getAll(STORE);

// The saved check for this class, date and classwork, or null.
export function findCheck(checks, classId, date, itemId) {
  return checks.find((c) => c.classId === classId && c.date === date && (c.itemId ?? null) === (itemId ?? null)) ?? null;
}

// Hands counted in one row.
export const handsIn = (row) => COUNTS.reduce((sum, { key }) => sum + (Number(row[key]) || 0), 0);

// Anything worth keeping? (A row with a count, or a typed criterion.)
const hasCounts = (row) => handsIn(row) > 0;

// Save (or, when every count is empty, delete) one class check. One Undo step.
export async function saveClassCheck(check) {
  const rows = check.rows.map((r) => ({
    targetId: r.targetId ?? null,
    text: (r.text ?? "").trim(),
    got: Number(r.got) || 0,
    almost: Number(r.almost) || 0,
    notYet: Number(r.notYet) || 0,
  })).filter((r) => r.text || hasCounts(r));
  const keep = rows.some(hasCounts);
  if (!keep && !check.id) return null;
  const record = { ...check, id: check.id ?? newId(), itemId: check.itemId ?? null, rows, updatedAt: new Date().toISOString() };
  await write([STORE], async (tx) => {
    if (keep) await tx.objectStore(STORE).put(record);
    else await tx.objectStore(STORE).delete(check.id);
  }, { label: keep ? "Class check" : "Clear class check" });
  return keep ? record : null;
}

// Delete the checks that match (used inside another write(), so deleting a
// class or classwork deletes its checks in the same Undo step).
export async function removeChecksWhere(tx, test) {
  const store = tx.objectStore(STORE);
  for (const c of await store.getAll()) if (test(c)) await store.delete(c.id);
}

// ── Results (Data and Plans) ───────────────

// Share of a row's hands that said "got it" (0-100), or null with no hands.
export const gotPercent = (row) => (handsIn(row) ? (100 * (Number(row.got) || 0)) / handsIn(row) : null);

// The same for a whole check: all "got it" hands ÷ all hands.
export function checkGotPercent(check) {
  const hands = check.rows.reduce((sum, r) => sum + handsIn(r), 0);
  return hands ? (100 * check.rows.reduce((sum, r) => sum + (Number(r.got) || 0), 0)) / hands : null;
}

// A class's checks in a period ({ start, end }, either may be null), newest first.
export function classChecksIn(checks, classId, period) {
  return checks
    .filter((c) => c.classId === classId && (!period?.start || c.date >= period.start) && (!period?.end || c.date <= period.end))
    .sort((a, b) => b.date.localeCompare(a.date));
}

// "Not there yet": criteria where under this share of hands said "got it".
export const LOW_GOT = 50;

// Every counted row under LOW_GOT, newest check first: [{ check, row, percent }].
export function notThereYet(checks) {
  return checks.flatMap((check) =>
    check.rows
      .map((row) => ({ check, row, percent: gotPercent(row) }))
      .filter((x) => x.percent !== null && x.percent < LOW_GOT),
  );
}

// The newest check on one piece of classwork, in any class, or null.
export function latestCheckOn(checks, itemId) {
  return checks.filter((c) => c.itemId === itemId).sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))[0] ?? null;
}
