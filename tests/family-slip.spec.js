import { test, expect } from "@playwright/test";
import { openPage, seedClass, undoKey, closeWindow, catchPrint, printedText } from "./helpers.js";

// A folder's Family slip: its window, choices, translations and printing.

const slip = (page) => page.getByRole("dialog", { name: /^Family slip/ });
const preview = (page) => slip(page).getByRole("region", { name: "Preview" });
const saved = (page) => page.evaluate(async () => (await (await import("/src/data/db.js")).getAll("units"))[0].familySlips?.[0] ?? null);

async function openSlip(page, { languages = [], students = null, picture = false, grade = "5" } = {}) {
  await openPage(page, "classwork");
  if (students) await seedClass(page, { name: "5B", grade: "5", students });
  await page.evaluate(
    async ({ languages, picture, grade }) => {
      const w = await import("/src/data/classwork.js");
      const l = await import("/src/data/languages.js");
      const { setSetting } = await import("/src/data/db.js");
      for (const code of languages) await l.addLanguage({ code });
      const unit = await w.createUnit({ title: "Getting around", grade });
      const canvas = Object.assign(document.createElement("canvas"), { width: 400, height: 300 });
      canvas.getContext("2d").fillRect(0, 0, 400, 300);
      const bytes = await (await new Promise((r) => canvas.toBlob(r))).arrayBuffer();
      const es = (text, from) => ({ text, from });
      if (picture)
        await w.saveUnit({
          ...unit,
          translations: { es: { title: es("Cómo nos movemos", "Getting around") } },
          familySlips: [{ id: "f", making: "We are drawing a map of our neighborhood.", image: { id: "i", bytes, type: "image/png", width: 400, height: 300 }, translations: { es: { making: es("Estamos dibujando un mapa de nuestro barrio.", "We are drawing a map of our neighborhood.") } } }],
        });
      await setSetting("classworkSelection", { unitId: unit.id, level: "cover" });
    },
    { languages, picture, grade },
  );
  await page.reload();
  await expect(page.locator("#u-title")).toHaveValue("Getting around");
  await page.keyboard.press("Shift+F");
  await expect(slip(page)).toBeVisible();
}

const box = (page, name) => slip(page).getByRole("textbox", { name });

test("write it, leave parts off, undo; opening it alone saves nothing", async ({ page }) => {
  await openSlip(page);
  await expect(preview(page)).toContainText("Getting around");
  await closeWindow(page);
  expect(await saved(page)).toBeNull();
  await page.locator("#cover-family").click();

  await box(page, "Message").fill("We are drawing maps.");
  await expect(preview(page)).toContainText("We are drawing maps.");
  await box(page, "Message").blur();
  await expect.poll(async () => (await saved(page))?.making).toBe("We are drawing maps.");
  await page.keyboard.press(undoKey);
  await expect(box(page, "Message")).toHaveValue("");

  // Any lines the teacher likes; an empty box leaves its part off.
  await box(page, /^Starts of their lines/).fill("My favorite street is\nI wonder");
  await expect(preview(page)).toContainText("I wonder");
  await expect(preview(page)).not.toContainText("I made");
  await box(page, /^Boxes to tick/).fill("");
  await expect(preview(page)).not.toContainText("Cut here");
  await box(page, "How to reach you").fill("teacher@school.example");
  await closeWindow(page);
  // Remembered, for every folder.
  await page.keyboard.press("Shift+F");
  await expect(box(page, /^Starts of their lines/)).toHaveValue("My favorite street is\nI wonder");
  await expect(preview(page)).toContainText("teacher@school.example");
  await expect(preview(page)).not.toContainText("Cut here");
});

test("two languages fit half a page; either can be the larger one", async ({ page }) => {
  await openSlip(page, { languages: ["es"], picture: true });
  await expect(slip(page).getByLabel("Larger, on top")).toBeHidden();
  await slip(page).getByLabel("Language").selectOption("es");
  const messages = preview(page).locator(".family-message");
  await expect(messages).toHaveText([/^Getting around/, /^Cómo nos movemos/]);
  await slip(page).getByLabel("Larger, on top").selectOption({ label: "Spanish" });
  await expect(messages).toHaveText([/^Cómo nos movemos/, /^Getting around/]);
  await expect(preview(page)).toContainText("Lo más difícil fue The hardest part was");
  // (Saved before there was a choice of parts: it has them all.)
  await expect(preview(page)).toContainText("Corte aquí");
  const cut = await preview(page).locator(".family-side").evaluateAll((sides) => sides.some((s) => s.scrollHeight > s.clientHeight + 1));
  expect(cut).toBe(false);

  // A line of the teacher's own can be translated, with the message.
  await box(page, /^Starts of their lines/).fill("I wonder");
  await slip(page).getByRole("button", { name: /^Translations/ }).click();
  const window = page.getByRole("dialog", { name: /^Translations/ });
  await window.getByLabel("Spanish for: I wonder").fill("Me pregunto");
  await window.getByLabel("Spanish for: We are drawing a map of our neighborhood.").fill("Dibujamos un mapa.");
  await window.getByRole("button", { name: "Done" }).click();
  await expect(preview(page)).toContainText("Me pregunto I wonder");
  await expect(preview(page)).toContainText("Dibujamos un mapa.");
});

