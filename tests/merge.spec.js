import { test, expect } from "@playwright/test";

// Two computers in one test: this browser is "this computer"; the other
// computer's backup is made by copying a backup and changing it.
test("merging a backup adds, removes, and lets you choose where both changed; Undo takes it back", async ({ page }) => {
  await page.goto("/#/settings");
  const theirs = await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const backup = await import("/src/data/backup.js");
    const pause = () => new Promise((r) => setTimeout(r, 20));
    const klass = await db.put("classes", { name: "Test Class 01", grade: "5", room: "" });
    const [s1, s2, s3] = await db.putMany("students", ["Ana Test", "Ben Test", "Cy Test"].map((name) => ({ name, classId: klass.id })));
    const item = await db.put("assignments", { unitId: null, title: "Warm up", type: "do-now", startDay: 1, days: 1 });
    await db.put("submissions", { id: "g1", itemId: item.id, classId: klass.id, studentId: s1.id, status: null, scores: { quick: 3 }, note: "" });

    // Both computers start from the same backup.
    const base = await backup.buildBackup();
    await backup.importWorkspace(base);
    await pause();

    // This computer: rename Ben, delete Cy, add a note to Ana's grade.
    await db.put("students", { ...s2, name: "Benjamin Test" });
    await db.remove("students", s3.id);
    const g = await db.get("submissions", "g1");
    await pause();
    await db.put("submissions", { ...g, note: "here" });
    await pause();

    // The other computer (later): its own note on Ana's grade, a new
    // student, and a deleted flag.
    const other = JSON.parse(JSON.stringify(base));
    const later = new Date().toISOString();
    const sub = other.stores.submissions.find((r) => r.id === "g1");
    Object.assign(sub, { note: "there", updatedAt: later });
    other.stores.students.push({ id: "s4", name: "Dee Test", classId: klass.id, updatedAt: later });
    other.stores.flags = other.stores.flags.filter((f) => f.id !== "starter-flag-4");
    other.stores.deletions = [{ id: "flags:starter-flag-4", store: "flags", recordId: "starter-flag-4", deletedAt: later }];
    other.exportedAt = later;
    return JSON.stringify(other);
  });

  await page.locator("#backup").getByRole("button", { name: "Merge a backup…" }).click();
  await page.locator('#backup input[type="file"]').setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from(theirs) });

  const dialog = page.getByRole("dialog", { name: "Merge this backup?" });
  await expect(dialog).toContainText("Adds: 1 student");
  await expect(dialog).toContainText("Removes: 1 flag (deleted on the other computer)");
  // Cy was deleted here, so the backup's copy doesn't bring Cy back.
  await expect(dialog).not.toContainText("Cy Test");
  await expect(dialog.getByRole("heading", { name: "Changed on both computers (1)" })).toBeVisible();
  const grade = dialog.getByRole("radiogroup", { name: "Keep which version of Grade · Ana Test · Warm up" });
  await expect(grade.getByRole("radio", { name: /Backup/ })).toBeChecked(); // newer
  await grade.getByRole("radio", { name: /This computer/ }).check();
  // Ben was only renamed here: listed as a difference, newer here.
  await expect(dialog.locator("summary")).toContainText("Other differences (1): 0 newer in the backup, 1 newer here");
  await dialog.getByRole("button", { name: "Merge" }).click();
  await expect(page.locator("#backup")).toContainText("Merged: 1 added, 0 updated, 1 removed.");

  const state = async () =>
    page.evaluate(async () => {
      const db = await import("/src/data/db.js");
      const students = (await db.getAll("students")).map((s) => s.name).sort();
      const flags = (await db.getAll("flags")).map((f) => f.id).sort();
      return { students, flags, note: (await db.get("submissions", "g1")).note };
    });
  let s = await state();
  expect(s.students).toEqual(["Ana Test", "Benjamin Test", "Dee Test"]);
  expect(s.flags).not.toContain("starter-flag-4");
  expect(s.note).toBe("here");

  // One step to undo.
  await page.getByRole("button", { name: /^Undo/ }).click();
  s = await state();
  expect(s.students).toEqual(["Ana Test", "Benjamin Test"]);
  expect(s.flags).toContain("starter-flag-4");
});

test("deleting something is remembered (for merges), and Undo forgets it", async ({ page }) => {
  await page.goto("/#/settings");
  const result = await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const undo = await import("/src/data/undo.js");
    const k = await db.put("classes", { name: "Test Class 02", grade: "3", room: "" });
    await db.remove("classes", k.id);
    const after = await db.get("deletions", `classes:${k.id}`);
    await undo.undo();
    const undone = await db.get("deletions", `classes:${k.id}`);
    return { deleted: Boolean(after?.deletedAt), undone: undone ?? null, back: Boolean(await db.get("classes", k.id)) };
  });
  expect(result).toEqual({ deleted: true, undone: null, back: true });
});
