// Classroom jobs, like "Materials helper" or "Clay cleanup". One list,
// kept in Setup → Jobs. Where a job is used is set on the job itself, on
// its folder, or both ("Where used"):
//
// scope:   { everyClass: true/false,
//            classIds: [classId...],
//            bandIds: [grade band id...]  (follows Setup → Grade bands, so
//              a new 1st-grade class joins a "Primary" band's jobs),
//            duringWork: [unitId or itemId...]  (only on days a class has
//              one of these units or classwork items, e.g. "Clay days") }
//   Classes or bands alone: those classes, every day. Work alone: any
//   class, on days with that work. Both: those classes, on those days.
//   Nothing set: the job sleeps. It stays in Setup but shows nowhere and
//   takes no turns. (Before 2026-12-06 an unset job meant every class.)
//
// job:     { id, name, count (students it needs), order, folder: "Clay"
//            ("" or missing = no folder), perTable: true (a table job:
//            one student at each table does it, picked by seat, like
//            "Reds get clay"; count is then ignored), ...scope }
//          (Older jobs may carry duringTypes, by classwork type. No longer
//           used: not every lesson needs the same jobs.)
// folders: the data setting "jobFolders" = { folderName: scope }. Every job
//          in the folder is used wherever the folder is, and also wherever
//          its own scope says.
// jobWeek: { id: "classId|start", classId, week (start: the Monday when
//            jobs rotate weekly, the day itself when they rotate daily),
//            assign: { jobId: [studentId, ...] },
//            seats: { jobId: seat index } (table jobs) }
//          Who has which job in one class for one week (or day), when set
//          by hand. The rest is filled in automatically (if that's on).
//
// Automatic: every week (or school day) the class meets, jobs go to the
// students who have had the fewest turns, so everyone has a job before
// anyone has one again; a student's next job is one they've done least.
// It's worked out by going through the school year so far (periods, from
// jobPeriods in calendar.js), not stored, so changing the roster, jobs or
// schedule can shift who's next. Weeks the class doesn't meet use no
// turns, weeks set by hand count as they were set, and a class only
// rotates the jobs it needs that week or day: clay jobs take no turns in a
// week with no clay. Table jobs rotate through the seats instead (Reds
// this week, Blues next), each on a different seat when there are enough.
//
// Seats: the data setting "tableSeats" = { kind: "colors" | "numbers",
// count: seats at a table }. Students know which seat is theirs, so no
// seating chart is needed.

import { getAll, write, newId, getSetting, setSetting, setDataSetting, SETTINGS_STORE } from "./db.js";
import { addDays, mondayOf } from "./dates.js";
import { listBands, bandGrades } from "./grade-bands.js";
import { listClasses } from "./classes.js";
import { FLAG_COLORS } from "./flags.js";

export const MAX_JOB_COUNT = 6;

export async function listJobs() {
  return (await getAll("jobs")).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function updateJob(id, changes, label = "Edit job") {
  return write(["jobs"], async (tx) => {
    const store = tx.objectStore("jobs");
    const job = await store.get(id);
    if (job) await store.put({ ...job, ...changes });
  }, { label });
}

// perTable: a table job (listed in Setup → Table jobs).
export async function addJob(name = "", { perTable = false } = {}) {
  const jobs = await listJobs();
  const n = jobs.filter((j) => Boolean(j.perTable) === perTable).length + 1;
  const job = { id: newId(), name: name || (perTable ? `Table job ${n}` : `Job ${n}`), count: 1, order: jobs.length, ...(perTable ? { perTable: true } : {}) };
  await write(["jobs"], (tx) => tx.objectStore("jobs").put(job), { label: perTable ? "Add table job" : "Add job" });
  return job;
}

// Up or down among the jobs of the same kind (table jobs or not) in the
// same folder (or among those in none).
export async function moveJob(id, by) {
  const jobs = await listJobs();
  const i = jobs.findIndex((j) => j.id === id);
  if (i < 0) return;
  let k = i + by;
  const sameList = (j) => folderOf(j) === folderOf(jobs[i]) && Boolean(j.perTable) === Boolean(jobs[i].perTable);
  while (k >= 0 && k < jobs.length && !sameList(jobs[k])) k += by;
  if (k < 0 || k >= jobs.length) return;
  [jobs[i], jobs[k]] = [jobs[k], jobs[i]];
  await write(["jobs"], async (tx) => {
    for (const [order, j] of jobs.entries()) await tx.objectStore("jobs").put({ ...j, order });
  }, { label: "Reorder jobs" });
}

// Deleting a job also takes it out of the weeks set by hand.
export function deleteJob(id) {
  return write(["jobs", "jobWeeks"], async (tx) => {
    await tx.objectStore("jobs").delete(id);
    const weeks = tx.objectStore("jobWeeks");
    for (const w of await weeks.getAll()) {
      if (!(id in w.assign) && !(id in (w.seats ?? {}))) continue;
      const { [id]: _gone, ...assign } = w.assign;
      const { [id]: _seat, ...seats } = w.seats ?? {};
      await weeks.put({ ...w, assign, seats });
    }
  }, { label: "Delete job" });
}

// ── Folders ── A folder is just a name the jobs in it share.
export const folderOf = (job) => job.folder?.trim() ?? "";

export const jobFolders = (jobs) => [...new Set(jobs.map(folderOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// Put jobs in a folder ("" takes them out of any folder).
export function setJobsFolder(ids, folder, label = "Move jobs to group") {
  return write(["jobs"], async (tx) => {
    const store = tx.objectStore("jobs");
    for (const id of ids) {
      const job = await store.get(id);
      if (job) await store.put({ ...job, folder: folder.trim() });
    }
  }, { label });
}

// Rename a folder, or remove it (newName "": its jobs stay, out of any
// folder, and where the folder was used no longer counts for them).
// Its "Where used" moves with it, in the same Undo step.
export async function renameJobFolder(oldName, newName) {
  const name = newName.trim();
  const ids = (await listJobs()).filter((j) => folderOf(j) === oldName).map((j) => j.id);
  const folders = await listFolderScopes();
  const { [oldName]: scope, ...rest } = folders;
  const next = scope && name ? { ...rest, [name]: scope } : rest;
  await write(["jobs"], async (tx) => {
    const store = tx.objectStore("jobs");
    for (const id of ids) {
      const job = await store.get(id);
      if (job) await store.put({ ...job, folder: name });
    }
    if (scope) await tx.objectStore(SETTINGS_STORE).put(next, "jobFolders");
  }, { label: name ? "Rename job group" : "Remove job group" });
  if (scope) document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "jobFolders" } }));
}

