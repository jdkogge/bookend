import { test, expect } from "@playwright/test";
import { openPage, undoKey, closeWindow, catchPrint, printedText, openManageStorage } from "./helpers.js";

// A folder's Vocabulary: its window, pictures, translations, the word wall
// and slides; its words on do-now and exit ticket slips, and in a matching
// question.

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
  await openManageStorage(page);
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

// Classwork of this type in the folder, selected on its timeline.
async function openWork(page, type, fields = {}) {
  const id = await page.evaluate(
    async ({ type, fields }) => {
      const w = await import("/src/data/classwork.js");
      const { getAll, setSetting } = await import("/src/data/db.js");
      const [unit] = await getAll("units");
      const item = await w.createItem({ unitId: unit.id, type, title: "Word work" });
      await w.saveItem({ ...item, ...fields });
      await setSetting("classworkSelection", { unitId: unit.id, itemId: item.id, level: "open" });
      return item.id;
    },
    { type, fields },
  );
  await page.reload();
  await expect(page.locator("#i-title")).toHaveValue("Word work");
  return id;
}
const savedItem = (page, id) => page.evaluate(async (id) => (await import("/src/data/classwork.js")).getItem(id), id);
const SIX = [["Route", "The way you go"], ["Map", "A drawing of a place"], ["Bus", "A long car many people ride"], ["Train", "Cars on rails"], ["Bridge", "A road over water"], ["Fare", ""]];

test("a do-now’s Room to answer: up to 5 of the folder’s words, each printed with lines; Undo", async ({ page }) => {
  await openCover(page, SIX);
  const id = await openWork(page, "do-now", { prompt: "What does each word mean?" });
  await catchPrint(page);
  const room = page.getByLabel("Room to answer");
  const picker = page.getByRole("dialog", { name: "Words on the slip" });
  const tick = (name) => picker.getByRole("checkbox", { name: new RegExp(`^${name}`) });
  const done = picker.getByRole("button", { name: "Done" });

  // Cancelling leaves it as it was.
  await room.selectOption({ label: "Vocabulary" });
  await page.keyboard.press("Escape");
  await expect(room).toHaveValue("lines");

  await room.selectOption({ label: "Vocabulary" });
  await done.click();
  await expect(picker.getByRole("alert")).toHaveText("Tick at least one word.");
  for (const [word] of SIX) await tick(word).check();
  await done.click();
  await expect(picker.getByRole("alert")).toContainText("Pick 5 at most");
  for (const word of ["Train", "Bridge", "Fare"]) await tick(word).uncheck();
  await page.evaluate(async () => (await import("/src/data/undo.js")).clearUndo());
  await done.click();
  await expect(room).toHaveValue("vocabulary");
  await expect(page.locator(".answer-words")).toContainText("Route · Map · Bus");
  await expect.poll(async () => (await savedItem(page, id)).wordIds).toEqual(["w0", "w1", "w2"]);

  // The words print, not what they mean (that's the answer).
  await room.blur();
  await page.keyboard.press("Shift+P");
  await expect.poll(() => printedText(page)).toMatch(/What does each word mean\?\s*Route\s*Map\s*Bus/);
  expect(await printedText(page)).not.toContain("The way you go");

  await page.keyboard.press(undoKey);
  await expect.poll(async () => (await savedItem(page, id)).space ?? "lines").toBe("lines");
});

test("a folder with no words says where to add them", async ({ page }) => {
  await openCover(page);
  await openWork(page, "exit-ticket");
  await page.getByLabel("Room to answer").selectOption({ label: "Vocabulary" });
  await expect(page.locator(".toolbar-status")).toContainText("This folder has no vocabulary yet");
  await expect(page.getByLabel("Room to answer")).toHaveValue("lines");
});

test("slips: a corrected word prints corrected, translated; a long one fits; none left prints lines", async ({ page }) => {
  await openCover(page);
  const result = await page.evaluate(async () => {
    const { printSlips, slipFor } = await import("/src/views/parts/slips.js");
    const unit = { id: "u", vocabulary: ["Transcontinental railroad", "Route", "Map", "Bus", "Train"].map((word, i) => ({ id: `w${i}`, word, meaning: "", image: null })) };
    const item = { id: "x", type: "do-now", space: "vocabulary", wordIds: ["w0", "w1", "w2", "w3", "w4"], prompt: "What does each word mean?" };
    const tr = { code: "es", name: "Spanish", of: (r) => (r.word ? `es ${r.word}` : null), word: () => null };
    unit.vocabulary[1].word = "Path";
    window.print = () => {};
    printSlips([slipFor(item, [], unit), slipFor(item, [], { id: "other", vocabulary: [] })], tr);
    const sheet = [...document.querySelectorAll(".print-area.slips-print")].pop();
    sheet.style.cssText = "display: block; position: fixed; left: 0; top: 0; width: 7.7in";
    const [withWords, without] = [...sheet.querySelectorAll(".slip-page")].map((p) => p.firstElementChild);
    return {
      words: [...withWords.querySelectorAll(".slip-word")].map((w) => w.textContent),
      cutOff: withWords.scrollHeight > withWords.clientHeight + 1,
      lines: without.querySelectorAll(".slip-line").length,
    };
  });
  expect(result.words.slice(0, 2)).toEqual(["Transcontinental railroad / es Transcontinental railroad", "Path / es Path"]);
  expect(result.cutOff).toBe(false);
  expect(result.lines).toBeGreaterThan(0);
});

test("an assessment: Add from vocabulary… makes a matching question, a copy of its own", async ({ page }) => {
  await openCover(page, SIX);
  await page.evaluate(async () => {
    const { getAll } = await import("/src/data/db.js");
    const { saveUnit } = await import("/src/data/classwork.js");
    const [unit] = await getAll("units");
    unit.vocabulary[0].translations = { es: { word: { text: "Ruta", from: "Route" }, meaning: { text: "El camino", from: "The way you go" } } };
    await saveUnit(unit);
  });
  const id = await openWork(page, "quiz");
  await page.keyboard.press("q");
  const questions = page.getByRole("dialog", { name: /^Questions/ });
  await questions.getByRole("button", { name: "+ Add from vocabulary…" }).click();
  const picker = page.getByRole("dialog", { name: "Add from vocabulary" });
  await expect(picker).toContainText("Not listed: 1 word with no meaning yet.");
  await expect(picker.getByRole("checkbox")).toHaveCount(5);
  await picker.getByRole("checkbox", { name: /^Route/ }).check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(picker.getByRole("alert")).toHaveText("Tick at least two words to match.");
  await picker.getByRole("checkbox", { name: /^Map/ }).check();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".questions-totals")).toHaveText("1 question · 2 points");
  await expect(questions.getByLabel("Question 1", { exact: true })).toBeFocused();
  await expect(questions.getByLabel("Pair 1, its match")).toHaveValue("The way you go");

  // Changing the vocabulary later leaves the question alone.
  await page.evaluate(async () => {
    const { getAll } = await import("/src/data/db.js");
    const { saveUnit } = await import("/src/data/classwork.js");
    const [unit] = await getAll("units");
    unit.vocabulary[0].word = "Path";
    await saveUnit(unit);
  });
  const [q] = (await savedItem(page, id)).questions;
  expect([q.kind, q.points, q.pairs.map((p) => [p.text, p.match])]).toEqual(["matching", 2, [["Route", "The way you go"], ["Map", "A drawing of a place"]]]);
  expect(q.pairs[0].translations.es).toEqual({ text: { text: "Ruta", from: "Route" }, match: { text: "El camino", from: "The way you go" } });
});
