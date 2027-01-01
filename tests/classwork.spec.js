// Plans: folders (a cover with learning goals: standards, objectives and targets; an open
// folder with a timeline) and classwork, in or out of a folder.
import { test, expect } from "@playwright/test";
import { addFolderByHand, openGoals, openGrasps, closeWindow, showGradeMenus, setUpClasswork, undoKey } from "./helpers.js";
import path from "node:path";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "sample-standards.json");
const heading = (page) => page.getByRole("heading", { level: 1 });
const where = (page) => page.locator(".plans-path-line");
const details = (page) => page.getByRole("complementary", { name: "Details" });
const timeline = (page) => page.getByRole("group", { name: "Timeline" });
const bars = (page) => timeline(page).locator(".ftl-bar");
const checks = (page) => timeline(page).locator(".ftl-check");
const saved = (page, at = page) => expect(at.getByRole("status").filter({ hasText: "Saved" }).first()).toBeVisible();

async function loadStandards(page) {
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(FIXTURE);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 1 standards pack/)).toBeVisible();
}

// A new folder (N), named on its cover. Ends on the cover.
async function newFolder(page, title) {
  await page.goto("/#/classwork");
  await expect(where(page)).toHaveText("All folders");
  await addFolderByHand(page, title);
  await expect(where(page)).toHaveText(`All folders ▸ ${title}`);
}

// What's typed in each of these boxes, in order.
const values = (boxes) => boxes.evaluateAll((els) => els.map((el) => el.value));

// The folder's learning goals tree, in its window.
const goals = (page) => page.locator("#u-goals");
const branch = (page, code) => goals(page).locator(".goals-standard").filter({ has: page.locator(".goals-code", { hasText: code }) });
const objectiveBoxes = (at) => at.locator("textarea[data-objective]");
const targetBoxes = (at) => at.locator("textarea[data-target]");
const newTargetBox = (at) => at.getByLabel(/^New .* for this objective/);

// From the cover, by its button (the keyboard may be in a box there).
async function openGoalsFromCover(page) {
  await page.getByRole("button", { name: /^Open Learning goals/ }).click();
  await expect(goals(page)).toBeVisible();
}

// In the Learning goals window: Choose standards… at its top, and tick these.
async function chooseFolderStandards(page, codes) {
  await page.locator(".goals-choose").click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  for (const code of codes) await picker.getByLabel(new RegExp(code.replace(".", "\\."))).check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(goals(page).locator(".goals-standard")).toHaveCount(codes.length);
}

// New classwork in the folder (I, type its title, Enter): it goes on the
// first open day and stays selected, with its setup questions in the right
// panel (its type, then how it is graded). Its days are set on the timeline, as a teacher would: click it,
// then the keys for earlier / later and shorter / longer. Ends in the open
// folder with it selected.
async function addItem(page, title, { type, start, days } = {}) {
  await page.keyboard.press("i");
  await expect(page.locator("#new-classwork")).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape"); // leave the box; the new classwork stays selected
  const editor = details(page);
  await expect(editor.locator("#i-title")).toHaveValue(title);
  await setUpClasswork(page, { type });
  if (start || days) {
    const now = await page.evaluate(async (title) => {
      const i = (await (await import("/src/data/classwork.js")).listAllItems()).find((x) => x.title === title);
      return [i.startDay, i.days];
    }, title);
    await timeline(page).locator(`[aria-label^="${title},"]`).click();
    const press = async (key, n) => {
      for (let k = 0; k < Math.abs(n); k++) await page.keyboard.press(n > 0 ? key[1] : key[0]);
    };
    if (start) await press(["ArrowLeft", "ArrowRight"], start - now[0]);
    if (days) await press(["Shift+ArrowLeft", "Shift+ArrowRight"], days - now[1]);
  }
  await expect
    .poll(() =>
      page.evaluate(async (title) => {
        const i = (await (await import("/src/data/classwork.js")).listAllItems()).find((x) => x.title === title);
        return i && [i.startDay, i.days];
      }, title),
    )
    .toEqual([start ?? expect.any(Number), days ?? expect.any(Number)]);
}

test("old #/assignments links open Plans", async ({ page }) => {
  await page.goto("/#/assignments");
  await expect(heading(page)).toHaveText("Plans");
});

test("a folder with a timeline of overlapping classwork", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  await addItem(page, "Exit ticket: coils", { type: "Exit ticket", start: 3 });
  await addItem(page, "Build the pot", { type: "Project work", start: 4, days: 4 });

  // Bars for the main classwork; the exit ticket fills its day in the Exit tickets row.
  await expect(bars(page)).toHaveCount(3);
  await expect(checks(page)).toHaveCount(1);
  // Screen readers hear the days; the bars sit in the right columns.
  await expect(timeline(page).getByRole("button", { name: "Coil practice, Lesson / work day, days 2 to 3" })).toBeVisible();
  await expect(timeline(page).getByRole("button", { name: "Exit ticket: coils, Exit ticket, day 3" })).toBeVisible();
  await expect(timeline(page).getByRole("button", { name: /^Build the pot,/ })).toHaveAttribute("style", /grid-column: 5 \/ span 4/);
  await expect(checks(page)).toContainText("E");

  // With nothing selected, the right panel sums up the folder.
  await page.keyboard.press("Escape");
  await expect(details(page)).toContainText("7 class days");

  await page.reload();
  await expect(bars(page)).toHaveCount(3);
});

