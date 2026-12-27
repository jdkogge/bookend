// Saving and loading data in the browser's built-in database (IndexedDB).
//
// Data is kept in "stores", one per kind of thing (classes, students...).
// Every record has an `id`. The `settings` store holds single values
// by name, like when the last backup was made.
//
// Everything stays on this computer. Nothing here talks to the internet.

import { openDB } from "idb";
import { tellOtherTabs } from "./tab-sync.js";
import { STARTER_FLAGS } from "./flags.js";
import { STARTER_NOTE_TAGS } from "./note-tags.js";
import { foldItemMaterials } from "./fold-materials.js";

const DB_NAME = "grading-studio"; // the app's first name; kept so saved data is found
// 2: students-by-class index. 3: periods, groups, noSchoolDays. 4: standard packs.
// 5: units; assignments become classwork items (in a unit or standalone).
// 6: hearts (merits) and sub days (teacher absences). 7: folders.
// 8: day notes (a note for one class on one day). 9: submissions (grades).
// 10: scans (pages of student work), scan files, and file handles.
// 11: flags (the teacher's markers for student work), with starter flags.
// 12: student notes, jobs. 13: deletions (so merging backups can tell
// "deleted on that computer" from "added on this one").
// 14: color labels for classwork. 15: class checks (a show of hands).
// 16: scripts (Teach). 17: note tags (for student notes), with starter tags.
// 18: classwork in a folder gives its materials to the folder's list.
// 19: trash (Recently deleted in Plans).
const DB_VERSION = 19;

// Stores for each kind of record. Add new ones here and bump DB_VERSION.
export const RECORD_STORES = [
  "classes",
  "students",
  "periods", // the bell schedule
  "groups", // classes that come together in a rotation (A, B, C)
  "rotations",
  "noSchoolDays",
  "terms", // quarters
  "standardPacks", // a named set of standards, e.g. "NCAS Anchor Standards"
  "standards",
  "targets",
  "units", // a unit of work (e.g. "Coil pots") with a timeline of classwork
  "assignments", // classwork items: in a unit, or standalone
  "scheduled", // an assignment placed on one class's calendar
  "rubrics",
  "merits", // hearts: { classId, studentId (null = the whole class), date, delta }
  "absences", // sub days: { date, periodIds, note, effects }
  "folders", // Classwork folders, smart folders, and folder groups
  "dayNotes", // { classId, date, text }: a note for one class on one day
  "submissions", // one student's work on one classwork item in one class: scores, status, note
  "scans", // the pages scanned for one classwork item in one class (see scans.js)
  "scanFiles", // PDFs and photos kept in the app: { id, bytes, name, type, size }
  "flags", // the teacher's flags, like "Come back later" (see flags.js)
  "labels", // color labels for classwork, like "High rigor" (see labels.js)
  "studentNotes", // dated notes on a student, e.g. behavior; some marked "check in" (see student-notes.js)
  "jobs", // classroom jobs, like "Materials helper" (see jobs.js)
  "jobWeeks", // who has which job in one class for one week, when set by hand
  "scripts", // what happens in one class, minute by minute, on a folder day or a date (see scripts.js)
  "noteTags", // tags for student notes, like "Off task" (see note-tags.js)
  "classChecks", // a show of hands on one classwork's criteria, for one class on one day (see class-checks.js)
  "trash", // folders and classwork deleted in Plans, kept 30 days (see trash.js)
  "deletions", // what was deleted and when: { id: "store:recordId", store, recordId, deletedAt } (see merge.js)
];
export const DELETIONS_STORE = "deletions";
// Kept on this computer only (not in backups): links to the teacher's own
// files, for scans that aren't copied into the app. Chrome can reopen them.
export const HANDLES_STORE = "fileHandles";
export const SETTINGS_STORE = "settings";

let dbPromise = null;

// Tell the app about database problems, so it can show a notice:
//   "blocked"  another tab has an older version open; we must wait
//   "blocking" another tab has a newer version and needs us to let go
//   "slow"     opening is taking too long, for any reason (a safety net,
//              since some browsers don't always report "blocked")
//   "ok"       a wait has ended
function announceStatus(state) {
  document.dispatchEvent(new CustomEvent("dbstatus", { detail: { state } }));
}

