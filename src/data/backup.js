// Backups: the whole workspace as one file.
//
// Export writes every record and setting to a single .json file that
// downloads to your computer. Import reads such a file and replaces
// everything in the app with it. Use this for backups and for moving
// between the Mac and the ThinkPad.
//
// Images and PDFs (added in Milestone 3) are stored inside the file as
// text, so one file always holds everything.

import { STARTER_FLAGS } from "./flags.js";
import { foldItemMaterials } from "./fold-materials.js";
import { readText, guessWhatItIs } from "./read-text.js";
import { tellOtherTabs } from "./tab-sync.js";
import { db, RECORD_STORES, SETTINGS_STORE, HANDLES_STORE, getSetting, setSetting, deleteSetting, newId, write } from "./db.js";

// The app was first called Grading Studio. This mark (and the database
// name) keep that old name so existing backups and data still work.
const APP_MARK = "grading-studio";
const FORMAT_VERSION = 1;

// ── Images and PDFs as text ────────────────

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function encode(value) {
  if (value instanceof Blob) return { __blob: await blobToDataUrl(value) };
  if (value instanceof ArrayBuffer) return { __bytes: await blobToDataUrl(new Blob([value])) };
  if (Array.isArray(value)) return Promise.all(value.map(encode));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) out[key] = await encode(inner);
    return out;
  }
  return value;
}

export async function decode(value) {
  if (value && typeof value === "object" && typeof value.__blob === "string") {
    // Reading a data: address happens on this computer; nothing is sent anywhere.
    return (await fetch(value.__blob)).blob();
  }
  if (value && typeof value === "object" && typeof value.__bytes === "string") {
    return (await fetch(value.__bytes)).arrayBuffer();
  }
  if (Array.isArray(value)) return Promise.all(value.map(decode));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) out[key] = await decode(inner);
    return out;
  }
  return value;
}

// ── Export ─────────────────────────────────

function todayStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function backupFileName(date = new Date()) {
  return `bookended-backup-${todayStamp(date)}.json`;
}

// Build the backup file's contents.
export async function buildBackup() {
  const database = await db();
  const stores = {};
  for (const store of RECORD_STORES) stores[store] = await encode(await database.getAll(store));

  const settings = {};
  const keys = await database.getAllKeys(SETTINGS_STORE);
  for (const key of keys) settings[key] = await encode(await database.get(SETTINGS_STORE, key));

  return { app: APP_MARK, formatVersion: FORMAT_VERSION, exportedAt: new Date().toISOString(), stores, settings };
}