test("keyboard: select classwork, move it, change its length", async ({ page }) => {
  await newFolder(page, "Keys");
  await addItem(page, "A");
  await addItem(page, "B", { start: 2 });
  await timeline(page).getByRole("button", { name: /^A,/ }).click();
  await page.keyboard.press("ArrowDown");
  await expect(details(page).locator("#i-title")).toHaveValue("B");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  // The right panel shows the days as text (they change on the timeline).
  await expect(details(page).locator(".days-fields")).toHaveText("Days 4–5 · 2 class days");
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).find((i) => i.title === "B").startDay)).toBe(4);
  await page.reload();
  await expect(timeline(page).getByRole("button", { name: "B, Lesson / work day, days 4 to 5" })).toBeVisible();

  // ⌫ takes it off the timeline (it stays in the folder); again, it asks to delete it.
  await timeline(page).getByRole("button", { name: /^B,/ }).click();
  await page.keyboard.press("Backspace");
  await expect(bars(page)).toHaveCount(1);
  await expect(details(page).locator(".days-fields")).toHaveText("No day yet");
  await page.keyboard.press("Backspace");
  await page.getByRole("dialog", { name: "Delete B?" }).getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).some((i) => i.title === "B"))).toBe(false);
});

test("do-nows and exit tickets get their own rows; Alt+↑/↓ changes the order of classwork starting the same day", async ({ page }) => {
  await newFolder(page, "Order");
  await addItem(page, "Ticket", { type: "Exit ticket", start: 1 });
  await addItem(page, "Warm-up", { type: "Do-now / warm-up", start: 1 });
  await addItem(page, "First", { start: 1 });
  await addItem(page, "Second", { start: 1 });
  await addItem(page, "Later", { start: 2 });
  await page.reload();
  // Each quick check fills its day in its own kind's row.
  await expect(timeline(page).locator('.ftl-quick[data-type="do-now"] .ftl-check')).toHaveAccessibleName(/^Warm-up,/);
  await expect(timeline(page).locator('.ftl-quick[data-type="exit-ticket"] .ftl-check')).toHaveAccessibleName(/^Ticket,/);
  const names = () => bars(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label").split(",")[0]));
  await expect.poll(names).toEqual(["First", "Second", "Later"]);

  // Move Second up: it stays there after a reload.
  await timeline(page).getByRole("button", { name: /^Second,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(names).toEqual(["Second", "First", "Later"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator(".toolbar-status")).toContainText("Already first of the classwork starting on day 1.");
  const saved = () =>
    page.evaluate(async () => {
      const all = await (await import("/src/data/classwork.js")).listAllItems();
      const row = (title) => all.find((i) => i.title === title).row;
      return row("Second") < row("First");
    });
  await expect.poll(saved).toBe(true); // saved before reloading
  await page.reload();
  await expect.poll(names).toEqual(["Second", "First", "Later"]);

  // Only classwork starting the same day changes places.
  await timeline(page).getByRole("button", { name: /^Later,/ }).click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator(".toolbar-status")).toContainText("Nothing else starts on day 2");
});

test("standards and targets on the cover; classwork picks from the folder's", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Fractions");
  await showGradeMenus(page);
  await page.locator("#u-grade").selectOption({ label: "3rd grade" });
  await openGoalsFromCover(page);
  await page.locator(".goals-choose").click();
  await expect(page.getByRole("dialog", { name: "Choose standards" }).locator(".pick-item")).toHaveCount(2); // 3rd grade's
  await page.getByRole("dialog", { name: "Choose standards" }).getByRole("button", { name: "Cancel" }).click();
  await chooseFolderStandards(page, ["T:1.3", "T:2.3"]);

  // A target goes under an objective, which comes from one standard.
  await branch(page, "T:1.3").getByRole("button", { name: "+ Objective for T:1.3" }).click();
  await page.keyboard.type("Compare fractions.");
  await page.keyboard.press("Enter"); // on to its targets
  await expect(newTargetBox(goals(page))).toBeFocused();
  await page.keyboard.type("I can compare fractions.");
  await page.keyboard.press("Enter");
  await expect(targetBoxes(goals(page))).toHaveCount(1);
  await closeWindow(page);

  await addItem(page, "Fraction quiz", { type: "Assessment" });
  await expect(details(page)).toContainText("Covers (from Fractions)");
  await details(page).getByLabel(/T:1\.3/).check();
  await details(page).getByLabel("I can compare fractions.").check();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems())[0].targetIds.length)).toBe(1);
  await page.reload();
  await timeline(page).getByRole("button", { name: /^Fraction quiz,/ }).click();
  await expect(details(page).getByLabel(/T:1\.3/)).toBeChecked();
  await expect(details(page).getByLabel(/T:2\.3/)).not.toBeChecked();
});