// ── Where used ──
export const listFolderScopes = async () => (await getSetting("jobFolders", {})) ?? {};

export async function setFolderScope(folder, scope) {
  const folders = await listFolderScopes();
  const value = { ...folders, [folder]: cleanScope(scope) };
  await write([], (tx) => tx.objectStore(SETTINGS_STORE).put(value, "jobFolders"), { label: "Change job group" });
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "jobFolders" } }));
}

export const cleanScope = (s = {}) => ({
  everyClass: Boolean(s.everyClass),
  classIds: s.classIds ?? [],
  bandIds: s.bandIds ?? [],
  duringWork: s.duringWork ?? [],
});

// Ids of deleted classes, bands or classwork don't count.
// known: { classes, bands, workIds (Set, or null to keep every work id) }
export function liveScope(scope, { classes, bands, workIds = null }) {
  const s = cleanScope(scope);
  return {
    everyClass: s.everyClass,
    classIds: s.classIds.filter((id) => classes.some((c) => c.id === id)),
    bandIds: s.bandIds.filter((id) => bands.some((b) => b.id === id)),
    duringWork: workIds ? s.duringWork.filter((id) => workIds.has(id)) : s.duringWork,
  };
}

const hasWho = (s) => s.everyClass || s.classIds.length > 0 || s.bandIds.length > 0;
export const scopeInUse = (s) => hasWho(s) || s.duringWork.length > 0;

// Is the class one of the scope's classes (or in one of its bands)?
// A scope with only work fits any class.
function fitsClass(s, klass, bands) {
  if (!hasWho(s)) return true;
  if (s.everyClass || s.classIds.includes(klass.id)) return true;
  return s.bandIds.some((id) => {
    const band = bands.find((b) => b.id === id);
    return band ? bandGrades(band).includes(klass.grade) : false;
  });
}

// The job's own scope and its folder's, each tidied up.
export function scopesOf(job, data) {
  const own = liveScope(job, data);
  const folder = folderOf(job) && data.folders?.[folderOf(job)];
  return folder ? [own, liveScope(folder, data)] : [own];
}

// Is the job used anywhere (not sleeping)?
export const jobInUse = (job, data) => scopesOf(job, data).some(scopeInUse);

// Is the job used in this class, with this work? workIds: the units and
// classwork ids the class has in the time asked about (a Set), or null
// to ignore the work and ask only about the class.
export function jobApplies(job, data, klass, workIds) {
  return scopesOf(job, data).some(
    (s) => scopeInUse(s) && fitsClass(s, klass, data.bands) && (!s.duringWork.length || !workIds || s.duringWork.some((id) => workIds.has(id))),
  );
}

// Is the job in this class only on days with certain work?
export const jobOnlySomeDays = (job, data, klass) =>
  !scopesOf(job, data).some((s) => scopeInUse(s) && fitsClass(s, klass, data.bands) && !s.duringWork.length);

export const jobsAuto = async () => (await getSetting("jobsAuto", true)) !== false;
export const setJobsAuto = (on) => setSetting("jobsAuto", Boolean(on));

