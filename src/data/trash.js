// Recently deleted: folders and classwork deleted in Plans, kept 30 days
// so they can be restored (Plans → Shelves → Recently deleted).
//
// One record per deleted folder or piece of classwork:
//   { id, kind: "unit" | "item", title, deletedAt,
//     records: [{ store, record }]  everything deleted with it: classwork,
//                                   schedule, grades, scans, class checks,
//                                   scripts,
//     fileIds: [id] }               scans' files, left in the scanFiles store
//                                   (they're big) until it's deleted for good

import { getAll, newId, write } from "./db.js";

export const TRASH_STORE = "trash";
export const TRASH_DAYS = 30;

// The stores a deletion needs, besides its own (for write()).
const RESTORE_STORES = ["units", "assignments", "scheduled", "submissions", "scans", "classChecks", "scripts"];

export async function listTrash() {
  return (await getAll(TRASH_STORE)).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

// Days left before it's deleted for good (at least 1 until then).
export const daysLeft = (entry, now = Date.now()) => Math.max(1, Math.ceil(TRASH_DAYS - (now - Date.parse(entry.deletedAt)) / 864e5));

// Delete inside a write(), keeping what's deleted: work(tx) deletes as
// usual through the tx it's given, and all of it goes into one record.
export async function deleteToTrash(tx, { kind, title }, work) {
  const records = [];
  const fileIds = [];
  const keeping = {
    objectStore(name) {
      const store = tx.objectStore(name);
      return new Proxy(store, {
        get(target, prop) {
          if (prop !== "delete") return Reflect.get(target, prop, target);
          return async (key) => {
            if (name === "scanFiles") return void fileIds.push(key);
            const record = await target.get(key);
            if (record === undefined) return;
            records.push({ store: name, record });
            await target.delete(key);
          };
        },
      });
    },
  };
  await work(keeping);
  if (records.length) await tx.objectStore(TRASH_STORE).put({ id: newId(), kind, title, deletedAt: new Date().toISOString(), records, fileIds });
}

// Put a deleted folder or classwork back. Anything whose class or student
// has been deleted since is left out, and classwork whose folder is gone
// comes back outside any folder. Returns { folderGone } (or null if it
// isn't there any more).
export function restoreFromTrash(id) {
  return write([TRASH_STORE, "classes", "students", "scanFiles", ...RESTORE_STORES], async (tx) => {
    const entry = await tx.objectStore(TRASH_STORE).get(id);
    if (!entry) return null;
    const ids = async (store) => new Set(await tx.objectStore(store).getAllKeys());
    const [classes, students, units] = [await ids("classes"), await ids("students"), await ids("units")];
    for (const { store, record } of entry.records) if (store === "units") units.add(record.id);
    const now = new Date().toISOString();
    let folderGone = false;
    for (const { store, record } of entry.records) {
      if (record.classId && !classes.has(record.classId)) continue;
      if (record.studentId && !students.has(record.studentId)) continue;
      const back = { ...record, updatedAt: now }; // newer than its deletion, so merging backups keeps it
      if (store === "assignments" && back.unitId && !units.has(back.unitId)) {
        Object.assign(back, { unitId: null, startDay: 1 });
        folderGone = true;
      }
      await tx.objectStore(store).put(back);
    }
    await tx.objectStore(TRASH_STORE).delete(id);
    return { folderGone };
  }, { label: "Restore" });
}

async function removeEntry(tx, entry) {
  for (const fileId of entry.fileIds ?? []) await tx.objectStore("scanFiles").delete(fileId);
  await tx.objectStore(TRASH_STORE).delete(entry.id);
}

// Delete for good: some of it (by id).
export function deleteForGood(ids) {
  return write([TRASH_STORE, "scanFiles"], async (tx) => {
    for (const id of ids) {
      const entry = await tx.objectStore(TRASH_STORE).get(id);
      if (entry) await removeEntry(tx, entry);
    }
  }, { label: "Delete for good" });
}

// When the app opens: what was deleted over 30 days ago goes for good.
export async function emptyOldTrash(now = Date.now()) {
  const old = (await listTrash()).filter((e) => now - Date.parse(e.deletedAt) >= TRASH_DAYS * 864e5);
  if (!old.length) return;
  await write([TRASH_STORE, "scanFiles"], async (tx) => {
    for (const entry of old) await removeEntry(tx, entry);
  }, { undoable: false });
}

// Inside a write() that deletes a class or students: their grades, scans
// and the rest leave Recently deleted too. (Stores needed: trash, scanFiles.)
export async function removeFromTrash(tx, test) {
  const store = tx.objectStore(TRASH_STORE);
  for (const entry of await store.getAll()) {
    const gone = entry.records.filter(({ record }) => test(record));
    if (!gone.length) continue;
    const files = gone.filter((x) => x.store === "scans").flatMap((x) => x.record.files.map((f) => f.id));
    for (const fileId of files) await tx.objectStore("scanFiles").delete(fileId);
    await store.put({
      ...entry,
      records: entry.records.filter((x) => !gone.includes(x)),
      fileIds: (entry.fileIds ?? []).filter((id) => !files.includes(id)),
    });
  }
}