test("learning goals tree: standards, objectives under each, targets under each objective", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Fractions");
  await showGradeMenus(page);
  await page.locator("#u-grade").selectOption({ label: "3rd grade" });
  await expect(page.locator(".plans-cover")).toContainText("Start with a standard");
  // O with no standard yet opens the window and says there why it can't.
  await page.keyboard.press("Escape"); // leave the grade
  await page.keyboard.press("o");
  await expect(page.getByRole("dialog", { name: /^Learning goals/ }).getByRole("status")).toContainText("Choose a standard first");
  await chooseFolderStandards(page, ["T:1.3", "T:2.3"]);

  // O adds an objective under the first standard and puts the cursor in it;
  // Enter goes on to its "I can…" box, which stays for the next target.
  await page.keyboard.press("o");
  await expect(objectiveBoxes(branch(page, "T:1.3"))).toHaveCount(1);
  await expect(objectiveBoxes(branch(page, "T:1.3")).first()).toBeFocused();
  await page.keyboard.type("Compare fractions.");
  await page.keyboard.press("Enter");
  await expect(newTargetBox(branch(page, "T:1.3"))).toBeFocused();
  await page.keyboard.type("I can name a fraction.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("I can compare two fractions.");
  await page.keyboard.press("Enter");
  await expect.poll(() => values(targetBoxes(branch(page, "T:1.3")))).toEqual(["I can name a fraction.", "I can compare two fractions."]);
  await expect(newTargetBox(branch(page, "T:1.3"))).toBeFocused();
  await expect(newTargetBox(branch(page, "T:1.3"))).toHaveValue("");

  // O again, from inside T:2.3's tree, adds one there.
  await branch(page, "T:2.3").getByRole("button", { name: "+ Objective for T:2.3" }).focus();
  await page.keyboard.press("o");
  await expect(objectiveBoxes(branch(page, "T:2.3")).first()).toBeFocused();
  await page.keyboard.type("Add fractions.");
  await objectiveBoxes(branch(page, "T:2.3")).first().blur();
  await expect
    .poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].objectives.map((o) => o.text)))
    .toEqual(["Compare fractions.", "Add fractions."]);

  // The cover sums it up; clicking an objective there opens the window on it.
  await closeWindow(page);
  await expect(page.locator(".cover-standard")).toHaveText([/T:1\.3.*Compare fractions\. · 2 learning targets/, /T:2\.3.*Add fractions\. · 0 learning targets/]);
  await page.reload();
  await page.getByRole("button", { name: /^Add fractions\./ }).click();
  await expect(objectiveBoxes(branch(page, "T:2.3")).first()).toBeFocused();
  await expect.poll(() => values(objectiveBoxes(branch(page, "T:1.3")))).toEqual(["Compare fractions."]);
  await expect.poll(() => values(targetBoxes(branch(page, "T:1.3")))).toEqual(["I can name a fraction.", "I can compare two fractions."]);
  await expect.poll(() => values(objectiveBoxes(branch(page, "T:2.3")))).toEqual(["Add fractions."]);

  // An objective moves to the next standard with the move key, and back by dragging its handle.
  await objectiveBoxes(branch(page, "T:2.3")).first().focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => values(objectiveBoxes(branch(page, "T:1.3")))).toEqual(["Compare fractions.", "Add fractions."]);
  await expect(objectiveBoxes(branch(page, "T:1.3")).last()).toBeFocused();
  await branch(page, "T:1.3").locator(".goals-objective .goals-handle").last().dragTo(branch(page, "T:2.3").locator(".goals-standard-head"));
  await expect.poll(() => values(objectiveBoxes(branch(page, "T:2.3")))).toEqual(["Add fractions."]);
  await expect.poll(() => values(objectiveBoxes(branch(page, "T:1.3")))).toEqual(["Compare fractions."]);

  // Typing in a target changes its wording in the library.
  await targetBoxes(branch(page, "T:1.3")).first().fill("I can name a unit fraction.");
  await targetBoxes(branch(page, "T:1.3")).first().blur();
  await expect
    .poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listTargets()).map((t) => t.text).sort()))
    .toEqual(["I can compare two fractions.", "I can name a unit fraction."]);

  // Removing an objective asks first; its targets stay in the folder, not
  // under an objective, until one is written for them.
  const t13 = branch(page, "T:1.3");
  await t13.locator(".goals-objective").hover();
  await t13.getByRole("button", { name: "Remove objective" }).click();
  await page.getByRole("dialog", { name: "Remove this objective?" }).getByRole("button", { name: "Remove" }).click();
  await expect(objectiveBoxes(t13)).toHaveCount(0);
  await expect(t13.locator(".goals-loose")).toContainText("not under an objective");
  await expect(targetBoxes(t13)).toHaveCount(2);
  await expect(t13).toContainText("Add an objective for T:1.3 to put it under.");
  // With a new objective, each one is dragged under it by its handle…
  await t13.getByRole("button", { name: "+ Objective for T:1.3" }).click();
  await page.keyboard.type("Name fractions.");
  await objectiveBoxes(t13).first().blur();
  await t13.locator(".goals-loose .goals-handle").first().dragTo(t13.locator(".goals-objective > .goals-row"));
  await expect(t13.locator(".goals-objective textarea[data-target]")).toHaveCount(1);
  await expect(t13.locator(".goals-loose textarea[data-target]")).toHaveCount(1);
  // …or moved with the keyboard: up from the loose list goes under the objective above, at the end.
  const last = await targetBoxes(t13.locator(".goals-loose")).inputValue();
  await targetBoxes(t13.locator(".goals-loose")).focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(t13.locator(".goals-loose")).toHaveCount(0);
  await expect.poll(() => values(targetBoxes(t13.locator(".goals-objective")))).toHaveLength(2);
  await expect(targetBoxes(t13.locator(".goals-objective")).last()).toHaveValue(last);
  await expect(targetBoxes(t13.locator(".goals-objective")).last()).toBeFocused();
  // Up again: first in its list.
  await page.keyboard.press("Alt+ArrowUp");
  await expect(targetBoxes(t13.locator(".goals-objective")).first()).toHaveValue(last);
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].objectives.find((o) => o.text === "Name fractions.").targetIds.length)).toBe(2);

  // Removing a standard asks first, and takes its objectives with it.
  await branch(page, "T:2.3").getByRole("button", { name: "Remove standard T:2.3" }).click();
  await page.getByRole("dialog", { name: "Take T:2.3 off this folder?" }).getByRole("button", { name: "Remove" }).click();
  await expect(goals(page).locator(".goals-standard")).toHaveCount(1);
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].objectives.length)).toBe(1);
});