function downloadFile(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before cleaning up.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Download a backup and note that everything is now backed up.
export async function exportWorkspace() {
  const backup = await buildBackup();
  downloadFile(backupFileName(), JSON.stringify(backup));
  await setSetting("lastBackupAt", backup.exportedAt);
  await deleteSetting("changesSinceBackupAt");
}

// ── Import ─────────────────────────────────

// Read and check a backup file. Returns the backup plus record counts,
// so the user can see what's in it before replacing anything.
export async function readBackupFile(file) {
  let text;
  try {
    text = await readText(file);
  } catch {
    throw new Error(`“${file.name}” couldn't be opened. If it's in a cloud folder, make sure it has finished downloading, then try again.`);
  }
  let backup;
  try {
    backup = JSON.parse(text);
  } catch (error) {
    const guess = guessWhatItIs(text);
    throw new Error(
      `“${file.name}” isn't a Bookended backup or setup file: it couldn't be read. ` +
        (guess || `It may have been changed by another program (${error.message}). Try the original file.`),
    );
  }
  if (backup?.app !== APP_MARK || typeof backup.stores !== "object") {
    throw new Error(`“${file.name}” isn't a Bookended backup or setup file.`);
  }
  if (backup.kind === "setup") return { setup: backup, counts: countStores(backup.stores) };
  if (backup.formatVersion > FORMAT_VERSION) {
    throw new Error("This backup was made by a newer version of Bookended. Update the app, then try again.");
  }
  return { backup, counts: countStores(backup.stores) };
}

function countStores(stores) {
  const counts = {};
  for (const store of RECORD_STORES) counts[store] = stores[store]?.length ?? 0;
  return counts;
}

// ── Setup files ────────────────────────────
// A setup file is like a backup with "kind": "setup", but importing it
// ADDS to what's in the app instead of replacing it. Records that are
// already there (same name, rotation number, or date) are skipped, so
// importing the same file twice does nothing the second time.

// How to tell "the same thing" for each kind of record. `mapId` turns an
// id from the file into the app's id (for records that point at others).
const SAME = {
  periods: (r) => r.name.toLowerCase(),
  classes: (r) => r.name.toLowerCase(),
  groups: (r) => r.name.toLowerCase(),
  rotations: (r) => String(r.number),
  noSchoolDays: (r) => r.start,
  terms: (r) => r.name.toLowerCase(),
  standardPacks: (r) => r.name.toLowerCase(),
  standards: (r, mapId) => `${mapId(r.packId)}|${r.code}`,
};
const SETUP_ORDER = ["periods", "classes", "groups", "rotations", "noSchoolDays", "terms", "standardPacks", "standards"];

// Returns { added: { classes: 12, ... }, skipped: { ... } }
export async function importSetup(setup) {
  const database = await db();
  const ids = new Map(); // id in the file -> id in the app
  const mapId = (id) => ids.get(id) ?? id;
  const added = {};
  const skipped = {};
  const toAdd = {};

  for (const store of SETUP_ORDER) {
    const records = setup.stores[store] ?? [];
    const existing = new Map((await database.getAll(store)).map((r) => [SAME[store](r, (id) => id), r.id]));
    added[store] = 0;
    skipped[store] = 0;
    toAdd[store] = [];
    for (const record of records) {
      const key = SAME[store](record, mapId);
      const match = existing.get(key);
      if (match) {
        ids.set(record.id, match);
        skipped[store]++;
      } else {
        const id = newId();
        ids.set(record.id, id);
        existing.set(key, id);
        toAdd[store].push({ ...record, id });
        added[store]++;
      }
    }
  }

  // Point groups and rotations at the app's own ids.
  for (const group of toAdd.groups) {
    group.slots = (group.slots ?? []).map((s) => ({ periodId: mapId(s.periodId), classId: mapId(s.classId) }));
  }
  for (const rotation of toAdd.rotations) rotation.groupId = mapId(rotation.groupId);
  for (const standard of toAdd.standards) standard.packId = mapId(standard.packId);

  const now = new Date().toISOString();
  await write(SETUP_ORDER, async (tx) => {
    for (const store of SETUP_ORDER) {
      for (const record of toAdd[store]) await tx.objectStore(store).put({ ...record, updatedAt: now });
    }
  }, { label: "Import setup file" });
  return { added, skipped };
}

// Replace everything in the app with the backup's contents.
// It all happens in one step: if anything fails, nothing is changed.
export async function importWorkspace(backup) {
  // Decode images first, outside the database step.
  const records = {};
  for (const store of RECORD_STORES) records[store] = await decode(backup.stores[store] ?? []);
  // Backups from before flags existed get the starter flags.
  if (!backup.stores.flags) records.flags = STARTER_FLAGS;
  const settings = await decode(backup.settings ?? {});

  const database = await db();
  const tx = database.transaction([...RECORD_STORES, SETTINGS_STORE], "readwrite");
  for (const store of RECORD_STORES) {
    const objectStore = tx.objectStore(store);
    await objectStore.clear();
    for (const record of records[store]) await objectStore.put(record);
  }
  await foldItemMaterials(tx); // backups from before folders kept one materials list
  const settingsStore = tx.objectStore(SETTINGS_STORE);
  await settingsStore.clear();
  for (const [key, value] of Object.entries(settings)) await settingsStore.put(value, key);
  // The app now matches a backup file, so there's nothing unsaved.
  await settingsStore.put(new Date().toISOString(), "lastBackupAt");
  await settingsStore.delete("changesSinceBackupAt");
  // This computer now matches the backup as of when it was made (merges
  // use this to spot things changed on both computers since).
  if (backup.exportedAt) await settingsStore.put(backup.exportedAt, "syncedAt");
  await tx.done;

  document.dispatchEvent(new CustomEvent("datachange", { detail: { store: "all" } }));
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "all" } }));
  tellOtherTabs();
}

// Start over: erase every record and setting, as on a brand-new computer
// (the starter flags come back). This computer's look (theme, font...) is
// kept: it lives in localStorage, not here. One step: all or nothing.
export async function eraseWorkspace() {
  const database = await db();
  const tx = database.transaction([...RECORD_STORES, SETTINGS_STORE, HANDLES_STORE], "readwrite");
  for (const store of [...RECORD_STORES, SETTINGS_STORE, HANDLES_STORE]) await tx.objectStore(store).clear();
  for (const flag of STARTER_FLAGS) await tx.objectStore("flags").put(flag);
  await tx.done;
  tellOtherTabs("erased");
  // So the welcome box greets the fresh start.
  try {
    localStorage.removeItem("welcomeSeen");
  } catch {
    // fine
  }
}

// ── Reminder ───────────────────────────────

export const DEFAULT_REMINDER_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

// Should the "back up" reminder show? Yes, when changes have gone
// unbacked-up for at least `reminderDays`, unless snoozed.
export function reminderDue({ changesSinceBackupAt, snoozedUntil, reminderDays }, now = new Date()) {
  if (!changesSinceBackupAt) return false;
  if (snoozedUntil && new Date(snoozedUntil) > now) return false;
  return now - new Date(changesSinceBackupAt) >= reminderDays * DAY;
}

export async function backupStatus() {
  return {
    lastBackupAt: await getSetting("lastBackupAt"),
    changesSinceBackupAt: await getSetting("changesSinceBackupAt"),
    snoozedUntil: await getSetting("backupSnoozedUntil"),
    reminderDays: await getSetting("backupReminderDays", DEFAULT_REMINDER_DAYS),
  };
}

export async function snoozeReminder(days = 1) {
  await setSetting("backupSnoozedUntil", new Date(Date.now() + days * DAY).toISOString());
}
