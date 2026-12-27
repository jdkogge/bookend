import { test, expect } from "@playwright/test";
import { openPage, undoKey, closeWindow, catchPrint, printedText } from "./helpers.js";

// A folder's Vocabulary: its window, pictures, translations, the word wall
// and slides.

const vocab = (page) => page.getByRole("dialog", { name: /^Vocabulary/ });
const printBox = (page) => page.getByRole("dialog", { name: /^Print or slide/ });
const rows = (page) => vocab(page).getByRole("listitem");
const saved = (page) =>
  page.evaluate(async () => {
    const [unit] = await (await import("/src/data/db.js")).getAll("units");
    return (unit.vocabulary ?? []).map((w) => [w.word, w.meaning, Boolean(w.image?.bytes.byteLength)]);
  });

// A folder open at its cover, with these words: [word, meaning, has a picture].
async function openCover(page, words = [], languages = []) {
  await openPage(page, "classwork");
  await page.evaluate(
    async ({ words, languages }) => {
      const w = await import("/src/data/classwork.js");
      const l = await import("/src/data/languages.js");
      const { setSetting } = await import("/src/data/db.js");
      for (const code of languages) await l.addLanguage({ code });
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      canvas.getContext("2d").fillRect(0, 0, 400, 300);
      const bytes = await (await new Promise((r) => canvas.toBlob(r))).arrayBuffer();
      const unit = await w.createUnit({ title: "Getting around", grade: "6" });
      if (words.length)
        await w.saveUnit({ ...unit, vocabulary: words.map(([word, meaning, picture], i) => ({ id: `w${i}`, word, meaning, image: picture ? { id: `i${i}`, bytes, type: "image/png", width: 400, height: 300 } : null })) });
      await setSetting("classworkSelection", { unitId: unit.id, level: "cover" });
    },
    { words, languages },
  );
  await page.reload();
  await expect(page.locator("#u-title")).toHaveValue("Getting around");
}
async function openVocabulary(page) {
  await page.keyboard.press("Shift+V");
  await expect(vocab(page)).toBeVisible();
}