test("a folder can cover a range of grades; the standards picker starts on the range", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Lines");
  await showGradeMenus(page);
  await page.locator("#u-grade").selectOption({ label: "Kindergarten" });
  await page.locator("#u-grade-to").selectOption({ label: "3rd grade" });
  await openGoalsFromCover(page);
  await expect(page.locator("#u-grade")).toBeHidden(); // leaving the grade puts its text back
  await page.locator(".goals-choose").click();
  const picker = page.getByRole("dialog", { name: "Choose standards" });
  await expect(picker.getByLabel("Grade")).toHaveValue("range");
  await expect(picker.getByLabel("Grade").locator("option:checked")).toHaveText("K–3rd grade");
  await expect(picker.locator(".pick-item")).toHaveCount(3);
  await picker.getByRole("button", { name: "Cancel" }).click();

  await closeWindow(page);
  await expect(page.getByTitle("Change the grade level")).toHaveText("K–3rd grade");

  // A first grade after the last one clears the last one.
  await showGradeMenus(page);
  await page.locator("#u-grade").selectOption({ label: "5th grade" });
  await expect(page.locator("#u-grade-to")).toHaveValue("");
  await page.locator("#u-grade-to").selectOption({ label: "8th grade" });
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0]?.gradeTo)).toBe("8");
  await page.reload();
  await expect(page.getByTitle("Change the grade level")).toHaveText("5th–8th grade");
  await showGradeMenus(page);
  await expect(page.locator("#u-grade-to")).toHaveValue("8");
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  await expect(page.locator(".plans-folder-card")).toContainText("5th–8th grade");
});

test("classwork not in a folder, with its own grade, standards, and question", async ({ page }) => {
  await loadStandards(page);
  await page.goto("/#/classwork");
  await expect(where(page)).toHaveText("All folders");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#i-title")).toBeFocused();
  await page.keyboard.type("Friday warm-up");
  await page.getByLabel(/Question/).fill("What did you make this week?");
  await page.getByLabel("Grade level").selectOption({ label: "Kindergarten" });
  await page.getByRole("button", { name: "Choose standards…" }).click();
  await expect(page.getByRole("dialog").locator(".pick-item")).toHaveText([/T:1\.K/]);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await saved(page);

  await page.reload();
  await expect(page.locator("#i-title")).toHaveValue("Friday warm-up");
  await expect(page.getByLabel(/Question/)).toHaveValue("What did you make this week?");
  // On the shelf it's listed under Not in a folder.
  await page.locator(".plans-path .link-button").first().click(); // the shelf, in the path line
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.getByRole("heading", { name: "Not in a folder" })).toBeVisible();
  await expect(left.locator(".classwork-list")).toContainText("Friday warm-up");
  await expect(page.locator(".plans-loose")).toContainText("Friday warm-up");
});