export function db() {
  if (dbPromise) return dbPromise;
  let waited = false;
  dbPromise = openDB(DB_NAME, DB_VERSION, {
    // Another tab is still using an older version. The upgrade (and all
    // saving) waits until that tab is closed or reloaded.
    blocked() {
      waited = true;
      announceStatus("blocked");
    },
    // A newer version of the app opened in another tab. Close our
    // connection so it can upgrade; this tab then needs a reload.
    blocking() {
      dbPromise?.then((database) => database.close());
      dbPromise = Promise.reject(new Error("Bookended was updated in another tab. Reload this tab."));
      dbPromise.catch(() => {}); // reported through the notice instead
      announceStatus("blocking");
    },
    // Runs when the database is new or older than DB_VERSION.
    // Each step only adds things, so existing data is kept.
    async upgrade(database, oldVersion, newVersion, tx) {
      for (const store of RECORD_STORES) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: "id" });
        }
      }
      if (!database.objectStoreNames.contains(HANDLES_STORE)) {
        database.createObjectStore(HANDLES_STORE);
      }
      if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
        database.createObjectStore(SETTINGS_STORE);
      }
      // Indexes: quick lookups like "all students in this class".
      const students = tx.objectStore("students");
      if (!students.indexNames.contains("classId")) students.createIndex("classId", "classId");
      const standards = tx.objectStore("standards");
      if (!standards.indexNames.contains("packId")) standards.createIndex("packId", "packId");
      const items = tx.objectStore("assignments");
      if (!items.indexNames.contains("unitId")) items.createIndex("unitId", "unitId");
      const merits = tx.objectStore("merits");
      if (!merits.indexNames.contains("classId")) merits.createIndex("classId", "classId");
      const submissions = tx.objectStore("submissions");
      if (!submissions.indexNames.contains("itemId")) submissions.createIndex("itemId", "itemId");
      const notes = tx.objectStore("studentNotes");
      if (!notes.indexNames.contains("classId")) notes.createIndex("classId", "classId");
      const scans = tx.objectStore("scans");
      if (!scans.indexNames.contains("itemId")) scans.createIndex("itemId", "itemId");

      // Version 11: start with a few flags to rename or delete.
      if (oldVersion < 11) {
        for (const flag of STARTER_FLAGS) await tx.objectStore("flags").put(flag);
      }
      // Version 17: start with a few note tags to rename or delete.
      if (oldVersion < 17) {
        for (const tag of STARTER_NOTE_TAGS) await tx.objectStore("noteTags").put(tag);
      }

      // Version 5: assignments from before units existed. Projects become
      // units; everything else becomes standalone classwork. Nothing is lost.
      if (oldVersion > 0 && oldVersion < 5) {
        const units = tx.objectStore("units");
        let cursor = await items.openCursor();
        while (cursor) {
          const a = cursor.value;
          if (a.unitId === undefined) {
            if (a.type === "project") {
              const { type, prompt, ...unit } = a;
              await units.put(unit);
              await cursor.delete();
            } else {
              await cursor.update({ ...a, unitId: null, startDay: 1, days: 1, notes: a.notes ?? "" });
            }
          }
          cursor = await cursor.continue();
        }
      }
      // Version 18: one materials list per folder (see fold-materials.js).
      if (oldVersion > 0 && oldVersion < 18) await foldItemMaterials(tx);
    },
  });
  const slowTimer = setTimeout(() => {
    waited = true;
    announceStatus("slow");
  }, 3000);
  dbPromise.then(
    () => {
      clearTimeout(slowTimer);
      if (!waited) return;
      announceStatus("ok");
      // Pages that were waiting can now show saved data.
      document.dispatchEvent(new CustomEvent("datachange", { detail: { store: "all" } }));
    },
    () => clearTimeout(slowTimer), // the error itself is handled where db() is called
  );
  return dbPromise;
}

// A random id like "3b241101-e2bb-4255-8caf-4136c566a962". Browsers only
// offer crypto.randomUUID on secure (https) pages, so on a plain http
// address the same kind of id is built from crypto.getRandomValues,
// which works everywhere.
export function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Tell the rest of the app that saved data changed, so pages can redraw.
function announceChange(store) {
  document.dispatchEvent(new CustomEvent("datachange", { detail: { store } }));
}

// Remember the first change made since the last backup.
// The backup reminder uses it to say how long changes have gone unsaved.
async function noteChange(tx) {
  const settings = tx.objectStore(SETTINGS_STORE);
  if (!(await settings.get("changesSinceBackupAt"))) {
    await settings.put(new Date().toISOString(), "changesSinceBackupAt");
  }
}

// ── Records ────────────────────────────────

export async function getAll(store) {
  return (await db()).getAll(store);
}

export async function get(store, id) {
  return (await db()).get(store, id);
}

// Records found through an index, e.g. getAllByIndex("students", "classId", id).
export async function getAllByIndex(store, index, value) {
  return (await db()).getAllFromIndex(store, index, value);
}

function stamp(record) {
  return { ...record, id: record.id ?? newId(), updatedAt: new Date().toISOString() };
}

// ── Undo support ───────────────────────────
// Every save made through write() records what each changed record looked
// like before, so it can be undone (see undo.js). The settings store has
// keys outside its records, so it's handled slightly differently.

let undoListener = null; // set by undo.js
export function onUndoableChange(listener) {
  undoListener = listener;
}

// Same content, ignoring when it was saved? (Then there's nothing to undo.)
export function sameRecord(a, b) {
  if (a === undefined || b === undefined) return false;
  const strip = (r) => (r && typeof r === "object" ? JSON.stringify({ ...r, updatedAt: undefined }) : JSON.stringify(r));
  return strip(a) === strip(b);
}

