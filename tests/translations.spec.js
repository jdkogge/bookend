import { test, expect } from "@playwright/test";
import { openPage, undoKey, openGoals } from "./helpers.js";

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
  await expect(dialog(page).getByRole("button", { name: "Copy the English" })).toBeHidden();
  await dialog(page).getByLabel("Spanish for: Slip", { exact: true }).fill("Barbotina");
  await dialog(page).getByRole("button", { name: "Translate empty boxes" }).click();
  await expect(dialog(page).getByLabel("Spanish for: What is slip?")).toHaveValue("es: What is slip?");
  await expect(dialog(page).getByLabel("Spanish for: I can score clay.")).toHaveValue("es: I can score clay.");
  await expect(dialog(page).getByLabel("Spanish for: Slip", { exact: true })).toHaveValue("Barbotina");
});

test("without a translator: copy the English as a list, paste the translations back", async ({ page }) => {
  await fakeTranslator(page, false);
  await page.addInitScript(() => {
    const clipboard = { writeText: async (t) => void (window.clip = t), readText: async () => window.clip };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  });
  const id = await openTicket(page, ["es"]);
  await page.locator("#i-translate").click();
  const box = (english) => dialog(page).getByLabel(`Spanish for: ${english}`, { exact: true });
  const status = dialog(page).getByRole("status");
  await expect(dialog(page)).toContainText("Chrome on a computer translates most languages with one click");
  await box("Slip").fill("Barbotina");
  await dialog(page).getByRole("button", { name: "Copy the English" }).click();
  await expect(status).toContainText("Copied 2");
  expect(await page.evaluate(() => window.clip)).toBe("[2] What is slip?\n[3] I can score clay.");

  // Not translated yet, or something else copied: says so, fills nothing.
  const paste = dialog(page).getByRole("button", { name: "Paste translations" });
  await paste.click();
  await expect(status).toContainText("still the English");
  await page.evaluate(() => (window.clip = "Hola"));
  await paste.click();
  await expect(status).toContainText("No numbered translations");
  await expect(box("What is slip?")).toHaveValue("");

  // Changed brackets and digits still work; what was typed is kept.
  await page.evaluate(() => (window.clip = "Resultado:\n[1] Otra\n【2】 ¿Qué es\nla barbotina?\n\n[ ٣ ] Puedo marcar."));
  await paste.click();
  await expect(box("Slip")).toHaveValue("Barbotina");
  await expect(box("What is slip?")).toHaveValue("¿Qué es\nla barbotina?");
  await expect(box("I can score clay.")).toHaveValue("Puedo marcar.");
  await expect(status).toContainText("Filled 2. Kept 1");

  // Pasting the list into one box replaces what the last paste filled.
  await box("Slip").evaluate((element) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    event.clipboardData = { getData: () => "[2] ¿Qué es la barbotina?" };
    element.dispatchEvent(event);
  });
  await expect(box("What is slip?")).toHaveValue("¿Qué es la barbotina?");
  await page.keyboard.press("Escape");
  await expect.poll(() => saved(page, id)).toEqual({ text: "¿Qué es la barbotina?", from: "What is slip?" });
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
  await expect(page.getByRole("region", { name: "Learning goals" })).toBeVisible(); // the cover has loaded
  await openGoals(page);
  await page.locator("#u-translate").click();
  await dialog(page).getByLabel("Spanish for: Students will build.").fill("Van a construir.");
  await dialog(page).getByLabel("Spanish for: I can coil.").fill("Puedo enrollar.");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog", { name: /^Learning goals/ }).getByRole("status")).toContainText("Translations saved.");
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

// ── Printing ──

// Two languages chosen; the ticket's question and target are translated.
async function translatedTicket(page) {
  const id = await openTicket(page, ["es", "ar"]);
  await page.evaluate(async (id) => {
    const w = await import("/src/data/classwork.js");
    const t = (await w.listTargets())[0];
    await w.saveTarget({ ...t, translations: { es: { text: { text: "Puedo marcar la arcilla.", from: t.text } } } });
    const item = (await w.listAllItems()).find((i) => i.id === id);
    await w.saveItem({ ...item, translations: { es: { prompt: { text: "¿Qué es la barbotina?", from: "What was slip?" } } } });
  }, id);
  await page.reload();
  await expect(page.locator("#i-prompt")).toHaveValue("What is slip?");
  await page.evaluate(() => {
    window.print = () => (window.printed = [...document.querySelectorAll(".print-area")].pop().outerHTML);
  });
  return id;
}
const printed = (page) => page.evaluate(() => window.printed ?? "");

test("slips print with the translation under the English, and say what isn’t ready", async ({ page }) => {
  await fakeTranslator(page, false);
  await translatedTicket(page);
  await page.keyboard.press("Shift+P");
  const ask = page.getByRole("dialog", { name: "Print slips" });
  await expect(ask.getByLabel("Language")).toHaveValue("");
  await ask.getByLabel("Language").selectOption({ label: "English and Arabic" });
  await expect(ask).toContainText("2 texts have no Arabic yet");
  await ask.getByLabel("Language").selectOption({ label: "English and Spanish" });
  await expect(ask).toContainText("1 translation is older than the English.");
  await expect(ask).not.toContainText("no Spanish yet");
  await ask.getByRole("button", { name: "Print" }).click();
  await expect.poll(() => printed(page)).toContain("¿Qué es la barbotina?");
  const html = await printed(page);
  for (const text of ["What is slip?", "Nombre", "Boleto de salida", "Meta de aprendizaje: Puedo marcar la arcilla.", 'lang="es"']) expect(html).toContain(text);

  // Remembered; English only prints as it always has. Cancel prints nothing.
  await page.keyboard.press("Shift+P");
  await expect(ask.getByLabel("Language")).toHaveValue("es");
  await page.evaluate(() => (window.printed = ""));
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  expect(await printed(page)).toBe("");
  await page.keyboard.press("Shift+P");
  await ask.getByLabel("Language").selectOption("");
  await ask.getByRole("button", { name: "Print" }).click();
  await expect.poll(() => printed(page)).toContain("What is slip?");
  expect(await printed(page)).not.toContain("Nombre");
});

test("a long bilingual slip gets smaller type, so nothing is cut off and lines are left", async ({ page }) => {
  await openPage(page, "classwork");
  const result = await page.evaluate(async () => {
    const { printSlips } = await import("/src/views/parts/slips.js");
    const { loadPrintLanguage } = await import("/src/views/parts/print-language.js");
    await (await import("/src/data/languages.js")).addLanguage({ code: "es" });
    const tr = await loadPrintLanguage("es");
    const long = (n, t) => Array.from({ length: n }, () => t).join(" ");
    const targets = Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, text: `${i} ${long(3, "I can join two coils with slip.")}`, translations: { es: { text: { text: long(3, "Puedo unir dos rollos con barbotina."), from: "" } } } }));
    const item = { id: "x", type: "exit-ticket", title: "", prompt: long(12, "What is slip for?"), translations: { es: { prompt: { text: long(12, "¿Para qué sirve la barbotina?"), from: "" } } } };
    const slips = [
      { kind: "criteria", title: "Pots", named: [], groups: [{ standard: null, targets }] },
      { item, question: item.prompt, targets },
      { item: { ...item, type: "critique" }, question: item.prompt, targets: targets.slice(0, 2) },
      { item: { ...item, prompt: "Why?", translations: {} }, question: "Why?", targets: [] },
    ];
    window.print = () => {};
    printSlips(slips, tr);
    // Lay the sheet out on screen at paper size and look for cut-off text.
    const sheet = [...document.querySelectorAll(".print-area.slips-print")].pop();
    sheet.style.cssText = "display:block;position:fixed;top:0;left:0;width:7.7in";
    return [...sheet.querySelectorAll(".slip-page")].map((p) => ({
      scale: Number(p.style.getPropertyValue("--slip-scale")),
      cut: [...p.children].some((s) => s.scrollHeight > s.clientHeight + 1),
      room: p.lastElementChild.querySelector(":scope > .slip-lines")?.clientHeight ?? null,
    }));
  });
  expect(result.map((r) => r.cut)).toEqual([false, false, false, false]);
  expect(result[0].scale).toBeLessThan(1);
  expect(result[3].scale).toBe(1);
  expect(result[1].room).toBeGreaterThan(90);
});