test("duplicate and delete a folder with its classwork", async ({ page }) => {
  await newFolder(page, "Masks");
  await addItem(page, "Sketch");
  await addItem(page, "Sculpt", { start: 2, days: 3 });
  await page.keyboard.press("Escape"); // let go of the classwork
  await page.keyboard.press("Escape"); // open folder → cover
  await page.getByRole("button", { name: "Duplicate folder" }).click();
  // The copy opens, with its classwork.
  await expect(where(page)).toHaveText(/Masks \(copy\)$/);
  await expect(bars(page)).toHaveCount(2);
  await page.keyboard.press("Escape"); // open folder → cover

  await page.getByRole("button", { name: "Delete folder…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Masks (copy)?" });
  await expect(dialog).toContainText("2 classwork items");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  // Back on the shelf, with the original.
  await expect(page.locator(".plans-folder-card")).toHaveCount(1);
  await expect(page.locator(".plans-folder-card")).toContainText("Masks");
  const count = await page.evaluate(async () => (await import("/src/data/classwork.js")).listUnits().then((u) => u.length));
  expect(count).toBe(1);
});

test("⌫ with a folder open (nothing selected in it) offers to delete the whole folder", async ({ page }) => {
  await newFolder(page, "Masks");
  await addItem(page, "Sketch");
  await page.keyboard.press("Escape"); // let go of the classwork
  await expect(where(page)).toHaveText("All folders ▸ Masks");
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Delete Masks?" });
  await expect(dialog).toContainText("1 classwork item");
  await dialog.getByRole("button", { name: "Delete folder" }).click();
  const count = await page.evaluate(async () => (await import("/src/data/classwork.js")).listUnits().then((u) => u.length));
  expect(count).toBe(0);
});

test("assignments from before folders are converted, nothing lost", async ({ context }) => {
  // A browser that used the app before folders existed (database version 4).
  const old = await context.newPage();
  await old.goto("/src/ui/dom.js");
  await old.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("grading-studio", 4);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore("assignments", { keyPath: "id" });
          store.put({ id: "p1", title: "Coil pots", type: "project", grade: "5", prompt: "", objective: "Build a pot.", standardIds: [], targetIds: [], materials: "Clay", links: "", createdAt: "2026-12-01T00:00:00Z" });
          store.put({ id: "d1", title: "Warm-up", type: "do-now", grade: "5", prompt: "What is clay?", objective: "", standardIds: [], targetIds: [], materials: "", links: "", createdAt: "2026-12-02T00:00:00Z" });
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      }),
  );
  await old.close();

  const page = await context.newPage();
  await page.goto("/#/classwork");
  const left = page.getByRole("complementary", { name: "Plans" });
  await expect(left.locator(".units-list")).toContainText("Coil pots");
  await expect(left.locator(".classwork-list")).toContainText("Warm-up");
  await left.getByRole("button", { name: /Coil pots/ }).click();
  // An objective from before has no standard: it waits under "Not placed yet".
  await expect(page.locator(".plans-cover")).toContainText("Not placed yet");
  await openGoals(page);
  await expect.poll(() => values(objectiveBoxes(page.locator("#u-goals .goals-unplaced")))).toEqual(["Build a pot."]);
  await closeWindow(page);
  await expect(page.locator(".plans-stack")).toHaveAccessibleName(/\(no classwork yet\)/); // the project became the folder itself
  await page.keyboard.press("Escape"); // cover → shelf
  await left.getByRole("button", { name: /Warm-up/ }).click();
  await expect(page.getByLabel(/Question/)).toHaveValue("What is clay?");
});

test("text being typed in the learning goals survives a background save", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Typing");
  await openGoalsFromCover(page);
  await chooseFolderStandards(page, ["T:1.3"]);
  await goals(page).getByRole("button", { name: "+ Objective for T:1.3" }).click();
  await page.keyboard.type("Keep typing.");
  await page.keyboard.press("Enter");
  const input = newTargetBox(goals(page));
  await input.fill("I can keep typ");
  // Something else saves meanwhile (as autosave or another tab would).
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [u] = await c.listUnits();
    await c.saveUnit({ ...u, materials: "Clay" });
  });
  await expect(input).toHaveValue("I can keep typ");
  await input.press("End");
  await page.keyboard.type("ing.");
  await page.keyboard.press("Enter");
  await expect.poll(() => values(targetBoxes(goals(page)))).toEqual(["I can keep typing."]);
  await expect.poll(() => values(objectiveBoxes(goals(page)))).toEqual(["Keep typing."]);
  // And in a target's own box.
  const box = targetBoxes(goals(page)).first();
  await box.click();
  await box.press("End");
  await page.keyboard.type(" Still");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [u] = await c.listUnits();
    await c.saveUnit({ ...u, materials: "Paper" });
  });
  await expect(box).toHaveValue("I can keep typing. Still");
  await expect(box).toBeFocused();
});