// Wrap a store so put/delete note the record's previous value first.
// Deleting a record also notes when it was deleted (in the deletions
// store), and saving it again (e.g. by Undo) removes that note.
function recordingStore(store, name, changes, deletions) {
  const outOfLine = name === SETTINGS_STORE;
  const tracked = !outOfLine && name !== DELETIONS_STORE;
  return new Proxy(store, {
    get(target, prop) {
      if (prop === "put") {
        return async (value, key) => {
          const k = outOfLine ? key : value?.id;
          const old = await target.get(k);
          if (!sameRecord(old, value)) changes.push({ store: name, key: k, old, now: value, outOfLine });
          if (tracked) await deletions.delete(`${name}:${k}`);
          return target.put(value, key);
        };
      }
      if (prop === "delete") {
        return async (key) => {
          const old = await target.get(key);
          if (old !== undefined) changes.push({ store: name, key, old, outOfLine });
          if (old !== undefined && tracked) {
            await deletions.put({ id: `${name}:${key}`, store: name, recordId: key, deletedAt: new Date().toISOString() });
          }
          return target.delete(key);
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

// Change several stores in one step: either all of it is saved or none.
//   await write(["classes", "students"], async (tx) => { ... }, { label: "Delete class" })
// label names the step for Undo ("Undo: Delete class"). undoable: false for
// changes that shouldn't be undone (or that are themselves an undo).
// collect: an array that receives the recorded changes.
export async function write(stores, work, { label = "Change", undoable = true, collect = null } = {}) {
  const tx = (await db()).transaction([...new Set([...stores, SETTINGS_STORE, DELETIONS_STORE])], "readwrite");
  const changes = [];
  const deletions = tx.objectStore(DELETIONS_STORE);
  const recordingTx = new Proxy(tx, {
    get(target, prop) {
      if (prop === "objectStore") return (name) => recordingStore(target.objectStore(name), name, changes, deletions);
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const result = await work(recordingTx);
  await noteChange(tx);
  await tx.done;
  collect?.push(...changes);
  if (undoable && changes.length) undoListener?.({ label, changes, at: Date.now() });
  for (const store of stores) announceChange(store);
  tellOtherTabs(); // other open tabs draw their page again (tab-sync.js)
  return result;
}

// Put records back the way they were (used by undo and redo).
// Returns the changes this made, so they can be reversed in turn.
export async function restore(changes, label) {
  const collected = [];
  const stores = [...new Set(changes.map((c) => c.store))];
  await write(
    stores,
    async (tx) => {
      for (const c of [...changes].reverse()) {
        const store = tx.objectStore(c.store);
        if (c.old === undefined) await store.delete(c.key);
        else if (c.outOfLine) await store.put(c.old, c.key);
        else await store.put(c.old);
      }
    },
    { label, undoable: false, collect: collected },
  );
  return collected;
}

// Add or update a record. Returns the saved record (with its id).
export async function put(store, record, options) {
  return (await putMany(store, [record], options))[0];
}

// Add or update several records at once.
export async function putMany(store, records, { label = "Edit" } = {}) {
  const saved = records.map(stamp);
  await write(
    [store],
    async (tx) => {
      for (const record of saved) await tx.objectStore(store).put(record);
    },
    { label },
  );
  return saved;
}

export async function remove(store, id, { label = "Delete" } = {}) {
  await write([store], (tx) => tx.objectStore(store).delete(id), { label });
}

// How many records of each kind there are, e.g. { classes: 4, students: 96, ... }
export async function countAll() {
  const database = await db();
  const counts = {};
  for (const store of RECORD_STORES) counts[store] = await database.count(store);
  return counts;
}

// ── Settings ───────────────────────────────
// Settings are app preferences, not student data, so they don't
// count as "changes" for the backup reminder. Nor do they tell other tabs
// (most are "where you are": the open class, a filter).

export async function getSetting(name, fallback = null) {
  return (await (await db()).get(SETTINGS_STORE, name)) ?? fallback;
}

export async function setSetting(name, value) {
  await (await db()).put(SETTINGS_STORE, value, name);
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name } }));
}

// A setting that is part of the teacher's data (like the school year),
// so changing it counts toward the backup reminder.
export async function setDataSetting(name, value) {
  await write([], (tx) => tx.objectStore(SETTINGS_STORE).put(value, name), { label: "Change settings" });
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name } }));
}

export async function deleteSetting(name) {
  await (await db()).delete(SETTINGS_STORE, name);
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name } }));
}

// ── Storage protection ─────────────────────
// Browsers may clear site data when the disk is low (and Safari can clear
// it for sites you haven't used in a while). Asking for "persistent"
// storage makes that less likely. Browsers decide on their own whether
// to grant it, often without asking the user.

export async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function isStoragePersistent() {
  return (await navigator.storage?.persisted?.()) ?? false;
}
