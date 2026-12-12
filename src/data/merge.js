// Merging a backup from another computer into this one.
//
// For when you've changed things on two computers (say, graded on one and
// planned on the other) and want both sets of changes in one place.
// Records are matched by id (they came from the same Bookended data), and
// for each one:
//   only here          kept, unless the other computer deleted it later
//   only in the backup added, unless this computer deleted it later
//   in both, different the newer version is kept by default; the teacher
//                      can choose the other one before anything is saved
// "Changed on both" (a real conflict) means both versions were changed
// after the two computers last matched (syncedAt: set when a backup is
// imported or merged; the backup carries the other computer's). Without
// it, differences are still listed, just not marked as conflicts.
//
// Deletions are known from the "deletions" store (see db.js), which only
// started recording in December 2026: older deletions can't be known, so
// such records come back from the backup.
//
//   const plan = await planMerge(backup)   // nothing is changed yet
//   plan.adds / plan.removes / plan.differences / plan.counts
//   await applyMerge(plan, choices)        // choices: Map(key -> "here" | "there")

import { db, write, RECORD_STORES, SETTINGS_STORE, DELETIONS_STORE } from "./db.js";
import { decode } from "./backup.js";
import { foldItemMaterials } from "./fold-materials.js";

const NOT_MERGED_SETTINGS = new Set(["lastBackupAt", "changesSinceBackupAt", "syncedAt"]);

const stamp = (r) => r?.updatedAt ?? "";
const strip = (r) => JSON.stringify({ ...r, updatedAt: undefined });

// Which top-level fields differ ("scores", "note").
function changedFields(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete("updatedAt");
  return [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

export async function planMerge(backup) {
  const database = await db();
  const stores = RECORD_STORES.filter((s) => s !== DELETIONS_STORE);
  const mineDeleted = new Map((await database.getAll(DELETIONS_STORE)).map((d) => [d.id, d]));
  const theirsDeleted = new Map((backup.stores[DELETIONS_STORE] ?? []).map((d) => [d.id, d]));
  const mySync = await database.get(SETTINGS_STORE, "syncedAt");
  const theirSync = backup.settings?.syncedAt;
  const base = [mySync, theirSync].filter(Boolean).sort().pop() ?? null;

  const adds = []; // { store, record }
  const removes = []; // { store, record (here), deletedAt }
  const differences = []; // { key, store, here, there, newer: "here"|"there", both, fields }
  const here = {}; // store -> Map(id -> record), for describing things

  for (const store of stores) {
    const mine = new Map((await database.getAll(store)).map((r) => [r.id, r]));
    here[store] = mine;
    const theirs = new Map();
    for (const r of await decode(backup.stores[store] ?? [])) if (r?.id !== undefined) theirs.set(r.id, r);

    for (const [id, h] of mine) {
      const t = theirs.get(id);
      const key = `${store}:${id}`;
      if (!t) {
        const gone = theirsDeleted.get(key);
        if (gone && gone.deletedAt > stamp(h)) removes.push({ store, record: h, deletedAt: gone.deletedAt });
        continue;
      }
      // Kept files (bytes) never change once added: same id = same file.
      if (store === "scanFiles" || strip(h) === strip(t)) continue;
      const newer = stamp(t) > stamp(h) ? "there" : "here";
      const both = Boolean(base) && stamp(h) > base && stamp(t) > base;
      differences.push({ key, store, here: h, there: t, newer, both, fields: changedFields(h, t) });
    }
    for (const [id, t] of theirs) {
      if (mine.has(id)) continue;
      const gone = mineDeleted.get(`${store}:${id}`);
      if (gone && gone.deletedAt >= stamp(t)) continue; // deleted here after it was last changed there
      adds.push({ store, record: t });
    }
  }
  // Conflicts first, then the rest by kind.
  differences.sort((a, b) => Number(b.both) - Number(a.both) || stores.indexOf(a.store) - stores.indexOf(b.store));

  const settingsToAdd = {};
  const mySettingKeys = new Set(await database.getAllKeys(SETTINGS_STORE));
  for (const [k, v] of Object.entries(backup.settings ?? {})) {
    if (!NOT_MERGED_SETTINGS.has(k) && !mySettingKeys.has(k)) settingsToAdd[k] = await decode(v);
  }

  const count = (list) => {
    const c = {};
    for (const x of list) c[x.store] = (c[x.store] ?? 0) + 1;
    return c;
  };
  return {
    adds,
    removes,
    differences,
    settingsToAdd,
    theirsDeleted,
    here,
    counts: { adds: count(adds), removes: count(removes) },
    conflicts: differences.filter((d) => d.both).length,
  };
}

// Save the merge as one step (Undo takes it all back).
// choices: Map(difference key -> "here" | "there"); missing = the newer one.
export async function applyMerge(plan, choices = new Map()) {
  const stores = RECORD_STORES;
  const kept = new Set(); // "store:id" still present after the merge
  const result = { added: 0, updated: 0, removed: 0 };
  await write(
    stores,
    async (tx) => {
      for (const { store, record } of plan.adds) {
        await tx.objectStore(store).put(record);
        kept.add(`${store}:${record.id}`);
        result.added++;
      }
      for (const d of plan.differences) {
        if ((choices.get(d.key) ?? d.newer) === "there") {
          await tx.objectStore(d.store).put(d.there);
          result.updated++;
        }
      }
      const removed = new Set(plan.removes.map((r) => `${r.store}:${r.record.id}`));
      for (const { store, record } of plan.removes) {
        await tx.objectStore(store).delete(record.id);
        result.removed++;
      }
      // Carry over the other computer's deletions for things not here,
      // so a later merge doesn't bring them back.
      const deletions = tx.objectStore(DELETIONS_STORE);
      for (const [key, d] of plan.theirsDeleted) {
        const stillHere = plan.here[d.store]?.has(d.recordId) && !removed.has(key);
        if (kept.has(key) || stillHere) continue;
        const mine = await deletions.get(key);
        if (!mine || mine.deletedAt < d.deletedAt) await deletions.put(d);
      }
      await foldItemMaterials(tx); // a backup from before folders kept one materials list
      const settings = tx.objectStore(SETTINGS_STORE);
      for (const [k, v] of Object.entries(plan.settingsToAdd)) await settings.put(v, k);
      await settings.put(new Date().toISOString(), "syncedAt");
    },
    { label: "Merge backup" },
  );
  document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: "all" } }));
  return result;
}