test("bullets, and success criteria in both languages; outdated Spanish never prints", async ({ page }) => {
  await openSlip(page, { languages: ["es"], picture: true });
  await closeWindow(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const { getAll } = await import("/src/data/db.js");
    const [unit] = await getAll("units");
    await w.saveTarget({ id: "t1", text: "I can draw a map.", standardIds: [], translations: { es: { text: { text: "Puedo dibujar un mapa.", from: "I can draw a map." } } } });
    await w.saveUnit({ ...unit, targetIds: ["t1"] });
  });
  await page.reload();
  await expect(page.locator("#u-title")).toHaveValue("Getting around");
  await page.keyboard.press("Shift+F");
  await slip(page).getByLabel("Language").selectOption("es");
  const bullets = preview(page).locator(".family-bullets li");
  await expect(bullets).toHaveText(["I can draw a map.", "Puedo dibujar un mapa."]);
  await expect(slip(page)).not.toContainText("English only for now");
  // Nothing is cut off once the picture has loaded.
  const last = "teacher@school.example";
  await box(page, "How to reach you").fill(last);
  await expect.poll(() => preview(page).locator("img").evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  await expect(preview(page).locator(".family-contact")).toContainText(last);
  const cut = await preview(page).locator(".family-side").evaluateAll((sides) => sides.some((s) => s.scrollHeight > s.clientHeight + 1));
  expect(cut).toBe(false);

  await box(page, "Message").fill("We are making:\n- a map\n- a key");
  await expect(bullets).toHaveText(["a map", "a key", "I can draw a map.", "Puedo dibujar un mapa."]);
  await expect(preview(page)).not.toContainText("Estamos dibujando");
  await expect(slip(page)).toContainText("English only for now: message.");
  await slip(page).locator("#family-criteria").selectOption({ label: "Not on the slip" });
  await expect(bullets).toHaveText(["a map", "a key"]);
});

test("kindergarten starts with space to draw; the part to send back is each folder’s choice", async ({ page }) => {
  await openSlip(page, { grade: "K" });
  await expect(preview(page)).toContainText("My drawing");
  await expect(preview(page)).not.toContainText("I made");
  await expect(box(page, /^Starts of their lines/)).toBeHidden();
  await expect(preview(page)).toContainText("Cut here");
  await slip(page).getByLabel("Part to send back").selectOption({ label: "No" });
  await expect(preview(page)).not.toContainText("Cut here");
  await expect.poll(async () => (await saved(page))?.reply).toBe(false);
  await page.keyboard.press(undoKey);
  await expect(preview(page)).toContainText("Cut here");
  await slip(page).getByLabel("Student’s part").selectOption({ label: "Lines to write on" });
  await expect(preview(page)).toContainText("I made");
});

test("too much text says so, and doesn’t print", async ({ page }) => {
  await openSlip(page);
  await catchPrint(page);
  await slip(page).getByRole("textbox", { name: "Message" }).fill("A long description of the work. ".repeat(120));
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
  // Safari has 9.56in × 7.2in for a page: taller makes extra blank pages.
  const sheet = await page.evaluate(() => {
    const box = document.createElement("div");
    box.className = "slips-print";
    box.innerHTML = '<div class="slip-page"></div>';
    document.body.append(box);
    const inches = box.firstChild.offsetHeight / 96;
    box.remove();
    return inches;
  });
  expect(sheet).toBeLessThanOrEqual(9.5);

  await page.evaluate(() => {
    document.documentElement.dataset.studentView = "on";
    document.dispatchEvent(new CustomEvent("studentviewchange"));
  });
  await expect(preview(page)).not.toContainText("Ben");
  await expect(slip(page).getByLabel("Names")).toBeHidden();
});

test("each student’s slip in their home language", async ({ page }) => {
  await openSlip(page, { languages: ["es", "pl"], students: ["Ana", "Ben", "Cara"], picture: true });
  await closeWindow(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const [klass] = await c.listClasses();
    const list = await c.listStudents(klass.id);
    const id = (name) => list.find((s) => s.name === name).id;
    await c.saveHomeLanguage([id("Ana")], "es");
    await c.saveHomeLanguage([id("Cara")], "pl");
  });
  await page.locator("#cover-family").click();
  const language = slip(page).getByLabel("Language");
  await expect(language).toHaveValue("");
  await expect(language).not.toContainText("Each student");

  await slip(page).getByLabel("Names").selectOption({ label: "5B" });
  await expect(language).toHaveValue("home");
  await expect(slip(page)).toContainText("Ana · Spanish · 1 of 3");
  await expect(preview(page)).toContainText("Cómo nos movemos");
  await expect(slip(page)).toContainText(/English only for now\. .*Polish: /);
  await slip(page).getByLabel("Larger, on top").selectOption({ label: "Home language" });
  await expect(preview(page).locator(".family-message").first()).toContainText("Cómo nos movemos");
  await slip(page).getByRole("button", { name: "Next student" }).click();
  await expect(slip(page)).toContainText("Ben · English · 2 of 3");
  await expect(preview(page)).not.toContainText("Cómo nos movemos");

  await catchPrint(page);
  await slip(page).getByRole("button", { name: /^Print/ }).click();
  await expect.poll(async () => (await printedText(page)).split("Cómo nos movemos").length - 1).toBe(1);

  // One language for everyone is still a choice; without names, so is the last one.
  await language.selectOption("es");
  await expect(preview(page)).toContainText("Cómo nos movemos");
  await language.selectOption("home");
  await slip(page).getByLabel("Names").selectOption({ label: "Blank lines" });
  await expect(language).toHaveValue("es");
  await slip(page).getByLabel("Names").selectOption({ label: "5B" });
  await expect(language).toHaveValue("home");
  await page.evaluate(() => {
    document.documentElement.dataset.studentView = "on";
    document.dispatchEvent(new CustomEvent("studentviewchange"));
  });
  await expect(language).toHaveValue("es");
});