// Rotate every week ("week", the usual) or every school day ("day").
export const jobsRotation = async () => ((await getSetting("jobsRotate", "week")) === "day" ? "day" : "week");
export const setJobsRotation = (how) => setSetting("jobsRotate", how === "day" ? "day" : "week");

// The week (its Monday) or day a date's jobs belong to.
export const periodStart = (date, rotate) => (rotate === "day" ? date : mondayOf(date));

// The dates whose classwork counts for a week (Monday to Friday) or a day.
export const periodDates = (date, rotate) =>
  rotate === "day" ? [date] : Array.from({ length: 5 }, (_, i) => addDays(mondayOf(date), i));

// ── Table seats ──
export const MIN_SEATS = 2;
export const MAX_SEATS = 8;
// Seat colors, in the order seats get them (the flag colors, so both
// themes stay readable). Each shows with its name, never color alone.
const SEAT_ORDER = ["red", "blue", "green", "yellow", "orange", "purple", "teal", "pink"];
export const SEAT_COLORS = SEAT_ORDER.map((id) => FLAG_COLORS.find((c) => c.id === id));

export async function tableSeats() {
  const v = (await getSetting("tableSeats", null)) ?? {};
  const count = Math.min(MAX_SEATS, Math.max(MIN_SEATS, Number(v.count) || 4));
  return { kind: v.kind === "numbers" ? "numbers" : "colors", count };
}
export const setTableSeats = (seats) => setDataSetting("tableSeats", { kind: seats.kind === "numbers" ? "numbers" : "colors", count: Number(seats.count) });

// A seat's name and color: { name: "Red" | "Seat 1", group: "Reds" |
// "Seat 1s", color: "red" | null }.
export function seatInfo(index, seats) {
  const i = ((index % seats.count) + seats.count) % seats.count;
  if (seats.kind === "numbers") return { name: `Seat ${i + 1}`, group: `Seat ${i + 1}`, color: null };
  const c = SEAT_COLORS[i];
  return { name: c.label, group: `${c.label}s`, color: c.id };
}

// Which seat does each table job this week or day? n: how many weeks or
// days the class has met, counting this one. Seats move on one each time, and table jobs on the same day start on different seats.
export function autoSeats(tableJobs, seats, n) {
  return Object.fromEntries(tableJobs.map((j, k) => [j.id, (((n + k) % seats.count) + seats.count) % seats.count]));
}

export const listJobWeeks = () => getAll("jobWeeks");

export function saveJobWeek(classId, week, assign, seats = {}) {
  return write(["jobWeeks"], (tx) => tx.objectStore("jobWeeks").put({ id: `${classId}|${week}`, classId, week, assign, seats }), { label: "Change jobs" });
}

export function clearJobWeek(classId, week) {
  return write(["jobWeeks"], (tx) => tx.objectStore("jobWeeks").delete(`${classId}|${week}`), { label: "Jobs back to automatic" });
}

// Picks who does which job, remembering every turn so far.
// students: in roster order, which settles ties.
function turnTaker(students) {
  const turns = new Map(students.map((s) => [s.id, { total: 0, last: -1, jobs: new Map() }]));
  let round = 0;
  const timesAt = (id, jobId) => turns.get(id).jobs.get(jobId) ?? 0;
  return {
    // Count a week or day as done: { jobId: [studentId...] }.
    record(assign) {
      for (const [jobId, ids] of Object.entries(assign)) {
        for (const id of ids) {
          const t = turns.get(id);
          if (!t) continue; // no longer in the class
          t.total++;
          t.last = round;
          t.jobs.set(jobId, (t.jobs.get(jobId) ?? 0) + 1);
        }
      }
      round++;
    },
    // Who's next for these jobs. Table jobs take no students.
    pick(jobs) {
      const slots = jobs.filter((j) => !j.perTable).flatMap((j) => Array.from({ length: Math.max(1, j.count || 1) }, () => j.id));
      // Fewest turns first, then longest since the last one (the sort keeps
      // roster order for ties).
      const next = students
        .map((s) => s.id)
        .sort((a, b) => turns.get(a).total - turns.get(b).total || turns.get(a).last - turns.get(b).last)
        .slice(0, slots.length);
      // Swap jobs between them while that means fewer repeats of a job.
      for (let swapped = true; swapped; ) {
        swapped = false;
        for (let i = 0; i < next.length; i++) {
          for (let k = i + 1; k < next.length; k++) {
            const now = timesAt(next[i], slots[i]) + timesAt(next[k], slots[k]);
            if (timesAt(next[k], slots[i]) + timesAt(next[i], slots[k]) >= now) continue;
            [next[i], next[k]] = [next[k], next[i]];
            swapped = true;
          }
        }
      }
      const assign = Object.fromEntries(jobs.map((j) => [j.id, []]));
      next.forEach((id, i) => assign[slots[i]].push(id));
      return assign;
    },
  };
}

