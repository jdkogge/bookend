// Class checks: a quick show of hands for the whole class on a folder's
// learning targets / success criteria (Jesse, 2026-12-11: one check covers
// the whole folder, so a day's check shows where the class is on all of
// it). For each target the teacher counts hands for "got it", "almost"
// and "not yet". A day with no folder running has no class check.
//
// One record per class, date and folder:
//   { id, classId, date, unitId, rows: [{ targetId, text, got, almost, notYet }] }
// Each row keeps the target's text as it read that day, so results still
// make sense if the target is edited or deleted later.
// Older checks (before 2026-12-11) belong to one piece of classwork
// ({ itemId } instead of unitId) and may have rows typed on the spot
// (targetId null). They are kept and still count in the results.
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

// The saved check for this class, date and folder, or null.
export function findCheck(checks, classId, date, unitId) {
  return checks.find((c) => c.classId === classId && c.date === date && c.unitId === unitId) ?? null;
}

// A folder's targets in the order its Learning goals tree shows them:
// standard by standard, each objective's targets, then the rest.
export function folderTargetIds(unit) {
  return [...new Set([...folderObjectives(unit).flatMap((o) => o.targetIds ?? []), ...(unit.targetIds ?? [])])];
}

// A folder's objectives in tree order (standard by standard, then the rest).
export function folderObjectives(unit) {
  const objectives = unit.objectives ?? [];
  return [
    ...(unit.standardIds ?? []).flatMap((sid) => objectives.filter((o) => o.standardIds?.[0] === sid)),
    ...objectives.filter((o) => !(unit.standardIds ?? []).includes(o.standardIds?.[0])),
  ];
}

// Hands counted in one row.
export const handsIn = (row) => COUNTS.reduce((sum, { key }) => sum + (Number(row[key]) || 0), 0);

// Anything worth keeping? (A row with a count, or a typed criterion.)
const hasCounts = (row) => handsIn(row) > 0;

// Save several class checks (one per folder) as one Undo step. A check
// with every count empty isn't kept (a saved one is deleted). Returns the
// checks kept.
export async function saveClassChecks(checks) {
  const now = new Date().toISOString();
  const plan = checks.map((check) => {
    const rows = check.rows.map((r) => ({
      targetId: r.targetId ?? null,
      text: (r.text ?? "").trim(),
      got: Number(r.got) || 0,
      almost: Number(r.almost) || 0,
      notYet: Number(r.notYet) || 0,
    })).filter((r) => r.text || hasCounts(r));
    const keep = rows.some(hasCounts);
    return { keep, saved: !!check.id, record: { ...check, id: check.id ?? newId(), rows, updatedAt: now } };
  }).filter((x) => x.keep || x.saved); // an empty one never saved: nothing to do
  if (!plan.length) return [];
  const kept = plan.filter((x) => x.keep).map((x) => x.record);
  await write([STORE], async (tx) => {
    for (const { keep, record } of plan) {
      if (keep) await tx.objectStore(STORE).put(record);
      else await tx.objectStore(STORE).delete(record.id);
    }
  }, { label: kept.length ? "Class check" : "Clear class check" });
  return kept;
}
export const saveClassCheck = async (check) => (await saveClassChecks([check]))[0] ?? null;

// Delete some checks (Data → Progress), as one Undo step.
export function deleteClassChecks(ids) {
  return write([STORE], async (tx) => {
    for (const id of ids) await tx.objectStore(STORE).delete(id);
  }, { label: ids.length === 1 ? "Delete class check" : `Delete ${ids.length} class checks` });
}

// What tells one line of hand counts from another: the target's id, or
// the text of a row typed on the spot.
export const rowKey = (row) => row.targetId ?? `text:${row.text}`;

// Take one learning target (its rowKey) out of these checks, as one Undo
// step. A check with no counts left is deleted.
export function deleteTargetCounts(ids, key) {
  return write([STORE], async (tx) => {
    const store = tx.objectStore(STORE);
    for (const id of ids) {
      const check = await store.get(id);
      if (!check?.rows.some((r) => rowKey(r) === key)) continue;
      const rows = check.rows.filter((r) => rowKey(r) !== key);
      if (rows.some(hasCounts)) await store.put({ ...check, rows, updatedAt: new Date().toISOString() });
      else await store.delete(id);
    }
  }, { label: "Delete hand counts" });
}

// Delete the checks that match (used inside another write(), so deleting a
// class or classwork deletes its checks in the same Undo step).
export async function removeChecksWhere(tx, test) {
  const store = tx.objectStore(STORE);
  for (const c of await store.getAll()) if (test(c)) await store.delete(c.id);
}

// ── Results (Data and the folder's cover in Plans) ───────────────

// Share of a row's hands that said "got it" (0-100), or null with no hands.
export const gotPercent = (row) => (handsIn(row) ? (100 * (Number(row.got) || 0)) / handsIn(row) : null);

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

