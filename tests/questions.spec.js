import { test, expect } from "@playwright/test";
import { openPage } from "./helpers.js";

// A quiz with a blueprint (Glazing: 2 Apply questions), selected in Plans.
async function openQuiz(page) {
  await openPage(page, "classwork");
  const id = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    const unit = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...unit, title: "Pots" });
    const quiz = await w.createItem({ unitId: unit.id, type: "quiz", title: "Clay quiz" });
    await w.saveItem({ ...quiz, blueprint: { areas: [{ id: "a1", name: "Glazing", targetIds: [], counts: { apply: 2 } }] } });
    await setSetting("classworkSelection", { unitId: unit.id, itemId: quiz.id, level: "open" });
    return quiz.id;
  });
  await page.reload();
  await expect(summary(page)).toContainText("None yet");
  return id;
}
const summary = (page) => page.locator(".questions-box");
const dialog = (page) => page.getByRole("dialog", { name: /^Questions/ });
const saved = (page, id) => page.evaluate(async (id) => (await (await import("/src/data/classwork.js")).getItem(id)).questions ?? [], id);

test("write questions: start one from the blueprint, choices, kinds, points; it's remembered", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await expect(dialog(page).getByRole("button", { name: /Glazing · Apply\s*0 of 2/ })).toBeVisible();
  await dialog(page).getByRole("button", { name: /Glazing · Apply/ }).click();
  await page.keyboard.type("Which glaze is safe for a mug?");
  await dialog(page).getByLabel("Choice A", { exact: true }).fill("Underglaze only");
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByLabel("Choice B", { exact: true })).toBeFocused();
  await page.keyboard.type("Food-safe gloss");
  await expect(dialog(page).getByRole("status")).toHaveText(/No right answer marked/);
  await dialog(page).getByRole("button", { name: "Choice B is right" }).click();
  await expect(dialog(page).getByRole("status")).toHaveText("");
  await dialog(page).getByLabel("Question 1: points").fill("2");
  await expect(dialog(page).getByRole("button", { name: /Glazing · Apply\s*1 of 2/ })).toBeVisible();

  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await dialog(page).getByLabel("Question 2: kind").selectOption("blank");
  await dialog(page).getByLabel("Question 2", { exact: true }).fill("Clay shrinks as it [dries].");
  await expect(dialog(page).locator(".question-key")).toHaveText("Answer: dries");
  await expect(page.locator(".questions-totals")).toHaveText("2 questions · 3 points");

  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("2 questions · 3 points");
  const qs = await saved(page, id);
  expect(qs.map((q) => [q.kind, q.text, q.points, q.areaId, q.level])).toEqual([
    ["choice", "Which glaze is safe for a mug?", 2, "a1", "apply"],
    ["blank", "Clay shrinks as it [dries].", 1, null, null],
  ]);
  expect(qs[0].choices.filter((c) => c.text).map((c) => [c.text, c.right])).toEqual([["Underglaze only", false], ["Food-safe gloss", true]]);
});

