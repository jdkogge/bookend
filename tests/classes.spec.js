import { test, expect } from "@playwright/test";

const heading = (page) => page.getByRole("heading", { level: 1 });
const roster = (page) => page.locator(".roster");
const studentPanel = (page) => page.getByRole("complementary", { name: "Student" });

async function addClass(page, name, grade, room = "") {
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Grade level").selectOption({ label: grade });
  if (room) await dialog.getByLabel(/Room or note/).fill(room);
  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(heading(page)).toHaveText(name);
}

// Simulate pasting text into the focused field.
async function paste(page, text) {
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, text);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/#/classes");
  await expect(heading(page)).toHaveText("Classes");
});

test("add a class, then type students one at a time", async ({ page }) => {
  await addClass(page, "3A", "3rd grade", "114");
  await expect(page.getByText("3rd grade · Room 114")).toBeVisible();

  // Focus moved to "Add students"; names with n and s don't trigger shortcuts.
  const input = page.getByLabel(/Add students/);
  await expect(input).toBeFocused();
  for (const name of ["Nia Simmons", "Sam Nguyen"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await expect(input).toBeFocused();
  await expect(roster(page).getByRole("button")).toHaveText(["Nia Simmons", "Sam Nguyen"]);
  await expect(page.getByText("Roster · 2 students")).toBeVisible();
});

test("paste a list: duplicates skipped, extra columns dropped", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit ignores simulated paste data; the parsing is tested in Chromium.");
  await addClass(page, "3A", "3rd grade");
  await page.keyboard.type("Ana Diaz");
  await page.keyboard.press("Enter");
  await paste(page, "Ben Ortiz\t12345\nana diaz\n\nCara Lee  \nBen Ortiz\n");
  await expect(roster(page).getByRole("button")).toHaveText(["Ana Diaz", "Ben Ortiz", "Cara Lee"]);
  await expect(page.getByText("Added 2 students. Skipped 2 already on the roster: ana diaz, Ben Ortiz.")).toBeVisible();
});

test("\"Last, First\" names are turned around", async ({ page }) => {
  await addClass(page, "3A", "3rd grade");
  await page.keyboard.type("Diaz, Ana Maria");
  await page.keyboard.press("Enter");
  await expect(page.getByText('Added 1 student. Turned 1 "Last, First" name into "First Last".')).toBeVisible();
  for (const name of ["Ben Ortiz, Jr.", "Ana Maria Diaz"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  // A suffix after the comma isn't "Last, First"; the same name twice is skipped.
  await expect(page.getByText("Skipped 1 already on the roster: Ana Maria Diaz.")).toBeVisible();
  await expect(roster(page).getByRole("button")).toHaveText(["Ana Maria Diaz", "Ben Ortiz, Jr."]);
});

test("select, move with arrows, rename, and remove students", async ({ page }) => {
  await addClass(page, "3A", "3rd grade");
  for (const name of ["Ana Diaz", "Ben Ortiz", "Cara Lee"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape"); // leave the field so keys work

  await roster(page).getByRole("button", { name: "Ana Diaz" }).click();
  await expect(studentPanel(page)).toContainText("Ana Diaz");
  await page.keyboard.press("ArrowDown");
  await expect(studentPanel(page)).toContainText("Ben Ortiz");
  await expect(roster(page).getByRole("button", { name: "Ben Ortiz" })).toBeFocused();

  await studentPanel(page).getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Benjamin Ortiz");
  await page.getByLabel("Name", { exact: true }).press("Enter");
  await expect(studentPanel(page)).toContainText("Benjamin Ortiz");

  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Remove Benjamin Ortiz?" });
  await dialog.getByRole("button", { name: "Remove student" }).click();
  await expect(roster(page).getByRole("button")).toHaveText(["Ana Diaz", "Cara Lee"]);
  // The next student is selected, ready for the next key press.
  await expect(studentPanel(page)).toContainText("Cara Lee");
});

test("switch classes from the header, keys, and left panel; edit and delete", async ({ page }) => {
  await addClass(page, "3A", "3rd grade");
  await page.keyboard.press("Escape");
  await addClass(page, "K1", "Kindergarten");
  await page.keyboard.press("Escape");

  // Left panel groups by grade, Kindergarten first.
  const left = page.getByRole("complementary", { name: "Classes" });
  await expect(left.getByRole("heading", { level: 3 })).toHaveText(["Kindergarten", "3rd grade"]);

  await left.getByRole("button", { name: "3A" }).click();
  await expect(heading(page)).toHaveText("3A");
  await page.keyboard.press("Shift+ArrowUp");
  await expect(heading(page)).toHaveText("K1");
  await left.getByRole("button", { name: "3A" }).click();
  await expect(heading(page)).toHaveText("3A");

  await page.keyboard.press("e");
  const edit = page.getByRole("dialog", { name: "Edit class" });
  await edit.getByLabel("Name").fill("3B");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(heading(page)).toHaveText("3B");

  await page.keyboard.press("e");
  await edit.getByRole("button", { name: "Delete class…" }).click();
  await page.getByRole("dialog", { name: "Delete 3B?" }).getByRole("button", { name: "Delete class" }).click();
  await expect(heading(page)).toHaveText("K1");
  await expect(left.getByRole("button", { name: /^3B/ })).toHaveCount(0);
});

test("⌫ deletes the open class when no student is selected", async ({ page }) => {
  await addClass(page, "K1", "Kindergarten");
  await page.keyboard.press("Escape");
  await addClass(page, "3A", "3rd grade");
  await page.keyboard.type("Ana Diaz");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const left = page.getByRole("complementary", { name: "Classes" });

  // A student is selected: ⌫ is about the student.
  await roster(page).getByRole("button", { name: "Ana Diaz" }).click();
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("dialog", { name: "Remove Ana Diaz?" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Choosing the class lets go of the student: ⌫ is about the class,
  // whose name shows in the highlight color.
  await left.getByRole("button", { name: "3A" }).click();
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog", { name: "Delete 3A?" });
  await expect(dialog.locator(".accent-text").first()).toHaveText("3A");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Delete class" }).click();
  await expect(heading(page)).toHaveText("K1");
  await expect(left.getByRole("button", { name: /^3A/ })).toHaveCount(0);

  // Undo brings it back with its roster.
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await expect(left.getByRole("button", { name: /^3A/ })).toHaveCount(1);
});

test("classes and the open class are still there after reloading", async ({ page }) => {
  await addClass(page, "3A", "3rd grade");
  await page.keyboard.type("Ana Diaz");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await addClass(page, "4B", "4th grade");
  await page.getByRole("complementary", { name: "Classes" }).getByRole("button", { name: "3A" }).click();
  await expect(heading(page)).toHaveText("3A");
  await page.reload();
  await expect(heading(page)).toHaveText("3A");
  await expect(roster(page).getByRole("button")).toHaveText(["Ana Diaz"]);
});

test("Setup → Appearance can sort the roster by last name", async ({ page }) => {
  await addClass(page, "3A", "3rd grade");
  for (const name of ["Nia Simmons", "Sam Nguyen", "Ortiz, Ben"]) {
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await expect(roster(page).getByRole("button")).toHaveText(["Ben Ortiz", "Nia Simmons", "Sam Nguyen"]); // "Ortiz, Ben" is turned around
  await page.goto("/#/settings/appearance");
  await page.getByRole("region", { name: "Appearance" }).getByLabel("Sort students by").selectOption({ label: "Last name" });
  await page.goto("/#/classes");
  await expect(roster(page).getByRole("button")).toHaveText(["Sam Nguyen", "Ben Ortiz", "Nia Simmons"]);
});