test("stepping in and out: shelf, cover, open folder; Close folder; where you were is remembered", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  await addItem(page, "Coil practice", { start: 2, days: 2 });
  await expect(where(page)).toHaveText("All folders ▸ Coil pots ▸ Coil practice");
  // No shelves panel inside a folder (the folder's overview is there instead,
  // hidden to start: folder-overview.spec.js); the right panel shows the classwork.
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeHidden();
  // Esc: let go of the classwork, then close the folder (its cover).
  await page.keyboard.press("Escape");
  await expect(where(page)).toHaveText("All folders ▸ Coil pots");
  await page.keyboard.press("Escape");
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(details(page)).toBeHidden();
  await expect(page.locator(".plans-cover")).toContainText("3 class days · 2 classwork");
  // The classwork sticks out of the cover, and has the keyboard: Enter opens.
  await expect(page.locator(".plans-sheet-title")).toHaveText(["Coil practice", "Intro"]);
  await expect(page.locator(".plans-stack")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(bars(page)).toHaveCount(2);
  // Close folder (the strip at the bottom) goes back to the cover; Esc to the shelf.
  await page.getByRole("button", { name: /^Close folder/ }).click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".plans-folder-card")).toHaveText(/Coil pots/);
  await expect(page.locator(".plans-folder-card")).toBeFocused(); // back where you came from
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeVisible();
  // Where you were is remembered.
  await page.locator(".plans-folder-card").click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/db.js")).getSetting("classworkSelection"))?.level)).toBe("cover");
  await page.reload();
  await expect(page.locator(".plans-cover")).toBeVisible();
  // Typing on the cover changes the folder.
  await openGrasps(page);
  await page.locator("#u-grasps-goal").fill("Building with coils");
  await closeWindow(page);
  await expect(page.locator(".plans-cover")).toContainText("Building with coils");
  await page.getByRole("button", { name: "All folders" }).click();
  await expect(page.locator(".plans-folder-card")).toContainText("Building with coils");
});

test("double-click or Enter edits a chosen target's wording", async ({ page }) => {
  // Classwork not in a folder keeps its targets as chips (each belongs to a standard).
  await loadStandards(page);
  await page.goto("/#/classwork");
  await expect(where(page)).toHaveText("All folders");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#i-title")).toBeFocused();
  await page.keyboard.type("Wording");
  await page.getByLabel("Grade level").selectOption({ label: "Kindergarten" });
  await page.getByRole("button", { name: "Choose standards…" }).click();
  await page.getByRole("dialog", { name: "Choose standards" }).getByLabel(/T:1\.K/).check();
  await page.getByRole("dialog", { name: "Choose standards" }).getByRole("button", { name: "Done" }).click();
  const targets = page.locator("main h4", { hasText: "Learning targets" }).locator("xpath=following-sibling::div[1]");
  await targets.getByLabel(/Write a new target/).fill("I can draw a lnie.");
  await page.keyboard.press("Enter");
  await targets.locator(".chip-main").dblclick();
  const edit = targets.getByLabel(/^Edit target/);
  await expect(edit).toBeFocused();
  await edit.fill("I can draw a line.");
  // A background save mid-edit keeps the box and what's typed in it.
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [i] = await c.listAllItems();
    await c.saveItem({ ...i, materials: "Paper" });
  });
  await expect(edit).toHaveValue("I can draw a line.");
  await expect(edit).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  await expect(targets.locator(".chip-main")).toBeFocused();
  // Enter on a selected target edits it too; Esc keeps the old wording.
  await page.keyboard.press("Enter");
  await targets.getByLabel(/^Edit target/).fill("Something else");
  await page.keyboard.press("Escape");
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listTargets()).map((t) => t.text))).toEqual(["I can draw a line."]);
  await saved(page);
  await page.reload();
  await expect(targets.locator(".chip")).toHaveText([/I can draw a line\./]);
  // Clicking somewhere else lets go of the highlight.
  await targets.locator(".chip-main").click();
  await expect(page.locator(".chip.selected")).toHaveCount(1);
  await page.locator("#i-title").click();
  await expect(page.locator(".chip.selected")).toHaveCount(0);
});

test("Shift+P prints the selected do-now or exit ticket as two slips on a sheet", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Intro");
  // Print slips and Edit rubric show on the toolbar only when they apply.
  await expect(page.locator('[data-action="classwork-print-slips"]')).toBeHidden();
  await page.keyboard.press("Shift+P"); // a lesson: says why not
  await expect(page.locator(".toolbar-status")).toContainText("Printing is for do-nows, exit tickets, Feedback and assessments");
  await details(page).locator("#i-scoring").selectOption("rubric");
  await expect(page.locator('[data-action="classwork-edit-scoring"]')).toBeVisible();
  await details(page).locator("#i-scoring").selectOption("none");
  await expect(page.locator('[data-action="classwork-edit-scoring"]')).toBeHidden();
  await addItem(page, "Ticket", { type: "Exit ticket" });
  await details(page).getByLabel("Question").fill("What is slip?");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML;
    };
  });
  // On the toolbar too.
  await expect(page.locator('[data-action="classwork-print-slips"]')).toBeVisible();
  await page.keyboard.press("Shift+P");
  await expect.poll(() => page.evaluate(() => window.printed ?? "")).toContain("What is slip?");
  const html = await page.evaluate(() => window.printed);
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(1);
  expect((html.match(/class="slip"/g) ?? []).length).toBe(2);
});