// A plain 400×200 picture, made in the page, as a file to pick.
async function picture(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 200;
    const g = canvas.getContext("2d");
    g.fillStyle = "#c96";
    g.fillRect(0, 0, 400, 200);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name: "pot.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}
const addPicture = async (page) => dialog(page).locator("input[type=file]").setInputFiles(await picture(page));

test("a question's image: add it, describe it, size it, remove it", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await page.keyboard.type("What is wrong with this pot?");
  await addPicture(page);
  await expect(dialog(page).getByLabel("Describe the image")).toBeFocused();
  await page.keyboard.type("A pot with a crack");
  await dialog(page).getByLabel("Image size when printed").selectOption("full");
  await expect(dialog(page).getByRole("img", { name: "A pot with a crack" })).toBeVisible();
  await page.keyboard.press("Escape");
  let [q] = await saved(page, id);
  expect([q.image.alt, q.image.size, q.image.width, q.image.height]).toEqual(["A pot with a crack", "full", 400, 200]);
  const bytes = await page.evaluate(async (id) => (await (await import("/src/data/classwork.js")).getItem(id)).questions[0].image.bytes.byteLength, id);
  expect(bytes).toBeGreaterThan(0);
  // A backup keeps the picture: through the file's text and back.
  const restored = await page.evaluate(async (id) => {
    const b = await import("/src/data/backup.js");
    await b.importWorkspace(JSON.parse(JSON.stringify(await b.buildBackup())));
    return (await (await import("/src/data/classwork.js")).getItem(id)).questions[0].image.bytes.byteLength;
  }, id);
  expect(restored).toBe(bytes);

  await page.reload();
  await expect(summary(page)).toContainText("1 question · 1 point");
  await page.keyboard.press("q");
  await expect(dialog(page).getByRole("img", { name: "A pot with a crack" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Delete image" }).click();
  await expect(dialog(page).getByRole("button", { name: "+ Add image…" })).toBeFocused();
  await page.keyboard.press("Escape");
  [q] = await saved(page, id);
  expect(q.image).toBeNull();
});

test("label the image: click to place spots, type answers, 1 point each, word bank", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await page.keyboard.type("Label the parts of the pot.");
  await dialog(page).getByLabel("Question 1: kind").selectOption("label");
  await expect(dialog(page).getByRole("status")).toHaveText(/Add an image/);
  await addPicture(page);
  await expect(dialog(page).getByRole("status")).toHaveText(/Click the image/);

  const image = dialog(page).locator(".label-stage img");
  await image.click({ position: { x: 50, y: 150 } });
  await expect(dialog(page).getByLabel("Label 1", { exact: true })).toBeFocused();
  await page.keyboard.type("foot ring");
  await image.click({ position: { x: 200, y: 20 } });
  await page.keyboard.type("rim");
  await expect(dialog(page).getByLabel("Question 1: points")).toHaveValue("2");
  await dialog(page).getByRole("button", { name: /^Label 1: where it points/ }).press("ArrowRight");
  await image.click({ position: { x: 300, y: 100 } });
  await dialog(page).getByRole("button", { name: "Delete label 3" }).click();
  await expect(dialog(page).getByLabel("Question 1: points")).toHaveValue("2");
  await expect(dialog(page).getByRole("status")).toHaveText("");
  await dialog(page).getByLabel(/Print a word bank/).check();
  await page.keyboard.press("Escape");

  const [q] = await saved(page, id);
  expect(q.points).toBe(2);
  expect(q.wordBank).toBe(true);
  expect(q.labels.map((l) => l.text)).toEqual(["foot ring", "rim"]);
  // Where each spot is, as a share of the picture (the first moved right a little).
  const [a, b] = q.labels;
  expect([a.x, a.y, b.x, b.y].map((n) => Math.round(n * 100))).toEqual([14, 75, 50, 10]);
});

test("print a quiz: student copy with score boxes, the answer key, Spanish under the English", async ({ page }) => {
  const id = await openQuiz(page);
  await page.evaluate(async (id) => {
    const w = await import("/src/data/classwork.js");
    await (await import("/src/data/languages.js")).addLanguage({ code: "es" });
    const quiz = await w.getItem(id);
    const es = (text) => ({ es: { text: { text, from: "x" } } });
    await w.saveItem({
      ...quiz,
      questions: [
        { id: "q1", kind: "choice", text: "Driest clay?", points: 1, translations: es("¿Barro más seco?"), choices: [{ id: "c1", text: "Slip", right: false }, { id: "c2", text: "Bone dry", right: true }] },
        { id: "q2", kind: "true-false", text: "Clay shrinks.", points: 1, answer: true },
        { id: "q3", kind: "matching", text: "Match them.", points: 2, pairs: [{ id: "p1", text: "Kiln", match: "An oven" }, { id: "p2", text: "Glaze", match: "A glassy coat" }], extras: [{ id: "x1", text: "A tool" }] },
        { id: "q4", kind: "blank", text: "Clay must be [wedged].", points: 1 },
        { id: "q5", kind: "short", text: "Why score?", points: 2, lines: 3, sample: "So it sticks." },
      ],
    });
  }, id);
  await page.reload();
  await expect(summary(page)).toContainText("5 questions · 7 points");
  await page.evaluate(() => {
    window.printed = [];
    window.print = () => window.printed.push(document.querySelector(".print-area.quiz-print").outerHTML);
  });
  await page.keyboard.press("Shift+P");
  const ask = page.getByRole("dialog", { name: /^Print · Clay quiz/ });
  await ask.getByLabel("Print", { exact: true }).selectOption("both");
  await ask.getByLabel("Language").selectOption("es");
  await ask.getByRole("button", { name: "Print…" }).click();
  await expect.poll(() => page.evaluate(() => window.printed.length)).toBe(1);
  const html = await page.evaluate(() => window.printed[0]);
  const [student, key] = html.split("Answer key · don’t hand out");
  // Student copy: blanks, score boxes, no answers; Spanish under the English.
  expect(student).toContain("Nombre");
  expect(student).toContain("¿Barro más seco?");
  expect(student).toContain("quiz-score-box");
  expect(student).not.toContain("is-filled");
  expect(student).not.toContain("So it sticks.");
  // The key: answers filled in, the sample answer instead of lines.
  expect(key).toContain("So it sticks.");
  expect(key).toMatch(/is-filled">wedged/);
  expect(key).toMatch(/●<\/span><span class="is-filled">B\./);
  // Matching: the letters on the key agree with the mixed-up answers.
  const letters = await page.evaluate((html) => {
    const box = document.createElement("div");
    box.innerHTML = html;
    const copy = box.querySelectorAll(".quiz-copy")[1];
    const right = [...copy.querySelectorAll(".quiz-match-right li")].map((li) => li.textContent);
    return [...copy.querySelectorAll(".quiz-match-left li")].map((li) => right.find((r) => r.startsWith(li.querySelector(".is-filled").textContent + ".")));
  }, html);
  expect(letters.map((t) => t.slice(2))).toEqual(["An oven", "A glassy coat"]);
  // Remembered for next time.
  expect(await page.evaluate(async () => (await import("/src/data/db.js")).getSetting("quizPrint"))).toEqual({ what: "both", boxes: true });
});

test("print a quiz with no questions says what to do", async ({ page }) => {
  await openQuiz(page);
  await page.keyboard.press("Shift+P");
  await expect(page.locator(".toolbar-status")).toContainText("no questions yet");
});

test("blank space instead of writing lines: chosen, sized, printed without lines", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await dialog(page).getByLabel("Question 1: kind").selectOption("short");
  await dialog(page).getByLabel("Question 1", { exact: true }).fill("Sketch a coil pot.");
  await expect(dialog(page).getByLabel("Writing lines", { exact: true })).toHaveValue("3");
  await dialog(page).getByLabel("Room to answer").selectOption("blank");
  await expect(dialog(page).getByLabel("Room to answer")).toBeFocused();
  const inches = dialog(page).getByLabel("Blank space, inches tall");
  await expect(inches).toHaveValue("3");
  await inches.fill("4.5");
  await page.screenshot({ path: test.info().outputPath("window.png") });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect((await saved(page, id))[0]).toMatchObject({ kind: "short", space: "blank", spaceInches: 4.5, lines: 3 });

  await page.evaluate(() => {
    window.print = () => {
      const area = document.querySelector(".print-area.quiz-print");
      window.printed = { height: area.querySelector(".quiz-space")?.style.height, lines: area.querySelectorAll(".quiz-line").length };
    };
  });
  await page.keyboard.press("Shift+P");
  await page.getByRole("dialog", { name: /^Print · Clay quiz/ }).getByRole("button", { name: "Print…" }).click();
  await expect.poll(() => page.evaluate(() => window.printed)).toEqual({ height: "4.5in", lines: 0 });
});

test("a sketch question: space to draw, no lines, what to look for on the key", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await dialog(page).getByLabel("Question 1: kind").selectOption("sketch");
  await dialog(page).getByLabel("Question 1", { exact: true }).fill("Sketch a coil pot.");
  await expect(dialog(page).getByLabel("Room to answer")).toHaveCount(0);
  const inches = dialog(page).getByLabel("Blank space, inches tall");
  await expect(inches).toHaveValue("3");
  await inches.fill("5");
  await dialog(page).getByLabel(/^Sample answer/).fill("Stacked coils.");
  await page.screenshot({ path: test.info().outputPath("window.png") });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect((await saved(page, id))[0]).toMatchObject({ kind: "sketch", spaceInches: 5, sample: "Stacked coils." });

  await page.evaluate(() => {
    window.print = () => {
      const [student, key] = document.querySelectorAll(".print-area.quiz-print .quiz-copy");
      window.printed = {
        height: student.querySelector(".quiz-space")?.style.height,
        lines: student.querySelectorAll(".quiz-line").length,
        shown: student.textContent.includes("Stacked coils."),
        key: key.textContent.includes("Stacked coils."),
      };
    };
  });
  await page.keyboard.press("Shift+P");
  const ask = page.getByRole("dialog", { name: /^Print · Clay quiz/ });
  await ask.getByLabel("Print", { exact: true }).selectOption("both");
  await ask.getByRole("button", { name: "Print…" }).click();
  await expect.poll(() => page.evaluate(() => window.printed)).toEqual({ height: "5in", lines: 0, shown: false, key: true });
});