// A folder's checks: its own, plus older checks on its classwork (before
// 2026-12-11 a check went with one piece of classwork). items: every
// piece of classwork (to find which are in the folder).
export function checksForFolder(checks, unit, items) {
  const inFolder = new Set(items.filter((i) => i.unitId === unit.id).map((i) => i.id));
  return checks.filter((c) => c.unitId === unit.id || (!c.unitId && inFolder.has(c.itemId)));
}

// ── Planned checks (the folder's timeline, 2026-12-27) ───────────
// unit.checkDays: the class days (1 = the folder's first) a class check is
// planned on. Days, not dates, so a plan moves with the folder's schedule,
// and each class gets it on its own date. Checks can be taken unplanned too.

export const checkDaysOf = (unit) => unit.checkDays ?? [];

// The Class checks row, a mark per day: [{ day, planned, taken, waiting }],
// earliest first. taken / waiting: the classes (ids) whose hands were / weren't
// counted that day. runs: [{ classId, days: [date per class day] }], one per
// time the folder is scheduled (see unitDates). checks: the folder's.
export function timelineChecks(unit, checks, runs) {
  const classIds = [...new Set(runs.map((r) => r.classId))];
  const takenOn = new Map(); // day → Set(classId)
  for (const c of checks) {
    for (const run of runs) {
      const at = run.classId === c.classId ? run.days.indexOf(c.date) : -1;
      if (at >= 0) takenOn.set(at + 1, (takenOn.get(at + 1) ?? new Set()).add(c.classId));
    }
  }
  return [...new Set([...checkDaysOf(unit), ...takenOn.keys()])]
    .sort((a, b) => a - b)
    .map((day) => {
      const taken = classIds.filter((id) => takenOn.get(day)?.has(id));
      return { day, planned: checkDaysOf(unit).includes(day), taken, waiting: classIds.filter((id) => !taken.includes(id)) };
    });
}

// Empty, half or full: see ui/check-mark.js.
export const checkState = (mark) => (!mark.taken.length ? "none" : mark.waiting.length ? "some" : "all");

// The most hands counted for any one target.
export const mostHands = (check) => Math.max(0, ...check.rows.map(handsIn));

// A folder's hand counts, one column per check date (oldest first):
//   { dates: ["2026-12-01", …], hands: [27, …],
//     rows: [{ key, targetId, text, counts: [{ got, almost, notYet } or null, …] }] }
// Checks on the same date are added together. Rows: the folder's targets
// in tree order, then any other rows the checks have (targets taken off
// the folder since, rows typed on older checks), by their saved text.
// key: the target's id, or "text:…" for a typed row. targets: the
// library (for current wording).
export function folderCheckCounts(checks, unit, targets) {
  const dates = [...new Set(checks.map((c) => c.date))].sort();
  const byId = new Map(targets.map((t) => [t.id, t]));
  const rows = new Map(); // key → { targetId, text, counts: Map(date → { got, almost, notYet }) }
  for (const id of folderTargetIds(unit)) if (byId.get(id)?.text?.trim()) rows.set(id, { targetId: id, text: byId.get(id).text.trim(), counts: new Map() });
  for (const check of checks) {
    for (const r of check.rows) {
      if (!handsIn(r)) continue;
      const key = rowKey(r);
      if (!rows.has(key)) rows.set(key, { targetId: r.targetId ?? null, text: r.text || "Untitled", counts: new Map() });
      const sum = rows.get(key).counts.get(check.date) ?? { got: 0, almost: 0, notYet: 0 };
      for (const { key: k } of COUNTS) sum[k] += Number(r[k]) || 0;
      rows.get(key).counts.set(check.date, sum);
    }
  }
  return {
    dates,
    hands: dates.map((d) => Math.max(0, ...checks.filter((c) => c.date === d).flatMap((c) => c.rows.map(handsIn)))),
    rows: [...rows.entries()].map(([key, row]) => ({ key, targetId: row.targetId, text: row.text, counts: dates.map((d) => row.counts.get(d) ?? null) })),
  };
}

// The same as a table of Got it %: { dates, hands, rows: [{ text, cells: [percent or null, …] }] }.
export function folderCheckTable(checks, unit, targets) {
  const t = folderCheckCounts(checks, unit, targets);
  return { dates: t.dates, hands: t.hands, rows: t.rows.map((row) => ({ text: row.text, cells: row.counts.map((c) => (c ? gotPercent(c) : null)) })) };
}

// The newest count on one target among these checks (any class):
// { percent, check } or null.
export function latestOnTarget(checks, targetId) {
  const newest = [...checks].sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  for (const check of newest) {
    const row = check.rows.find((r) => r.targetId === targetId && handsIn(r));
    if (row) return { percent: gotPercent(row), check };
  }
  return null;
}