test("Room to answer: a do-now or exit ticket prints writing lines or blank space; Undo", async ({ page }) => {
  await newFolder(page, "Coil pots");
  await addItem(page, "Ticket", { type: "Exit ticket" });
  await details(page).getByLabel("Question").fill("Sketch a coil.");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML;
    };
  });
  const room = details(page).getByLabel("Room to answer");
  // How many writing lines the printed sheet has.
  const linesPrinted = async () => {
    await page.evaluate(() => (window.printed = ""));
    await page.keyboard.press("Shift+P");
    await expect.poll(() => page.evaluate(() => window.printed)).toContain("Sketch a coil.");
    return page.evaluate(() => (window.printed.match(/class="slip-line"/g) ?? []).length);
  };
  const stored = () => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems())[0].space ?? "lines");

  await expect(room).toHaveValue("lines");
  expect(await linesPrinted()).toBeGreaterThan(0);

  // Edits within a few seconds share an Undo step: start a new one here.
  await page.evaluate(async () => (await import("/src/data/undo.js")).clearUndo());
  await room.selectOption("blank");
  await expect.poll(stored).toBe("blank");
  await room.blur();
  expect(await linesPrinted()).toBe(0);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(stored).toBe("lines");
  // Undo lets go of classwork that was only just added: select it again.
  await expect(details(page)).toContainText("This folder");
  await checks(page).first().click();
  await expect(room).toHaveValue("lines");

  // Only for do-nows and exit tickets.
  await details(page).getByLabel("Type", { exact: true }).selectOption({ label: "Lesson / work day" });
  await expect(room).toBeHidden();
});

test("clicking off a typed learning target adds it, and the click still works", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Coil pots");
  await openGoalsFromCover(page);
  await chooseFolderStandards(page, ["T:1.3"]);
  await goals(page).getByRole("button", { name: /^\+ Objective/ }).click();
  await page.keyboard.type("Students will plan a pot.");
  await page.keyboard.press("Enter");
  await expect(newTargetBox(goals(page))).toBeFocused();

  // Clicking an empty part of the window.
  await page.keyboard.type("I can sketch an idea.");
  await page.locator(".folder-window-head").click({ position: { x: 2, y: 2 } });
  await expect.poll(() => values(targetBoxes(goals(page)))).toEqual(["I can sketch an idea."]);
  await expect(newTargetBox(goals(page))).toHaveValue("");

  // Clicking a button right after typing: the target is added and the button works.
  await newTargetBox(goals(page)).click();
  await page.keyboard.type("I can roll a coil.");
  await goals(page).getByRole("button", { name: /^\+ Objective/ }).click();
  await expect(objectiveBoxes(goals(page))).toHaveCount(2);
  await expect(objectiveBoxes(goals(page)).nth(1)).toBeFocused();
  await expect.poll(() => values(targetBoxes(goals(page)))).toEqual(["I can sketch an idea.", "I can roll a coil."]);

  // Esc right after typing keeps it too.
  await newTargetBox(goals(page)).first().click();
  await page.keyboard.type("I can join coils.");
  await page.keyboard.press("Escape");
  await expect(page.locator(".cover-standard")).toContainText("3 learning targets");
  const saved = () => page.evaluate(async () => {
    const [u] = await (await import("/src/data/classwork.js")).listUnits();
    return [u.targetIds.length, u.objectives[0].targetIds.length];
  });
  await expect.poll(saved).toEqual([3, 3]);
});

test("Backspace in an empty target or objective removes it; Undo works inside the window", async ({ page }) => {
  await loadStandards(page);
  await newFolder(page, "Coil pots");
  await openGoalsFromCover(page);
  await chooseFolderStandards(page, ["T:1.3"]);
  await page.keyboard.press("Escape");
  await openGoals(page);
  const all = () => values(goals(page).locator("textarea:not(.goals-new)"));
  const library = () => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listTargets()).map((t) => t.text).sort());
  await goals(page).getByRole("button", { name: /^\+ Objective/ }).click();
  await page.keyboard.type("Plan a pot.");
  await page.keyboard.press("Enter");
  for (const text of ["I can sketch.", "I can roll."]) {
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  }
  const full = ["Plan a pot.", "I can sketch.", "I can roll."];
  await expect.poll(all).toEqual(full);

  // Emptying a box keeps it; one more Backspace removes it.
  await targetBoxes(goals(page)).last().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect.poll(all).toEqual(["Plan a pot.", "I can sketch.", ""]);
  await page.keyboard.press("Backspace");
  await expect.poll(all).toEqual(["Plan a pot.", "I can sketch."]);
  await expect(targetBoxes(goals(page)).last()).toBeFocused();
  await expect.poll(library).toEqual(["I can roll.", "I can sketch."]); // whole wording kept
  await page.keyboard.press(undoKey);
  await expect.poll(all).toEqual(full);

  // An objective with targets asks first.
  await objectiveBoxes(goals(page)).first().fill("");
  await page.keyboard.press("Backspace");
  const ask = page.getByRole("dialog", { name: "Remove this objective?" });
  await ask.getByRole("button", { name: "Remove" }).click();
  await expect(objectiveBoxes(goals(page))).toHaveCount(0);
  await page.keyboard.press(undoKey);
  await expect.poll(all).toEqual(full);

  // Each target added is its own step, also with the keyboard back on it.
  await page.keyboard.press(undoKey);
  await expect.poll(all).toEqual(full.slice(0, 2));
  await page.keyboard.press(undoKey);
  await expect.poll(all).toEqual(full.slice(0, 1));
  await expect.poll(library).toEqual([]);

  // Undo stops at what was there when the window opened.
  await closeWindow(page);
  await openGoals(page);
  await page.keyboard.press(undoKey);
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("Nothing more to undo here");
  await expect.poll(all).toEqual(full.slice(0, 1));
});