// Who has which job in a class on a date.
// data: loadJobData() plus the class's students.
// periods: jobPeriods() in calendar.js: the weeks (or days) the class has
// met this school year, then the one asked about, each with the units and
// classwork it had ({ start, workIds }), so jobs for other work take no turn.
//   -> { week (start), rotate, byHand, auto,
//        rows: [{ job, students: [student...], seat (table jobs: index or null) }] }
export function jobsFor(data, classId, date, periods) {
  const { jobs, students, jobWeeks, auto, rotate, classes, seats } = data;
  const week = periodStart(date, rotate);
  const klass = classes.find((c) => c.id === classId) ?? { id: classId, grade: "" };
  const byHand = new Map(jobWeeks.filter((w) => w.classId === classId).map((w) => [w.week, w]));
  const saved = byHand.get(week);
  const jobsIn = (period) => jobs.filter((j) => jobApplies(j, data, klass, period.workIds));
  const mine = jobsIn(periods[periods.length - 1]);
  let assign = saved?.assign ?? {};
  if (auto && !saved) {
    const taker = turnTaker([...students].sort((a, b) => a.name.localeCompare(b.name)));
    for (const p of periods.slice(0, -1)) taker.record(byHand.get(p.start)?.assign ?? taker.pick(jobsIn(p)));
    assign = taker.pick(mine);
  }
  // A table job not in a week set by hand (added since) keeps rotating.
  const seatOf = { ...(auto ? autoSeats(mine.filter((j) => j.perTable), seats, periods.length) : {}), ...(saved ? saved.seats ?? {} : {}) };
  const byId = new Map(students.map((s) => [s.id, s]));
  return {
    week,
    rotate,
    byHand: Boolean(saved),
    auto,
    rows: inShowOrder(
      mine.map((job) => ({
        job,
        students: job.perTable ? [] : (assign[job.id] ?? []).map((id) => byId.get(id)).filter(Boolean),
        seat: job.perTable && Number.isInteger(seatOf[job.id]) ? seatOf[job.id] % seats.count : null,
      })),
    ),
  };
}

// The order jobs are shown in everywhere: student jobs together, in their
// usual order, then table jobs together, in seat order (Reds, Blues,
// Greens… or Seat 1, Seat 2…), so the colors always read the same way.
// A table job with no seat goes last.
export function inShowOrder(rows) {
  const seatKey = (r) => (r.seat === null ? Infinity : r.seat);
  return [...rows.filter((r) => !r.job.perTable), ...rows.filter((r) => r.job.perTable).sort((a, b) => seatKey(a) - seatKey(b))];
}

export async function loadJobData() {
  const [jobs, jobWeeks, auto, rotate, folders, bands, classes, seats] = await Promise.all([
    listJobs(),
    listJobWeeks(),
    jobsAuto(),
    jobsRotation(),
    listFolderScopes(),
    listBands(),
    listClasses(),
    tableSeats(),
  ]);
  return { jobs, jobWeeks, auto, rotate, folders, bands, classes, seats };
}

// ── Jobs for a unit or classwork (picked in Plans) ──
// Which folders and jobs list this unit or classwork under Where used → Days.
export function jobsForWork(workId, data) {
  return {
    folders: Object.entries(data.folders ?? {}).filter(([, s]) => s.duringWork?.includes(workId)).map(([name]) => name),
    jobIds: data.jobs.filter((j) => j.duringWork?.includes(workId)).map((j) => j.id),
  };
}

// Make exactly these folders and jobs used on days with this unit or
// classwork (adding or taking it out of each one's Days), in one Undo step.
// workIds: more than one for classwork repeated on several days.
export async function setJobsForWork(workIds, { folders, jobIds }) {
  const toggle = (list = [], on) => (on ? [...new Set([...list, ...workIds])] : list.filter((id) => !workIds.includes(id)));
  const scopes = await listFolderScopes();
  const names = new Set([...Object.keys(scopes), ...folders]);
  const nextScopes = Object.fromEntries(
    [...names].map((name) => {
      const s = cleanScope(scopes[name]);
      return [name, { ...s, duringWork: toggle(s.duringWork, folders.includes(name)) }];
    }),
  );
  await write(["jobs"], async (tx) => {
    const store = tx.objectStore("jobs");
    for (const job of await store.getAll()) {
      const on = jobIds.includes(job.id);
      if (workIds.some((id) => (job.duringWork?.includes(id) ?? false) !== on)) await store.put({ ...job, duringWork: toggle(job.duringWork, on) });
    }
    await tx.objectStore(SETTINGS_STORE).put(nextScopes, "jobFolders");
  }, { label: "Change jobs" });
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "jobFolders" } }));
}
