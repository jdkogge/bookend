// Note tags: short labels for students' daily notes, like "Off task" or
// "Family contact", so one student's log can be filtered and printed by
// kind (for a behavior plan meeting, say). One list for the whole app,
// set in Setup → Note tags. Notes don't need a tag.
//
// tag: { id, name, order }
// A note keeps its tags as a list of ids: note.tags = [tagId, ...]

import { getAll, write, newId } from "./db.js";

// A few general tags to start with; rename or delete them in Setup.
// Fixed ids, so two computers that both start with them can merge backups.
export const STARTER_NOTE_TAGS = ["Positive", "Off task", "Disrupting others", "Unsafe", "Family contact"].map((name, order) => ({
  id: `starter-note-tag-${order + 1}`,
  name,
  order,
}));

export async function listNoteTags() {
  return (await getAll("noteTags")).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

// A note's tags, in the list's order (deleted ones skipped).
export const tagsOf = (note, tags) => tags.filter((t) => note?.tags?.includes(t.id));

export async function addNoteTag(name) {
  const text = name.trim();
  if (!text) return null;
  const tags = await listNoteTags();
  const record = { id: newId(), name: text, order: tags.length, updatedAt: new Date().toISOString() };
  await write(["noteTags"], (tx) => tx.objectStore("noteTags").put(record), { label: "Add note tag" });
  return record;
}

export function renameNoteTag(id, name) {
  return write(["noteTags"], async (tx) => {
    const store = tx.objectStore("noteTags");
    const record = await store.get(id);
    if (record) await store.put({ ...record, name: name.trim(), updatedAt: new Date().toISOString() });
  }, { label: "Rename note tag" });
}

// Move a tag up (-1) or down (+1) the list.
export async function moveNoteTag(id, by) {
  const tags = await listNoteTags();
  const i = tags.findIndex((t) => t.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= tags.length) return;
  [tags[i], tags[j]] = [tags[j], tags[i]];
  const at = new Date().toISOString();
  await write(["noteTags"], async (tx) => {
    for (const [order, t] of tags.entries()) if (t.order !== order) await tx.objectStore("noteTags").put({ ...t, order, updatedAt: at });
  }, { label: "Reorder note tags" });
}

// How many notes have this tag.
export async function noteTagUseCount(id) {
  return (await getAll("studentNotes")).filter((n) => n.tags?.includes(id)).length;
}

// Delete a tag and take it off every note, in one step (one Undo).
export async function deleteNoteTag(id) {
  const at = new Date().toISOString();
  await write(["noteTags", "studentNotes"], async (tx) => {
    const notes = tx.objectStore("studentNotes");
    for (const n of await notes.getAll()) {
      if (n.tags?.includes(id)) await notes.put({ ...n, tags: n.tags.filter((x) => x !== id), updatedAt: at });
    }
    const store = tx.objectStore("noteTags");
    await store.delete(id);
    const rest = (await store.getAll()).sort((a, b) => a.order - b.order);
    for (const [order, t] of rest.entries()) if (t.order !== order) await store.put({ ...t, order, updatedAt: at });
  }, { label: "Delete note tag" });
}
