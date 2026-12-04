// Classroom jobs, like "Materials helper" or "Clay cleanup". One list,
// kept in Setup → Jobs. A job can be for every class or only some, and
// for every day or only days with certain classwork.
//
// job:     { id, name, count (students it needs), order,
//            folder: "Clay" ("" or missing = not in a folder; folders only
//              organize the list in Setup, they don't change who or when),
//            classIds: [] (empty = every class),
//            duringWork: [unitId or itemId...]
//              (empty = every day; otherwise only on days the class has
//               one of those units or classwork items, e.g. "Table wiper"
//               during the "Coil pots" lesson) }
//          (Older jobs may carry duringTypes, by classwork type. It is no
//           longer used: not every lesson needs the same jobs.)
// jobWeek: { id: "classId|monday", classId, week (Monday, YYYY-MM-DD),
//            assign: { jobId: [studentId, ...] } }
//          Who has which job in one class for one week, when set by hand.
//          Weeks without one are filled in automatically (if that's on).
//
// Automatic: every week the jobs move on to the next students on the
// roster (alphabetical), so everyone gets a turn before anyone repeats.
// It's worked out from the week, not stored, so it never needs updating.
// (Adding or removing students shifts who's next.)

import { getAll, write, newId, getSetting, setSetting } from "./db.js";
import { mondayOf, toDate } from "./dates.js";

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

export async function addJob(name = "") {
  const jobs = await listJobs();
  const job = { id: newId(), name: name || `Job ${jobs.length + 1}`, count: 1, order: jobs.length };
  await write(["jobs"], (tx) => tx.objectStore("jobs").put(job), { label: "Add job" });
  return job;
}

// Up or down among the jobs in the same folder (or among those in none).
export async function moveJob(id, by) {
  const jobs = await listJobs();
  const i = jobs.findIndex((j) => j.id === id);
  if (i < 0) return;
  let k = i + by;
  while (k >= 0 && k < jobs.length && folderOf(jobs[k]) !== folderOf(jobs[i])) k += by;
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
      if (!(id in w.assign)) continue;
      const { [id]: _gone, ...assign } = w.assign;
      await weeks.put({ ...w, assign });
    }
  }, { label: "Delete job" });
}

// ── Folders ── A folder is just a name the jobs in it share.
export const folderOf = (job) => job.folder?.trim() ?? "";

export const jobFolders = (jobs) => [...new Set(jobs.map(folderOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// Put jobs in a folder ("" takes them out of any folder).
export function setJobsFolder(ids, folder, label = "Move jobs to folder") {
  return write(["jobs"], async (tx) => {
    const store = tx.objectStore("jobs");
    for (const id of ids) {
      const job = await store.get(id);
      if (job) await store.put({ ...job, folder: folder.trim() });
    }
  }, { label });
}

// Rename a folder, or remove it (newName "": its jobs stay, out of any folder).
export async function renameJobFolder(oldName, newName) {
  const ids = (await listJobs()).filter((j) => folderOf(j) === oldName).map((j) => j.id);
  return setJobsFolder(ids, newName, newName ? "Rename folder" : "Remove folder");
}

export const jobsAuto = async () => (await getSetting("jobsAuto", true)) !== false;
export const setJobsAuto = (on) => setSetting("jobsAuto", Boolean(on));

export const listJobWeeks = () => getAll("jobWeeks");

export function saveJobWeek(classId, week, assign) {
  return write(["jobWeeks"], (tx) => tx.objectStore("jobWeeks").put({ id: `${classId}|${week}`, classId, week, assign }), { label: "Change jobs" });
}

export function clearJobWeek(classId, week) {
  return write(["jobWeeks"], (tx) => tx.objectStore("jobWeeks").delete(`${classId}|${week}`), { label: "Jobs back to automatic" });
}

// Weeks counted from a fixed Monday, so every week has its own number.
const BASE = "2024-01-01";
const weekNumber = (monday) => Math.round((toDate(monday) - toDate(BASE)) / (7 * 864e5));

// The automatic jobs for one week: { jobId: [studentId...] }.
export function autoAssign(jobs, students, week) {
  const slots = jobs.flatMap((j) => Array.from({ length: Math.max(1, j.count || 1) }, () => j.id));
  const assign = Object.fromEntries(jobs.map((j) => [j.id, []]));
  const n = students.length;
  if (!n || !slots.length) return assign;
  const start = (((weekNumber(week) * slots.length) % n) + n) % n;
  slots.slice(0, n).forEach((jobId, i) => assign[jobId].push(students[(start + i) % n].id));
  return assign;
}

// Is the job used in this class?
export const jobForClass = (job, classId) => !job.classIds?.length || job.classIds.includes(classId);

// Is the job only for days with certain classwork?
export const jobIsLimited = (job) => Boolean(job.duringWork?.length);

// Does the job happen on a class day? work: [{ item }] that day;
// unitIds: the units running that day.
export function jobOnDay(job, work, unitIds = []) {
  if (!jobIsLimited(job)) return true;
  const ids = job.duringWork ?? [];
  return (
    work.some((w) => ids.includes(w.item.id) || (w.item.unitId && ids.includes(w.item.unitId))) ||
    unitIds.some((id) => ids.includes(id))
  );
}

// Who has which job in a class on a date (any day of the week).
// Only the class's own jobs are counted, so a job for other classes never
// takes a turn here. (Jobs limited to some classwork still rotate weekly;
// the Day view shows them only on days with that work.)
//   -> { week, byHand, auto, rows: [{ job, students: [student...] }] }
export function jobsForWeek({ jobs, students, jobWeeks, auto }, classId, date) {
  const week = mondayOf(date);
  const saved = jobWeeks.find((w) => w.classId === classId && w.week === week);
  const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const mine = jobs.filter((j) => jobForClass(j, classId));
  const assign = saved?.assign ?? (auto ? autoAssign(mine, sorted, week) : {});
  const byId = new Map(students.map((s) => [s.id, s]));
  return {
    week,
    byHand: Boolean(saved),
    auto,
    rows: mine.map((job) => ({ job, students: (assign[job.id] ?? []).map((id) => byId.get(id)).filter(Boolean) })),
  };
}

export async function loadJobData() {
  const [jobs, jobWeeks, auto] = await Promise.all([listJobs(), listJobWeeks(), jobsAuto()]);
  return { jobs, jobWeeks, auto };
}
