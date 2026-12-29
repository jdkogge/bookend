import { test, expect } from "@playwright/test";
import { openPage, seedClass, undoKey, closeWindow, catchPrint, printedText } from "./helpers.js";

// A folder's Family slip: its window, choices, translations and printing.

const slip = (page) => page.getByRole("dialog", { name: /^Family slip/ });
const preview = (page) => slip(page).getByRole("region", { name: "Preview" });
const saved = (page) => page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("units"))[0].familySlips?.[0] ?? null);

async function openSlip(page, { languages = [], students = null, picture = false } = {}) {
  await openPage(page, "classwork");
  if (students) await seedClass(page, { name: "5B", grade: "5", students });
  await page.evaluate(
    async ({ languages, picture }) => {
      const w = await import("/src/data/classwork.js");
      const l = await import("/src/data/languages.js");
      const { setSetting } = await import("/src/data/db.js");
      for (const code of languages) await l.addLanguage({ code });
      const unit = await w.createUnit({ title: "Getting around", grade: "5" });
      const canvas = Object.assign(document.createElement("canvas"), { width: 400, height: 300 });
      canvas.getContext("2d").fillRect(0, 0, 400, 300);
      const bytes = await (await new Promise((r) => canvas.toBlob(r))).arrayBuffer();
      const es = (text, from) => ({ text, from });
      if (picture)
        await w.saveUnit({
          ...unit,
          translations: { es: { title: es("Cómo nos movemos", "Getting around") } },
          familySlips: [{ id: "f", making: "We are drawing a map of our neighborhood.", ask: "Which way do you walk to school?", image: { id: "i", bytes, type: "image/png", width: 400, height: 300 }, translations: { es: { making: es("Estamos dibujando un mapa de nuestro barrio.", "We are drawing a map of our neighborhood."), ask: es("¿Por dónde caminas a la escuela?", "Which way do you walk to school?") } } }],
        });
      await setSetting("classworkSelection", { unitId: unit.id, level: "cover" });
    },
    { languages, picture },
  );
  await page.reload();
  await expect(page.locator("#u-title")).toHaveValue("Getting around");
  await page.keyboard.press("Shift+F");
  await expect(slip(page)).toBeVisible();
}

test("write it, choose its parts, undo; opening it alone saves nothing", async ({ page }) => {
  await openSlip(page);
  await expect(preview(page)).toContainText("Getting around");
  await closeWindow(page);
  expect(await saved(page)).toBeNull();
  await page.locator("#cover-family").click();

  const making = slip(page).getByRole("textbox", { name: "What we’re making" });
  await making.fill("We are drawing maps.");
  await expect(preview(page)).toContainText("We are drawing maps.");
  await making.blur();
  await expect.poll(async () => (await saved(page))?.making).toBe("We are drawing maps.");
  await page.keyboard.press(undoKey);
  await expect(making).toHaveValue("");

  // Without anything to send back, the slip is one side.
  for (const name of ["We talked about this work", "Please contact me", "A skill or tradition to share", "Comment or question"]) await slip(page).getByRole("checkbox", { name }).uncheck();
  await expect(preview(page)).not.toContainText("Family reply");
  // Choices and how to reach the teacher are remembered.
  await slip(page).getByRole("textbox", { name: "How to reach me" }).fill("teacher@school.example");
  await closeWindow(page);
  await page.keyboard.press("Shift+F");
  await expect(slip(page).getByRole("checkbox", { name: "Comment or question" })).not.toBeChecked();
  await expect(preview(page)).toContainText("teacher@school.example");
});

test("two languages, with every part, fits half a page", async ({ page }) => {
  await openSlip(page, { languages: ["es"], picture: true });
  await slip(page).getByLabel("Language").selectOption("es");
  await slip(page).getByRole("checkbox", { name: "Room for a note from me" }).check();
  await expect(preview(page)).toContainText("Estamos dibujando un mapa de nuestro barrio.");
  await expect(preview(page)).toContainText("Lo más difícil fue");
  await expect(slip(page)).not.toContainText("too much for half a page");
  const cut = await preview(page).locator(".family-side").evaluateAll((sides) => sides.some((s) => s.scrollHeight > s.clientHeight + 1));
  expect(cut).toBe(false);
  // Its texts and fixed words are all in the Translations window.
  await slip(page).getByRole("button", { name: /^Translations/ }).click();
  const box = page.getByRole("dialog", { name: /^Translations/ });
  await box.getByLabel("Spanish for: Which way do you walk to school?").fill("¿Qué camino tomas?");
  await box.getByRole("button", { name: "Done" }).click();
  await expect(preview(page)).toContainText("¿Qué camino tomas?");
});

test("too much text says so, and doesn’t print", async ({ page }) => {
  await openSlip(page);
  await catchPrint(page);
  await slip(page).getByRole("textbox", { name: "What we’re making" }).fill("A long description of the work. ".repeat(120));
  await expect(slip(page)).toContainText("too much for half a page");
  await slip(page).getByRole("button", { name: /^Print/ }).click();
  expect(await printedText(page)).toBe("");
});

test("a slip for each student in a class; no names in student view", async ({ page }) => {
  await openSlip(page, { students: ["Ana", "Ben", "Cara"] });
  await catchPrint(page);
  await slip(page).getByLabel("Names").selectOption({ label: "5B" });
  await expect(slip(page)).toContainText("3 slips on 2 sheets.");
  await expect(preview(page)).toContainText("Ana");
  await slip(page).getByRole("button", { name: "Next student" }).click();
  await expect(preview(page)).toContainText("Ben");
  await slip(page).getByRole("button", { name: /^Print/ }).click();
  await expect.poll(() => printedText(page)).toContain("Cara");

  await page.evaluate(() => {
    document.documentElement.dataset.studentView = "on";
    document.dispatchEvent(new CustomEvent("studentviewchange"));
  });
  await expect(preview(page)).not.toContainText("Ben");
  await expect(slip(page).getByLabel("Names")).toBeHidden();
});