test("learning goals print in both languages", async ({ page }) => {
  await openPage(page, "classwork");
  const html = await page.evaluate(async () => {
    const g = await import("/src/views/parts/goals-print.js");
    const { loadPrintLanguage } = await import("/src/views/parts/print-language.js");
    await (await import("/src/data/languages.js")).addLanguage({ code: "es" });
    let out = "";
    window.print = () => (out = document.querySelector(".print-area.goals-print").outerHTML);
    const es = (text) => ({ es: { text: { text, from: "" }, title: { text, from: "" } } });
    const unit = { title: "Pots", translations: es("Vasijas"), objectives: [{ text: "Students will build.", translations: es("Van a construir.") }], targetIds: ["t"] };
    g.printGoals(g.goalsFor(unit, { targets: [{ id: "t", text: "I can coil." }] }), await loadPrintLanguage("es"));
    return out;
  });
  for (const text of ["Pots / Vasijas", "Objetivo", "Van a construir.", "I can coil.", "Meta de aprendizaje"]) expect(html).toContain(text);
});

test("printed learning goals: a mark before each point, and a clear gap between points", async ({ page }) => {
  await openPage(page, "classwork");
  const pages = await page.evaluate(async () => {
    const g = await import("/src/views/parts/goals-print.js");
    let html = "";
    window.print = () => (html = document.querySelector(".print-area.goals-print").innerHTML);
    const long = "Students will plan and build a coil pot with even walls, joining each coil so that nothing cracks as it dries.";
    const standards = [1, 2, 3].map((n) => ({ id: `s${n}`, code: `X:${n}`, text: long }));
    const targets = [1, 2, 3].map((n) => ({ id: `t${n}`, text: `I can explain step ${n} of joining two pieces of clay so that they hold together.` }));
    const unit = { title: "Pots", standardIds: ["s1", "s2", "s3"], objectives: [{ text: long }, { text: long }], targetIds: ["t1", "t2", "t3"] };
    g.printGoals(g.goalsFor(unit, { standards, targets }));
    // The same pages, laid out on screen to measure.
    const sheet = document.createElement("div");
    sheet.className = "goals-print";
    sheet.id = "measure";
    sheet.style.cssText = "position:absolute;top:0;left:0;z-index:9999;background:#fff;color:#000";
    sheet.innerHTML = html;
    document.body.append(sheet);
    return [...sheet.querySelectorAll(".goals-page")].map((p) => {
      const items = [...p.querySelectorAll("li")];
      const size = parseFloat(getComputedStyle(p).fontSize);
      return {
        marks: items.map((li) => li.querySelector(".goals-mark").textContent).join(""),
        gap: (items[1].getBoundingClientRect().top - items[0].getBoundingClientRect().bottom) / size,
        title: getComputedStyle(p.querySelector(".goals-label")).fontSize,
        size,
        cut: p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth,
      };
    });
  });
  expect(pages.map((p) => p.marks)).toEqual(["•••", "••", "✓✓✓"]);
  // Titles are one size on every page; the points are as large as fits each page.
  expect(new Set(pages.map((p) => p.title)).size).toBe(1);
  expect(new Set(pages.map((p) => p.size)).size).toBeGreaterThan(1);
  for (const p of pages) {
    expect(p.gap).toBeGreaterThan(0.6);
    expect(p.cut).toBe(false);
  }
});

