// Progress (Data → Progress view): a folder's class checks over time, so
// the class can watch its learning targets climb. Class-wide only: class
// checks are hand counts, never names.
//
// Two graph modes (PLANS-REWORK step 7):
//   "criterion": tick objectives; each of their targets gets a line of
//                Got it % (the share of hands that said Got it).
//   "level":     tick targets; three lines (Got it / Almost / Not yet),
//                each level's share of the hands, the ticked targets'
//                hands added together.
// Graded work can be added (mode "criterion" only): the class average on
// each graded piece that counts toward a target (as in "By learning
// target" on the Data tab), on its due date.

import { COUNTS, checksForFolder, folderCheckCounts, folderObjectives, gotPercent, handsIn, LOW_GOT } from "./class-checks.js";
import { standardScores } from "./insights.js";

// "What we did well": this share of hands or more said Got it on the
// newest check. "Where we're growing": under LOW_GOT (50%).
export const DID_WELL = 75;
export { LOW_GOT };

export const LEVELS = COUNTS; // [{ key: "got", label: "Got it" }, …]

// Folders this class was checked on (checks: the class's, in the period),
// newest check first: [{ unit, checks }].
export function progressFolders(checks, units, items) {
  return units
    .map((unit) => ({ unit, checks: checksForFolder(checks, unit, items) }))
    .filter((f) => f.checks.length)
    .sort((a, b) => maxDate(b.checks).localeCompare(maxDate(a.checks)));
}
const maxDate = (checks) => checks.reduce((m, c) => (c.date > m ? c.date : m), "");

// A short name for each row, in order: A, B, … Z, A2, B2…
export const letterFor = (i) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26) + 1) : "");

// Everything the view draws for one folder:
//   { dates, hands,
//     rows: [{ key, targetId, text, letter, counts, percents, checked }],
//     groups: [{ id, text, keys }] }   objectives in tree order, then "other"
// groups: the left panel's tree. A row under no objective (or no longer
// on the folder) goes in the "other" group.
export function folderProgress(checks, unit, targets) {
  const t = folderCheckCounts(checks, unit, targets);
  const rows = t.rows.map((row, i) => ({
    ...row,
    letter: letterFor(i),
    percents: row.counts.map((c) => (c ? gotPercent(c) : null)),
    checked: row.counts.some(Boolean),
  }));
  const keys = new Set(rows.map((r) => r.key));
  const groups = folderObjectives(unit)
    .map((o) => ({ id: o.id, text: o.text?.trim() || "Untitled objective", keys: (o.targetIds ?? []).filter((id) => keys.has(id)) }))
    .filter((g) => g.keys.length);
  const grouped = new Set(groups.flatMap((g) => g.keys));
  const other = rows.filter((r) => !grouped.has(r.key)).map((r) => r.key);
  if (other.length) groups.push({ id: "other", text: null, keys: other });
  return { dates: t.dates, hands: t.hands, rows, groups };
}

// Mode "level": each level's share of the hands on these rows, per date
// (null where none of them was checked): { got: [..], almost: [..], notYet: [..] }.
export function levelLines(rows, dateCount) {
  const out = Object.fromEntries(LEVELS.map(({ key }) => [key, []]));
  for (let i = 0; i < dateCount; i++) {
    const sum = { got: 0, almost: 0, notYet: 0 };
    for (const row of rows) if (row.counts[i]) for (const { key } of LEVELS) sum[key] += row.counts[i][key];
    const hands = handsIn(sum);
    for (const { key } of LEVELS) out[key].push(hands ? (100 * sum[key]) / hands : null);
  }
  return out;
}

// The class average on each target from graded work, per piece of work
// with a due date: Map(targetId → [{ date, percent, name }]), oldest first.
// tasks: the class's graded work in the period; resultsOf(task): every
// student's result on it. name(task): what to call it.
export function gradedByTarget(data, tasks, resultsOf, name) {
  const out = new Map();
  for (const task of tasks) {
    if (!task.date) continue;
    for (const { target, percent } of standardScores(data, resultsOf(task)).targets) {
      if (!out.has(target.id)) out.set(target.id, []);
      out.get(target.id).push({ date: task.date, percent, name: name(task) });
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

// "What we did well" and "Where we're growing", from the newest check on
// each of these rows: { well: [..], growing: [..] }, each
// [{ row, now, first, checks }] (now and first are Got it %).
export function wellAndGrowing(rows) {
  const scored = rows
    .map((row) => {
      const ps = row.percents.filter((p) => p !== null);
      return ps.length ? { row, now: ps[ps.length - 1], first: ps[0], checks: ps.length } : null;
    })
    .filter(Boolean);
  return {
    well: scored.filter((x) => x.now >= DID_WELL).sort((a, b) => b.now - a.now),
    growing: scored.filter((x) => x.now < LOW_GOT).sort((a, b) => a.now - b.now),
  };
}
