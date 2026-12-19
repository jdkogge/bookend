import { test, expect } from "@playwright/test";
import { openPage, undoKey } from "./helpers.js";

// A stand-in for Chrome's on-device translator (or none, like Safari).
const fakeTranslator = (page, on) =>
  page.addInitScript((on) => {
    delete globalThis.Translator;
    if (on)
      globalThis.Translator = {
        availability: async () => "available",
        create: async () => ({ translate: async (t) => `es: ${t}`, destroy() {} }),
      };
  }, on);

// An exit ticket not in a folder, open in Plans, with these languages.
async function openTicket(page, languages) {
  await openPage(page, "classwork");
  const id = await page.evaluate(async (languages) => {
    const w = await import("/src/data/classwork.js");
    const l = await import("/src/data/languages.js");
    const { setSetting } = await import("/src/data/db.js");
    for (const code of languages) await l.addLanguage({ code });
    const t = await w.saveTarget({ text: "I can score clay." });
    const item = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...item, title: "Slip", prompt: "What is slip?", targetIds: [t.id] });
    await setSetting("classworkSelection", { itemId: item.id, level: "open" });
    return item.id;
  }, languages);
  await page.reload();
  await expect(page.locator("#i-prompt")).toHaveValue("What is slip?");
  return id;
}
const saved = (page, id) => page.evaluate(async (id) => (await (await import("/src/data/db.js")).get("assignments", id)).translations?.es?.prompt ?? null, id);
const dialog = (page) => page.getByRole("dialog", { name: /Translations/ });

test("Setup → Languages: add from the list, type another, remove", async ({ page }) => {
  await fakeTranslator(page, false);
  await openPage(page, "settings/languages");
  const section = page.locator("#languages");
  await expect(section).toContainText("No languages yet.");
  await section.getByLabel("Add a language").selectOption({ label: "Spanish" });
  await expect(section.getByRole("listitem")).toContainText(["Spanish"]);
  await section.getByLabel("Add a language").selectOption({ label: "Another language…" });
  await page.getByRole("dialog").getByRole("searchbox").fill("K’iche’");
  await page.keyboard.press("Enter");
  await expect(section.getByRole("listitem")).toContainText(["Spanish", "K’iche’"]);
  await section.getByRole("button", { name: "Remove Spanish" }).click();
  await expect(section.getByRole("listitem")).toHaveCount(1);
});

test("without a language, the shortcut says where to choose one", async ({ page }) => {
  await openTicket(page, []);
  await expect(page.locator("#i-translate")).toHaveCount(0);
  await page.keyboard.press("Shift+L");
  await expect(page.locator(".toolbar-status")).toContainText("Setup → Languages");
});

test("type a translation; it survives edits, flags changed English, and undoes", async ({ page }) => {
  await fakeTranslator(page, false);
  const id = await openTicket(page, ["es", "fr"]);
  await page.locator("#i-translate").click();
  await expect(dialog(page)).toContainText("can’t translate Spanish by itself");
  await expect(dialog(page).getByRole("button", { name: /^Translate/ })).toHaveCount(0);
  await dialog(page).getByLabel("Spanish for: What is slip?").fill("¿Qué es la barbotina?");
  await dialog(page).getByLabel("Language").selectOption("fr");
  await expect(dialog(page).getByLabel("French for: What is slip?")).toHaveValue("");
  await page.keyboard.press("Escape"); // saves too
  await expect.poll(() => saved(page, id)).toEqual({ text: "¿Qué es la barbotina?", from: "What is slip?" });

  // Editing the English afterwards keeps the translation, marked as older.
  await page.locator("#i-prompt").fill("What is slip for?");
  await page.locator("#i-translate").click();
  await dialog(page).getByLabel("Language").selectOption("es");
  await expect(dialog(page)).toContainText("The English has changed. It was: “What is slip?”");
  await dialog(page).getByRole("button", { name: "It’s still right" }).click();
  await expect(dialog(page)).not.toContainText("The English has changed");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect.poll(() => saved(page, id)).toEqual({ text: "¿Qué es la barbotina?", from: "What is slip for?" });

  await expect(page.locator(".toolbar-status")).toContainText("Translations saved.");
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(undoKey);
  await expect.poll(async () => (await saved(page, id)).from).toBe("What is slip?");
});

test("the browser’s translator fills only the empty boxes", async ({ page }) => {
  await fakeTranslator(page, true);
  await openTicket(page, ["es"]);
  await page.locator("#i-translate").click();
  await dialog(page).getByLabel("Spanish for: Slip", { exact: true }).fill("Barbotina");
  await dialog(page).getByRole("button", { name: "Translate empty boxes" }).click();
  await expect(dialog(page).getByLabel("Spanish for: What is slip?")).toHaveValue("es: What is slip?");
  await expect(dialog(page).getByLabel("Spanish for: I can score clay.")).toHaveValue("es: I can score clay.");
  await expect(dialog(page).getByLabel("Spanish for: Slip", { exact: true })).toHaveValue("Barbotina");
});

test("a folder’s objectives and targets keep their translations as the goals change", async ({ page }) => {
  await fakeTranslator(page, false);
  await openPage(page, "classwork");
  const unitId = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    await (await import("/src/data/languages.js")).addLanguage({ code: "es" });
    const t = await w.saveTarget({ text: "I can coil." });
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Pots", targetIds: [t.id], objectives: [{ ...w.newObjective("Students will build."), targetIds: [t.id] }] });
    await setSetting("classworkSelection", { unitId: u.id, level: "cover" });
    return u.id;
  });
  await page.reload();
  await page.locator("#u-translate").click();
  await dialog(page).getByLabel("Spanish for: Students will build.").fill("Van a construir.");
  await dialog(page).getByLabel("Spanish for: I can coil.").fill("Puedo enrollar.");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".toolbar-status")).toContainText("Translations saved.");
  const box = page.locator("#u-goals textarea[data-objective]");
  await box.fill("Students will build pots.");
  await box.blur();
  const read = () => page.evaluate(async (id) => {
    const w = await import("/src/data/classwork.js");
    const o = (await w.getUnit(id)).objectives[0];
    return [o.text, o.translations?.es?.text?.text, (await w.listTargets())[0].translations?.es?.text?.text];
  }, unitId);
  await expect.poll(read).toEqual(["Students will build pots.", "Van a construir.", "Puedo enrollar."]);
});
