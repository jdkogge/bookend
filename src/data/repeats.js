// Repeats: the same classwork on several days of a folder (a movement
// break on six days). Each day is its own record, with its own place on the
// timeline, grades and scans, but identical days are one page in Plans:
// editing it changes every day.
//
// Identical means the same type, title and everything else on the page
// (samePage), except what belongs to one day (OWN). Classwork with only the
// type and title in common (repeatKey in classwork.js) stays separate pages,
// under one sheet that unfolds.
//
// item.separate: set by "Make this day separate", so a day stays its own
// page even while it still matches the others.

import { getAll, getAllByIndex, write, newId, SETTINGS_STORE } from "./db.js";
import { oneDay } from "./classwork.js";

// What each day keeps for itself.
const OWN = ["id", "unitId", "startDay", "days", "row", "createdAt", "updatedAt", "basedOn", "curves", "printLayout"];

// Empty values left out and keys in order, so records made in different
// ways still compare as the same.
function tidy(value) {
  if (Array.isArray(value)) return value.length ? value.map((v) => tidy(v) ?? null) : undefined;
  if (value instanceof ArrayBuffer) return value.byteLength; // a picture: its id says which one
  if (value && typeof value === "object") {
    const entries = Object.keys(value).sort().map((k) => [k, tidy(value[k])]).filter(([, v]) => v !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value === null || value === "" || value === false ? undefined : value;
}

// The same for identical days of one folder. Untitled classwork is always
// its own page.
export function samePage(item) {
  const title = item.title?.trim();
  if (!title || !item.unitId) return `id|${item.id}`;
  const content = Object.fromEntries(Object.entries(item).filter(([k]) => !OWN.includes(k)));
  return JSON.stringify([item.unitId, tidy({ ...content, title: title.toLowerCase() })]);
}

// A day with another day's content, keeping what's its own.
export function withContent(day, source) {
  const next = { ...source };
  for (const k of OWN) {
    if (k in day) next[k] = day[k];
    else delete next[k];
  }
  return oneDay(next);
}

// Inside a write(): save classwork, and give the days identical to it the
// same content. repeats: their ids, when the page being edited already
// knows them (otherwise, the ones identical to what was saved before).
export async function putWithRepeats(tx, record, repeats = null) {
  const store = tx.objectStore("assignments");
  let days = [];
  if (repeats) days = await Promise.all(repeats.map((id) => store.get(id)));
  else if (record.unitId) {
    const before = await store.get(record.id);
    if (before?.title?.trim() && samePage(before) !== samePage(record)) {
      const key = samePage(before);
      days = (await store.index("unitId").getAll(record.unitId)).filter((i) => i.id !== record.id && samePage(i) === key);
    }
  }
  await store.put(record);
  for (const day of days) if (day) await store.put({ ...withContent(day, record), updatedAt: record.updatedAt });
}

// The same classwork on one more day, with the same jobs. One Undo step.
export async function addRepeat(itemId, startDay) {
  const now = new Date().toISOString();
  const copy = await write(["assignments", "jobs"], async (tx) => {
    const { row, curves, ...source } = await tx.objectStore("assignments").get(itemId);
    const day = oneDay({ ...source, id: newId(), startDay, createdAt: now, updatedAt: now });
    await tx.objectStore("assignments").put(day);
    const jobs = tx.objectStore("jobs");
    for (const job of await jobs.getAll()) {
      if (job.duringWork?.includes(itemId)) await jobs.put({ ...job, duringWork: [...job.duringWork, day.id] });
    }
    const settings = tx.objectStore(SETTINGS_STORE);
    const scopes = (await settings.get("jobFolders")) ?? {};
    if (Object.values(scopes).some((s) => s.duringWork?.includes(itemId))) {
      await settings.put(Object.fromEntries(Object.entries(scopes).map(([name, s]) => [name, s.duringWork?.includes(itemId) ? { ...s, duringWork: [...s.duringWork, day.id] } : s])), "jobFolders");
    }
    return day;
  }, { label: "Add a day" });
  return copy;
}

// Which of these classwork have grades or scans.
export async function withStudentWork(ids) {
  const scans = await getAll("scans");
  const found = [];
  for (const id of ids) {
    if (scans.some((s) => s.itemId === id) || (await getAllByIndex("submissions", "itemId", id)).length) found.push(id);
  }
  return found;
}