const newest = (page, title) =>
  page.evaluate(async (title) => (await (await import("/src/data/classwork.js")).listAllItems()).find((x) => x.title === title), title);

test("new classwork asks three quick questions in the right panel, all from the keyboard", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const t = await db.put("targets", { text: "I can pinch an even wall.", standardIds: [] });
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Pinch pots", targetIds: [t.id] });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null, level: "open" });
  });
  await page.reload();
  await expect(page.locator(".plans-open")).toBeVisible();
  const panel = details(page);
  const question = (name) => panel.getByRole("group", { name });

  // Title, Enter; Enter again goes to the questions.
  await page.keyboard.press("i");
  await page.keyboard.type("Wall check");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(question("What type of classwork is it?").getByRole("button", { name: "Lesson / work day" })).toBeFocused();
  await expect(panel).toContainText("1 of 3");
  await expect(panel.locator("#i-notes")).toHaveCount(0); // nothing else yet
  await page.keyboard.press("3"); // Exit ticket
  await expect(question("What does it cover?").getByRole("checkbox")).toBeFocused();
  await expect(panel.getByRole("button", { name: /^Skip/ })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel.getByRole("button", { name: /^Next/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(question("How is it graded?").getByRole("button", { name: "Not graded" })).toBeFocused();

  // Back shows the answer; it can be changed.
  await panel.getByRole("button", { name: "‹ Back" }).click();
  await expect(question("What does it cover?").getByRole("checkbox")).toBeChecked();
  await page.keyboard.press("Enter");
  // The rubric key says what to do first.
  await page.keyboard.press("e");
  await expect(page.locator(".toolbar-status")).toContainText("Finish setting up this classwork first");

  // Left halfway, it carries on at the same question.
  await expect.poll(async () => (await newest(page, "Wall check")).setupStep).toBe("scoring");
  await page.reload();
  await timeline(page).getByRole("button", { name: /^Wall check, Exit ticket/ }).click();
  await expect(question("How is it graded?")).toBeVisible();
  await question("How is it graded?").getByRole("button", { name: "Rubric" }).click();

  // Then everything else, with the keyboard on the classwork.
  await expect(panel.locator("#i-type")).toHaveValue("exit-ticket");
  await expect(panel.locator("#i-scoring")).toHaveValue("rubric");
  await expect(panel.getByLabel("I can pinch an even wall.")).toBeChecked();
  await expect(panel.locator("#i-notes")).toBeVisible();
  await expect(page.locator(':focus[data-id]')).toHaveCount(1);
  await expect.poll(async () => "setupStep" in (await newest(page, "Wall check"))).toBe(false);
  // The rubric starts from the target ticked.
  expect((await newest(page, "Wall check")).scoring.criteria.map((c) => c.name)).toEqual(["I can pinch an even wall."]);
});

test("a folder with no goals asks two questions; several titles in a row can be set up later", async ({ page }) => {
  await newFolder(page, "Masks");
  await page.keyboard.press("i");
  await expect(page.locator("#new-classwork")).toBeFocused();
  for (const title of ["Sketch", "Paint"]) {
    await page.keyboard.type(title);
    await page.keyboard.press("Enter");
    await expect(details(page).locator("#i-title")).toHaveValue(title);
    await expect(page.locator("#new-classwork")).toBeFocused();
  }
  await page.locator(".plans-sheets").getByRole("button", { name: /Sketch/ }).click();
  await expect(details(page)).toContainText("1 of 2");
  await setUpClasswork(page, { type: "Assessment", scoring: "By question" });
  await expect(details(page).locator("#i-scoring")).toHaveValue("questions");
  await expect(details(page).locator(".questions-box")).toBeVisible();
  // Paint still asks. On its full page every field shows, and using one ends the questions.
  await page.locator(".plans-sheets").getByRole("button", { name: /Paint/ }).click();
  await expect(details(page)).toContainText("What type of classwork is it?");
  await details(page).getByRole("button", { name: "Open full page" }).click();
  await page.locator("#i-type").selectOption("project-work");
  await expect.poll(async () => (await newest(page, "Paint")).type).toBe("project-work");
  await page.locator("#i-type").blur();
  await page.keyboard.press("Escape");
  await expect(details(page).locator("#i-type")).toHaveValue("project-work");
});