test("slides: the translation is on the picture, also right-to-left and without spaces", async ({ page }) => {
  await openPage(page, "teach");
  const result = await page.evaluate(async () => {
    const { makeSlide } = await import("/src/views/parts/slides.js");
    const { loadPrintLanguage } = await import("/src/views/parts/print-language.js");
    const l = await import("/src/data/languages.js");
    const out = {};
    for (const [code, text] of [["es", "¿Qué es la barbotina?"], ["ar", "ما هي الطينة السائلة؟"], ["zh", "什么是泥浆？为什么我们在连接两块粘土之前要先刻划并涂上泥浆？".repeat(4)]]) {
      await l.addLanguage({ code });
      const tr = await loadPrintLanguage(code);
      const item = { type: "exit-ticket", title: "Slip", prompt: "What is slip?", translations: { [code]: { prompt: { text, from: "" } } } };
      const s = makeSlide("exit-ticket", { klass: { name: "3A" }, work: [{ item }], units: [], jobs: [] }, "2026-12-03", { extras: {}, tr });
      // Nothing drawn in the margins: no line ran off the picture.
      const ctx = s.canvas.getContext("2d");
      const inked = (x, w) => ctx.getImageData(x, 280, w, 800).data.some((v, i) => i % 4 === 3 && v);
      out[code] = { alt: s.alt, margins: inked(0, 80) || inked(1840, 80), rightHalf: inked(1500, 330) };
    }
    return out;
  });
  expect(result.es.alt).toContain("What is slip? / ¿Qué es la barbotina?");
  expect([result.es.margins, result.ar.margins, result.zh.margins]).toEqual([false, false, false]);
  expect(result.ar.rightHalf).toBe(true);
});

test("words on printed pages: Spanish is ready, and can be changed or emptied", async ({ page }) => {
  await fakeTranslator(page, false);
  await openPage(page, "settings/languages");
  const section = page.locator("#languages");
  await expect(section.getByRole("button", { name: "Words on printed pages…" })).toBeHidden();
  await section.getByLabel("Add a language").selectOption({ label: "Spanish" });
  await section.getByRole("button", { name: "Words on printed pages…" }).click();
  const ticket = dialog(page).getByLabel("Spanish for: Exit ticket");
  await expect(ticket).toHaveValue("Boleto de salida");
  await ticket.fill("Pase de salida");
  await dialog(page).getByLabel("Spanish for: Date").fill("");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  const read = () => page.evaluate(async () => {
    const w = await (await import("/src/data/print-words.js")).printWords("es");
    return [w["Exit ticket"], w.Date, w.Name];
  });
  await expect.poll(read).toEqual(["Pase de salida", "", "Nombre"]);
});