// Paste where the keyboard is: a copied picture (picture: true), text, or both.
const pasteInto = (page, { picture = false, text = "" }) =>
  page.evaluate(
    async ({ picture, text }) => {
      const data = new DataTransfer();
      if (picture) {
        const canvas = document.createElement("canvas");
        canvas.width = 80;
        canvas.height = 60;
        data.items.add(new File([await new Promise((r) => canvas.toBlob(r))], "image.png", { type: "image/png" }));
      }
      if (text) data.setData("text/plain", text);
      // (WebKit ignores the data given to a made-up ClipboardEvent.)
      const event = new Event("paste", { bubbles: true, cancelable: true });
      event.clipboardData = data;
      document.activeElement.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { picture, text },
  );

test("type a list from the keyboard; the cover shows the words; delete and Undo", async ({ page }) => {
  await openCover(page);
  await expect(page.locator(".cover-words")).toContainText("Optional: the words students need");
  await openVocabulary(page);
  for (const text of ["Route", "The way you go", "Map", "A drawing of a place"]) {
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  }
  await expect.poll(() => saved(page)).toEqual([["Route", "The way you go", false], ["Map", "A drawing of a place", false]]);

  await rows(page).first().hover();
  await rows(page).first().getByRole("button", { name: "Delete this word" }).click();
  await expect.poll(() => saved(page)).toEqual([["Map", "A drawing of a place", false]]);
  await page.keyboard.press(undoKey);
  await expect(vocab(page).getByLabel("Word", { exact: true }).first()).toHaveValue("Route");
  await expect.poll(async () => (await saved(page)).length).toBe(2);

  await closeWindow(page);
  await expect(page.locator("#cover-vocabulary")).toHaveText("Route · Map");
  // Not private: it stays in student view, and the words open the window.
  await page.keyboard.press("Shift+X");
  await expect(page.getByRole("button", { name: /Student view/ })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#cover-vocabulary").click();
  await expect(vocab(page)).toBeVisible();
});

test("the shortcut says what to do when no folder is open", async ({ page }) => {
  await openPage(page, "classwork");
  await page.keyboard.press("Shift+V");
  await expect(page.locator(".toolbar-status")).toContainText("Go to a folder’s cover first");
});

test("pictures: paste one or its address anywhere on a row; the picture’s × leaves the word", async ({ page }) => {
  await openCover(page, [["Route", "The way you go"], ["Map", "A drawing of a place"]]);
  await page.route("https://pictures.example/**", (route) => (route.request().url().endsWith("blocked.png") ? route.abort() : route.fulfill({ status: 200, contentType: "image/svg+xml", headers: { "access-control-allow-origin": "*" }, body: "" })));
  await openVocabulary(page);
  const has = async () => (await saved(page)).map((w) => w[2]);

  await rows(page).nth(1).click({ position: { x: 3, y: 2 } }); // beside the boxes
  await expect(rows(page).nth(1).getByLabel("Word", { exact: true })).toBeFocused();
  await pasteInto(page, { picture: true });
  await expect.poll(has).toEqual([false, true]);

  // Text from Word or a spreadsheet brings a picture of itself: still text.
  await rows(page).first().getByLabel("Word", { exact: true }).focus();
  expect(await pasteInto(page, { picture: true, text: "Route" })).toBe(false);
  // A website that says no: what to do instead, and nothing changes.
  await pasteInto(page, { text: "https://pictures.example/blocked.png" });
  await expect(vocab(page).getByRole("status")).toContainText("choose Copy Image");
  expect(await has()).toEqual([false, true]);
  // An address that works (the app's own logo).
  await pasteInto(page, { text: new URL("/src/assets/logo.png", page.url()).href });
  await expect.poll(has).toEqual([true, true]);

  // The picture's × shows on the picture only, and deletes only the picture.
  const remove = rows(page).nth(1).getByRole("button", { name: "Delete the image for Map" });
  await rows(page).nth(1).getByLabel("What it means").hover();
  await expect(remove).toHaveCSS("opacity", "0");
  await rows(page).nth(1).getByRole("button", { name: "Replace the image for Map" }).hover();
  await expect(remove).toHaveCSS("opacity", "1");
  await remove.click();
  await expect.poll(() => saved(page)).toEqual([["Route", "The way you go", true], ["Map", "A drawing of a place", false]]);
  await page.keyboard.press(undoKey);
  await expect.poll(has).toEqual([true, true]);

  // A backup keeps the pictures, and Manage storage lists them.
  await closeWindow(page);
  await page.evaluate(async () => {
    const b = await import("/src/data/backup.js");
    await b.importWorkspace(JSON.parse(JSON.stringify(await b.buildBackup())));
  });
  expect(await has()).toEqual([true, true]);
  await page.keyboard.press("Shift+U");
  const images = page.getByRole("dialog", { name: "Manage storage" }).getByRole("table", { name: /^Vocabulary images/ }).locator("tbody tr");
  await expect(images).toHaveCount(2);
  await images.filter({ hasText: "Getting around · Map" }).getByRole("button", { name: /^Remove/ }).click();
  await page.getByRole("dialog", { name: "Remove this image?" }).getByRole("button", { name: "Remove image" }).click();
  await expect(images).toHaveCount(1);
  expect(await has()).toEqual([true, false]);
});

test("word wall: translated, only the ticked words, with or without meanings; choices remembered", async ({ page }) => {
  await openCover(page, [["Route", "The way you go"], ["Map", "A drawing of a place", true], ["Bus", "A long car many people ride"]], ["es"]);
  await catchPrint(page);
  await openVocabulary(page);
  await vocab(page).getByRole("button", { name: /^Translations/ }).click();
  const translations = page.getByRole("dialog", { name: /^Translations/ });
  await translations.getByLabel("Spanish for: Route").fill("Ruta");
  await translations.getByRole("button", { name: "Done" }).click();
  await expect(translations).toHaveCount(0);

  await vocab(page).getByRole("button", { name: /^Print or slide/ }).click();
  const box = printBox(page);
  await box.getByLabel("Language").selectOption({ label: "English and Spanish" });
  await box.getByLabel("Words on a page").selectOption("1");
  await expect(box.getByRole("status").last()).toHaveText("3 pages");
  await box.getByRole("checkbox", { name: "Bus" }).uncheck();
  await expect(box.getByRole("status").last()).toHaveText("2 pages");
  await box.getByRole("button", { name: "Print", exact: true }).click();
  await expect.poll(() => printedText(page)).toMatch(/Route\s*Ruta\s*The way you go\s*Map\s*A drawing of a place/);
  expect(await printedText(page)).not.toContain("Bus");
  await box.getByRole("checkbox", { name: "Show what they mean" }).uncheck();
  await expect(box.getByRole("region", { name: "Preview" })).not.toContainText("The way you go");

  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await vocab(page).getByRole("button", { name: /^Print or slide/ }).click();
  await expect(printBox(page).getByLabel("Words on a page")).toHaveValue("1");
});

test("slides: a long word never runs into its meaning", async ({ page }) => {
  await openCover(page, [["Transportation", "Ways that people get around in cities", true], ["Bus", "A long car many people ride", true]]);
  await openVocabulary(page);
  // Note where each piece of text is drawn on the slide.
  await page.evaluate(() => {
    window.drawn = [];
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, ...rest) {
      window.drawn.push({ text, from: x, to: x + this.measureText(text).width });
      return draw.call(this, text, x, ...rest);
    };
  });
  await vocab(page).getByRole("button", { name: /^Print or slide/ }).click();
  await printBox(page).getByLabel("Make").selectOption({ label: "Slides" });
  await expect(printBox(page).getByRole("img", { name: /Transportation: Ways that people/ })).toBeVisible();
  const drawn = await page.evaluate(() => window.drawn);
  const word = drawn.find((d) => d.text === "Transportation");
  const meaning = drawn.find((d) => d.text.startsWith("Ways"));
  expect(meaning.from - word.to).toBeGreaterThan(20);
  const saving = page.waitForEvent("download");
  await printBox(page).getByRole("button", { name: "Save" }).last().click();
  expect((await saving).suggestedFilename()).toBe("Vocabulary Getting around.png");
});
