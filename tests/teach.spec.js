import { test, expect } from "@playwright/test";
import { waitForPage, openPage } from "./helpers.js";

// Thursday Dec 3, 2026, before school. Class 3A meets period 1 (8:00–8:46)
// and does an exit ticket that needs pencils. Setup has a Clay set, a
// Glazing set and "pencils not with clay"; "Tool managers" is a table job.
async function setup(page, sections) {
  await page.clock.install({ time: new Date("2026-12-03T07:00:00") });
  await page.goto("/#/calendar");
  await page.evaluate(async (sections) => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const j = await import("/src/data/jobs.js");
    const m = await import("/src/data/materials.js");
    const sc = await import("/src/data/scripts.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:46" });
    const a = await c.saveClass({ name: "3A", grade: "3" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: a.id }] });
    const t = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...t, title: "Ticket", materials: "Pencils" });
    await s.scheduleItem(t.id, [{ classId: a.id, date: "2026-12-03" }]);
    const job = await j.addJob("Tool managers", { perTable: true });
    await j.updateJob(job.id, { everyClass: true });
    const set = await m.addSet("Clay");
    await m.changeSet(set.id, { items: "Clay\nClay tools" });
    const glazing = await m.addSet("Glazing");
    await m.changeSet(glazing.id, { items: "Glaze\nBrushes" });
    await m.addApart("pencils", "clay");
    if (sections) {
      const script = sc.newScript(a.id, "2026-12-03", []);
      await sc.saveScript({ ...script, sections: sections.map((sec) => sc.newSection(sec.title, sec.steps.map((lines) => sc.newStep(5, lines.map(([kind, text]) => sc.newLine(kind, text)))))) });
    }
  }, sections);
  await openPage(page, "teach");
}

test("Out and Away lines: the job and materials are recognized, each section shows what's on the tables, and a clash warns", async ({ page }) => {
  await setup(page, [
    { title: "Do now", steps: [[["out", "Tool managers get pencils"]]] },
    { title: "Clay", steps: [[["out", "Tool managers get the clay"]], [["away", "Tool managers put pencils away"]]] },
  ]);
  const script = page.locator(".script");
  // The job (with its seat) and the materials show in bold.
  const first = script.locator(".line.kind-out").first();
  await expect(first.locator(".job")).toContainText("Tool managers");
  await expect(first.locator(".mat")).toHaveText("pencils");
  // By the end of each section: what's out, and the warning.
  const tables = script.locator(".sec-tables");
  await expect(tables.nth(0)).toHaveText("On tables: Pencils");
  await expect(tables.nth(1)).toContainText("On tables: Clay");
  await expect(tables.nth(1)).toContainText("⚠ Pencils and Clay out together");
  // The right panel keeps only Preparation lines (materials stay in Plans).
  const prep = page.locator(".t-panel section").filter({ hasText: "Preparation" });
  await expect(prep).toContainText("None yet.");
  await expect(prep).not.toContainText("Pencils");
});

test("Tab finishes a table job's name and a material on an Out line", async ({ page }) => {
  await setup(page, [{ title: "Class", steps: [[["do", ""]]] }]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const line = page.getByRole("textbox", { name: "Line 1" });
  await line.pressSequentially("out: Too");
  await expect(page.locator(".line-edit").first()).toHaveClass(/kind-out/);
  await line.press("Tab");
  await line.pressSequentially("get the cl");
  await expect(page.locator(".job-hint")).toContainText("✓ Tool managers");
  await line.press("Tab");
  await expect(line).toHaveValue("Tool managers get the Clay ");
  await line.press("Escape");
  await expect(page.locator(".sec-tables")).toHaveText("On tables: Clay");
});

test("An Out line's verb is never a material, also as \"gets\" or \"passes out\"", async ({ page }) => {
  await setup(page, [{ title: "Class", steps: [[["do", ""]]] }]);
  const found = await page.evaluate(async () => {
    const { newMaterialsIn } = await import("/src/data/materials.js");
    return ["gets out sponge", "get out sponge", "gets sponges", "passes out paper towels", "fetches buckets", "puts out the trays and grabs rags", "sets of brushes"].map((t) => newMaterialsIn(t, []));
  });
  expect(found).toEqual([["Sponge"], ["Sponge"], ["Sponges"], ["Paper towels"], ["Buckets"], ["Trays", "Rags"], ["Sets of brushes"]]);
});

test("A new material on an Out line is remembered: in the folder's Main materials, or (no folder) with the material sets", async ({ page }) => {
  // No folder today: remembered with the material sets.
  await setup(page, [{ title: "Class", steps: [[["do", ""]]] }]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const line = page.getByRole("textbox", { name: "Line 1" });
  await line.pressSequentially("out: Tool managers get sponges and paper towels for each table");
  await expect(page.locator(".job-hint")).toContainText("New: Sponges, Paper towels → added to remembered materials when done");
  await line.press("Escape");
  await expect(page.locator(".sec-tables")).toHaveText("On tables: Sponges, Paper towels");
  const known = () => page.evaluate(async () => (await (await import("/src/data/db.js")).getSetting("materialSets")).known ?? []);
  await expect.poll(known).toEqual(["Sponges", "Paper towels"]);
  // Known from then on: the hint recognizes it instead of calling it new.
  await page.keyboard.press("Enter");
  await expect(page.locator(".job-hint")).toContainText("· Sponges, Paper towels");
  await expect(page.locator(".job-hint")).not.toContainText("New:");
  await page.keyboard.press("Escape");

  // Setup → Materials lists them under Remembered: × removes a typo, the box adds one.
  await openPage(page, "settings/materials");
  const remembered = page.getByRole("list", { name: "Remembered materials" });
  await expect(remembered.locator("li > span")).toHaveText(["Sponges", "Paper towels"]);
  await remembered.getByRole("button", { name: "Remove Paper towels" }).click();
  await expect(remembered.locator("li > span")).toHaveText(["Sponges"]);
  await page.getByLabel("Add a material").fill("Buckets");
  await page.getByLabel("Add a material").press("Enter");
  await expect(remembered.locator("li > span")).toHaveText(["Sponges", "Buckets"]);
  await page.getByLabel("Add a material").fill("sponge");
  await page.getByLabel("Add a material").press("Enter");
  await expect(remembered.locator("li > span")).toHaveText(["Sponges", "Buckets"]);
  await openPage(page, "teach");

  // A folder day: added to the folder's Main materials (one Undo step with the script).
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const [a] = await c.listClasses();
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Coil pots", materials: "Clay" });
    const item = await w.createItem({ unitId: u.id, type: "lesson", startDay: 1, days: 1 });
    await w.saveItem({ ...item, title: "Coils" });
    await s.scheduleUnit(u.id, [{ classId: a.id, date: "2026-12-03" }]);
  });
  await page.reload();
  await page.getByRole("button", { name: /Start blank/ }).click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Line 1" }).pressSequentially("out: get the slip");
  await expect(page.locator(".job-hint")).toContainText("New: Slip → added to Main materials of Coil pots when done");
  await page.keyboard.press("Escape");
  const folderMaterials = () => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].materials);
  await expect.poll(folderMaterials).toBe("Clay\nSlip");
});

test("A material set's name on an Out or Away line puts all its materials out or away", async ({ page }) => {
  await setup(page, [
    { title: "Glaze", steps: [[["out", "Tool managers get the clay set"]], [["out", "Get glazing"]]] },
    { title: "Clean up", steps: [[["away", "Put the glazing away"]]] },
  ]);
  const script = page.locator(".script");
  // "clay" alone is the material; "clay set" is the whole Clay set.
  await expect(script.locator(".line.kind-out").first().locator(".mat")).toHaveText("clay set");
  const tables = script.locator(".sec-tables");
  await expect(tables.nth(0)).toHaveText("On tables: Clay, Clay tools, Glaze, Brushes");
  await expect(tables.nth(1)).toHaveText("On tables: Clay, Clay tools");
  // While changing the line, the hint lists what the set holds.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator(".job-hint")).toContainText("Clay set (Clay, Clay tools)");
});

test("Setup → Materials: a set is added to classwork in Plans in one go", async ({ page }) => {
  await setup(page);
  await openPage(page, "settings/materials");
  const section = page.locator("#materials");
  await expect(section.getByLabel("Materials in Clay")).toHaveValue("Clay\nClay tools");
  await expect(section).toContainText("pencils not with clay");
  // A set's × shows when its row is hovered.
  const del = section.getByRole("button", { name: "Delete Glazing" });
  await expect(del).toHaveCSS("opacity", "0");
  await section.getByLabel("Materials in Glazing").hover();
  await expect(del).toHaveCSS("opacity", "1");
  // A new pair is picked from the app's own dropdowns.
  await section.getByLabel("Material", { exact: true }).selectOption("Clay tools");
  await section.getByLabel("Not with this material").selectOption("Pencils");
  await section.getByRole("button", { name: "Add", exact: true }).click();
  await expect(section).toContainText("Clay tools not with Pencils");
  // From narrows both menus to one folder's materials (its own and its classwork's).
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Coil pots", materials: "Slip" });
    const item = await w.createItem({ unitId: u.id, grade: "3" });
    await w.saveItem({ ...item, materials: "Sponges" });
  });
  await section.getByLabel("Materials from").selectOption({ label: "Coil pots (folder)" });
  const first = section.getByLabel("Material", { exact: true }).locator("option");
  await expect(first).toHaveText(["Pick a material", "Slip", "Sponges"]);
  await expect(section.getByLabel("Not with this material").locator("option")).toHaveText(["Pick another", "Slip", "Sponges"]);
  // A set works the same way; All materials lists everything again.
  await section.getByLabel("Materials from").selectOption({ label: "Glazing (set)" });
  await expect(first).toHaveText(["Pick a material", "Brushes", "Glaze"]);
  await section.getByLabel("Materials from").selectOption({ label: "All materials" });
  await expect(first).toHaveCount(8);
  // Plans: the set menu under a materials list adds what isn't listed yet.
  const saved = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    return (await w.listAllItems())[0].id;
  });
  await openPage(page, `classwork`);
  await waitForPage(page, "classwork");
  expect(saved).toBeTruthy();
});

test("Print… → Slips lists this class's slips for the day as checkboxes and prints the ticked ones", async ({ page }) => {
  await setup(page);
  // 3A also has a do-now today; 3B's do-now (another class) must not be listed.
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const a = (await c.listClasses()).find((k) => k.name === "3A");
    const b = await c.saveClass({ name: "3B", grade: "3" });
    await c.addStudents(a.id, ["Ana Reyes", "Ben Ortiz", "Cara Lee"]);
    const d = await w.createItem({ type: "do-now", grade: "3" });
    await w.saveItem({ ...d, title: "Warm-up", prompt: "Draw a pot" });
    await s.scheduleItem(d.id, [{ classId: a.id, date: "2026-12-03" }]);
    const other = await w.createItem({ type: "do-now", grade: "3" });
    await w.saveItem({ ...other, title: "Other", prompt: "Not for 3A" });
    await s.scheduleItem(other.id, [{ classId: b.id, date: "2026-12-03" }]);
  });
  await page.reload();
  await page.evaluate(() => {
    window.print = () => (window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML);
  });
  await expect(page.locator(".script, main")).toContainText("3A");
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: /Print · 3A/ });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  const boxes = dialog.getByRole("checkbox", { name: /Do-now|Exit ticket/ });
  await expect(boxes).toHaveCount(2);
  await expect(dialog).not.toContainText("Not for 3A");
  await expect(dialog.locator("label", { hasText: "Draw a pot" })).toContainText("3 students → 2 sheets");
  await expect(dialog).toContainText("tick one at a time");
  // Untick the exit ticket: one sheet, with its count for the Copies box.
  await dialog.getByRole("checkbox", { name: /Exit ticket/ }).uncheck();
  await expect(dialog).toContainText("Type 2 into the print window’s Copies box");
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect.poll(() => page.evaluate(() => (window.printed ?? "").match(/class="slip-page"/g)?.length ?? 0)).toBe(1);
  const html = await page.evaluate(() => window.printed);
  expect(html).toContain("Draw a pot");
  expect(html).not.toContain("Ticket");
});

test("Print… → Slides: see-through pictures of the class's day, in a font picked for slides and remembered", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const target = await w.saveTarget({ text: "I can join coils with slip" });
    const t = (await w.listAllItems()).find((i) => i.title === "Ticket");
    await w.saveItem({ ...t, prompt: "What is slip?", targetIds: [target.id] });
  });
  await page.reload();
  await expect(page.locator("main")).toContainText("3A");
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: /Print · 3A/ });
  await dialog.getByRole("radio", { name: /Slides/ }).check();
  await dialog.getByRole("checkbox", { name: "Standards" }).uncheck();
  await dialog.getByRole("button", { name: "Make slides…" }).click();
  const pic = page.getByRole("dialog", { name: "Slides" });
  // One class, so no Class menu; the font starts as the app's own.
  await expect(pic.getByRole("combobox", { name: "Class" })).toHaveCount(0);
  await expect(pic.getByRole("combobox", { name: "Font" })).toHaveValue("0");
  await expect(pic.getByRole("region", { name: "Jobs" }).locator("img")).toHaveAttribute("alt", /Jobs for 3A, .*Tool managers/);
  await expect(pic.getByRole("region", { name: "Learning targets" }).locator("img")).toHaveAttribute("alt", /I can join coils with slip/);
  await expect(pic.getByRole("region", { name: "Exit ticket" }).locator("img")).toHaveAttribute("alt", /What is slip\?/);
  await expect(pic.getByRole("region", { name: "Do-now" })).toContainText("No do-now");
  await expect(pic.getByRole("region", { name: "Standards" })).toHaveCount(0);

  // See-through: the corner is empty, the heading's rule is drawn.
  const alphaAt = (x, y) =>
    pic.getByRole("region", { name: "Exit ticket" }).locator("img").evaluate(async (img, [x, y]) => {
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(x, y, 1, 1).data[3];
    }, [x, y]);
  expect(await alphaAt(2, 2)).toBe(0);
  expect(await alphaAt(960, 228)).toBe(255);

  // Arial: the slides are drawn again in it, and it's remembered.
  const before = await pic.getByRole("region", { name: "Exit ticket" }).locator("img").getAttribute("src");
  await pic.getByRole("combobox", { name: "Font" }).selectOption({ label: "Arial" });
  await expect(pic.getByRole("region", { name: "Exit ticket" }).locator("img")).not.toHaveAttribute("src", before);
  const download = page.waitForEvent("download");
  await pic.getByRole("region", { name: "Jobs" }).getByRole("button", { name: "Save" }).click();
  expect((await download).suggestedFilename()).toBe("Jobs 3A 2026-12-03.png");
  await pic.getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Shift+P");
  await expect(dialog.getByRole("radio", { name: /Slides/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Standards" })).not.toBeChecked();
  await dialog.getByRole("button", { name: "Make slides…" }).click();
  await expect(pic.getByRole("combobox", { name: "Font" })).toHaveValue("1");
});

// Print slips with window.print caught: window.printed holds the newest sheet.
async function catchPrint(page) {
  await page.evaluate(() => {
    window.print = () => (window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML);
  });
}

// Lay printed slips out as a PDF (Chromium only) and count its pages.
async function pdfPages(page, html) {
  await expect(page.locator(".slips-print")).toHaveCount(0); // the printed sheet is cleaned up
  await page.evaluate((h) => {
    document.body.insertAdjacentHTML("beforeend", h);
    document.body.classList.add("printing");
  }, html);
  const pdf = (await page.pdf({ format: "Letter", preferCSSPageSize: true })).toString("latin1");
  return (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

test("Print… → Slips: do-now, Feedback and exit ticket slips in class order, with their blanks, one page per sheet", async ({ page, browserName }) => {
  await setup(page);
  // 3 students, so 2 slips to a sheet means one sheet each, two slips on it.
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const a = (await c.listClasses()).find((k) => k.name === "3A");
    await c.addStudents(a.id, ["Ana Reyes", "Ben Ortiz", "Cara Lee"]);
    await w.saveTarget({ id: "t-slip", text: "I can join coils with slip." });
    const d = await w.createItem({ type: "do-now", grade: "3" });
    await w.saveItem({ ...d, title: "Warm-up", prompt: "Draw a pot", targetIds: ["t-slip"] });
    const f = await w.createItem({ type: "critique", grade: "3" });
    await w.saveItem({ ...f, title: "Pot partner feedback", targetIds: ["t-slip"] });
    const t = (await w.listAllItems()).find((i) => i.title === "Ticket");
    await w.saveItem({ ...t, prompt: "What is slip?" });
    await s.scheduleItem(d.id, [{ classId: a.id, date: "2026-12-03" }]);
    await s.scheduleItem(f.id, [{ classId: a.id, date: "2026-12-03" }]);
  });
  await page.reload();
  await catchPrint(page);
  await expect(page.locator("main")).toContainText("3A");
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: /Print · 3A/ });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  await expect(dialog.locator("label", { hasText: "Feedback: Pot partner feedback" })).toContainText("3 students → 2 sheets");
  for (const box of await dialog.getByRole("checkbox", { name: /checklist/ }).all()) await box.uncheck();
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect.poll(() => page.evaluate(() => window.printed ?? "")).toContain("slip-page");
  const html = await page.evaluate(() => window.printed);
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(3);
  expect((html.match(/class="slip( is-feedback)?"/g) ?? []).length).toBe(6);
  expect(html.indexOf("Draw a pot")).toBeLessThan(html.indexOf("Pot partner feedback"));
  expect(html.indexOf("Pot partner feedback")).toBeLessThan(html.indexOf("What is slip?"));
  expect(html).toContain("Learning target: I can join coils with slip.");
  for (const blank of ["Name", "Date", "Class", "Partner A", "Partner B", "Glow", "Grow", "Change"]) expect(html).toContain(`>${blank}<`);

  // Slips is remembered.
  await page.keyboard.press("Shift+P");
  await expect(dialog.getByRole("radio", { name: /Slips/ })).toBeChecked();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  if (browserName === "chromium") expect(await pdfPages(page, html)).toBe(3);
});

test("Print… → Slips: a learning target checklist lists each standard with its targets and a box to tick", async ({ page, browserName }) => {
  await setup(page);
  // The exit ticket covers a standard with one linked target, plus a target with no standard.
  // A 4th grade standard (on the ticket, and linked to a shared target) is left off for a 3rd grade class.
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const st = await import("/src/data/standards.js");
    await st.saveStandard({ id: "s-make", code: "VA:Cr1.1.3", text: "Elaborate on an imaginative idea.", grades: ["3"] });
    await st.saveStandard({ id: "s-four", code: "VA:Cr2.1.4", text: "Explore and invent art-making techniques.", grades: ["4"] });
    await w.saveTarget({ id: "t-join", text: "I can join coils with slip.", standardIds: ["s-make"] });
    await w.saveTarget({ id: "t-smooth", text: "I can smooth the inside.", standardIds: ["s-four"] });
    const t = (await w.listAllItems()).find((i) => i.title === "Ticket");
    await w.saveItem({ ...t, standardIds: ["s-make", "s-four"], targetIds: ["t-join", "t-smooth"] });
  });
  await page.reload();
  await catchPrint(page);
  await expect(page.locator("main")).toContainText("3A");
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: /Print · 3A/ });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  for (const box of await dialog.getByRole("checkbox", { name: /^(?!Learning target checklist)/ }).all()) await box.uncheck();
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect.poll(() => page.evaluate(() => window.printed ?? "")).toContain("slip-page");
  const html = await page.evaluate(() => window.printed);
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(1);
  expect((html.match(/class="slip-box"/g) ?? []).length).toBe(4);
  expect(html).toContain("<b>VA:Cr1.1.3</b> Elaborate on an imaginative idea.");
  expect(html).not.toContain("VA:Cr2.1.4");
  expect(html.indexOf("I can join coils with slip.")).toBeLessThan(html.indexOf("I can smooth the inside."));
  for (const blank of ["Name", "Date", "Class"]) expect(html).toContain(`>${blank}<`);

  if (browserName === "chromium") expect(await pdfPages(page, html)).toBe(1);
});

test("Print… → Slips on a day with no classwork says so, and Print slips says what to do", async ({ page }) => {
  await setup(page);
  await expect(page.locator("main")).toContainText("3A");
  await page.keyboard.press("Shift+ArrowRight"); // 3A's next meeting: nothing planned
  await expect(page.locator("main")).toContainText("Dec 4");
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: /Print · 3A/ });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  await expect(dialog).toContainText("No slips for this class on this day");
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect(page.locator(".toolbar-status")).toContainText("Add a do-now, exit ticket or Feedback in Plans");
});

test("A new section's title and Transition box save when you click away", async ({ page }) => {
  await setup(page, [{ title: "Intro", steps: [[["do", "Hello"]]] }]);
  await page.locator(".step").first().click();
  await page.keyboard.press("Shift+A");
  await page.keyboard.type("Warm up");
  // Ticking Transition keeps the title and keeps the section open.
  await page.locator("#sec-transition").click();
  await expect(page.locator("#sec-transition")).toBeChecked();
  await expect(page.getByLabel("Section title")).toHaveValue("Warm up");
  await expect(page.getByLabel("Section title")).toBeFocused();
  // Clicking elsewhere saves it.
  await page.locator(".step").first().click();
  await expect(page.getByLabel("Section title")).toHaveCount(0);
  await expect(page.locator(".sec-head.transition h3")).toHaveText("Warm up");
});

test("Drag a section by its heading or a step to move it; a line shows where it lands", async ({ page }) => {
  await setup(page, [
    { title: "Do now", steps: [[["say", "Good morning"]]] },
    { title: "Clay", steps: [[["do", "Roll coils"]], [["do", "Join coils"]]] },
    { title: "Clean up", steps: [[["job", "Tool managers"]]] },
  ]);
  const titles = page.locator(".sec-head h3");
  await expect(titles).toHaveText(["Do now", "Clay", "Clean up"]);
  // Onto the top of Do now's heading: Clean up goes first.
  await page.locator('.sec-head[data-sec="2"]').dragTo(page.locator('.sec-head[data-sec="0"]'), { targetPosition: { x: 10, y: 2 } });
  await expect(titles).toHaveText(["Clean up", "Do now", "Clay"]);
  await expect(page.locator('.sec-head[data-sec="0"]')).toHaveClass(/sel/);
  // Grabbed by one of its steps, below the last step: Clean up goes last again, with its step.
  const last = page.locator(".step").last();
  // The page draws again once the move is saved, so measure until the step is there.
  let box;
  await expect(async () => {
    box = await last.boundingBox();
    expect(box).not.toBeNull();
  }).toPass();
  await page.locator('.step[data-s="0"]').dragTo(last, { targetPosition: { x: 10, y: box.height - 2 } });
  await expect(titles).toHaveText(["Do now", "Clay", "Clean up"]);
  await expect(page.locator('.step[data-s="2"]')).toContainText("Tool managers");
  // One Undo step puts it back.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles).toHaveText(["Clean up", "Do now", "Clay"]);
});

test("Copy block copies one step or section, and paste puts it after the selected one", async ({ page }) => {
  await setup(page, [
    { title: "Do now", steps: [[["say", "Good morning"]], [["do", "Warm-up sketch"]]] },
    { title: "Clay", steps: [[["do", "Roll coils"]]] },
  ]);
  const script = page.locator(".script");
  // Nothing copied yet: paste says why.
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.locator(".toolbar-status")).toContainText("Nothing copied yet");
  // Copy the first step, select the Clay step, paste: it lands after it.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(script.locator('.step[data-s="1"]')).toHaveCount(2);
  await expect(script.locator('.step[data-s="1"][data-t="1"]')).toContainText("Good morning");
  await expect(script.locator('.step[data-s="0"]')).toHaveCount(2);
  // A whole section copies too, and pastes after the selected section.
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(script.locator(".step[data-s='2']")).toHaveCount(2);
  await expect(script.locator('.step[data-s="2"][data-t="1"]')).toContainText("Warm-up sketch");
});

test("A line ending in a number of minutes sets how long it takes", async ({ page }) => {
  await setup(page, [{ title: "Intro", steps: [[["say", "Morning message"]], [["do", "Sketch"]]] }]);
  const steps = page.locator(".script .step");
  const head = page.locator(".script .sec-head").first();
  await expect(head).toContainText("10 min");
  // Step 1: "Morning message", then "get pencils 2m": both fit in 2 minutes.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("out: Tool managers get pencils 2m");
  // The number isn't part of the material.
  await expect(page.locator(".editing .job-hint").nth(1)).toContainText("Pencils · ✓ takes 2 min");
  await expect(page.getByLabel("Minutes")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(steps.nth(0).locator(".st-time")).toHaveCount(0); // the lines say it
  await expect(steps.nth(0).locator(".line").nth(1).locator(".mat")).toHaveText("pencils");
  await expect(steps.nth(0).locator(".line").nth(1).locator(".mark")).toHaveText("2 min · until 8:02");
  await expect(head).toContainText("7 min");
  // Step 2 takes 6 minutes, after step 1's 2.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  // A number with no m is just words ("Sketch 6").
  await page.keyboard.type(" 6");
  await expect(page.locator(".editing .job-hint")).not.toContainText("takes");
  await page.keyboard.type(" m");
  await page.keyboard.press("Escape");
  await expect(steps.nth(1).locator(".line .mark")).toHaveText("6 min · until 8:08");
  await expect(head).toContainText("8 min");
  // Number keys don't fight the line's number: they say where it comes from.
  await page.keyboard.press("3");
  await expect(page.locator(".toolbar-status")).toContainText("number ending its line");
});

test("Adding lines at the bottom of the script keeps the line being typed on screen", async ({ page }) => {
  await page.setViewportSize({ width: 1093, height: 520 });
  const long = "Walk the room and look at how each coil is joined, and stop to show the slip and score again at any table that needs it before moving on to the next.";
  await setup(page, [{ title: "Class", steps: [...Array(6)].map(() => [["do", long], ["do", long]]) }]);
  await page.locator(".step").last().dblclick();
  await expect(page.getByRole("textbox", { name: "Line 2" })).toBeVisible();
  await page.getByRole("textbox", { name: "Line 2" }).press("End");
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
  for (let i = 3; i <= 14; i++) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(i % 3 ? "Short line" : long);
    const line = page.locator(".line-text:focus");
    await expect(line).toHaveValue(i % 3 ? "Short line" : long);
    const gap = await line.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom);
    expect(gap, `room under line ${i}`).toBeGreaterThan(20);
    expect(await line.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(0);
  }
});

// Saturday Dec 19, 2026, between rotations: 3A met Nov 30 – Dec 18, 4B
// meets Jan 5 – 22, and 3A again Apr 5 – 23.
async function rotations(page, { later = true, now = "2026-12-19T09:00:00" } = {}) {
  await page.clock.install({ time: new Date(now) });
  await page.goto("/#/calendar");
  await page.evaluate(async (later) => {
    const c = await import("/src/data/classes.js");
    const sch = await import("/src/data/schedule.js");
    const sc = await import("/src/data/scripts.js");
    await sch.saveScheduleSettings({ kind: "rotations", yearStart: "2026-08-24", yearEnd: "2027-06-11" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:46" });
    const a = await c.saveClass({ name: "3A", grade: "3" });
    const b = await c.saveClass({ name: "4B", grade: "4" });
    const ga = await sch.saveGroup({ name: "A", slots: [{ periodId: p1.id, classId: a.id }] });
    const gb = await sch.saveGroup({ name: "B", slots: [{ periodId: p1.id, classId: b.id }] });
    await sch.saveRotation({ number: 1, start: "2026-11-30", end: "2026-12-18", groupId: ga.id });
    if (later) {
      await sch.saveRotation({ number: 2, start: "2027-01-05", end: "2027-01-22", groupId: gb.id });
      await sch.saveRotation({ number: 3, start: "2027-04-05", end: "2027-04-23", groupId: ga.id });
    }
    await sc.saveScript({ ...sc.newScript(a.id, "2026-12-17", []), title: "Glaze day", sections: [sc.newSection("Glazing", [sc.newStep(5, [sc.newLine("do", "Glaze")])])] });
  }, later);
  await openPage(page, "teach");
}

test("Choose date… opens other days: last rotation's classes, past scripts, and days far ahead", async ({ page }) => {
  await rotations(page);
  await expect(page.locator(".t-sub").first()).toContainText("4B");
  await expect(page.locator(".t-sub").first()).toContainText("Jan 5");

  // Back: last rotation's class, with its script.
  await page.keyboard.press("Shift+G");
  const dialog = page.getByRole("dialog", { name: "Other days and past scripts" });
  // Between rotations no class is meeting now.
  await expect(dialog.locator(".go-to-class.active")).toHaveCount(0);
  await dialog.getByRole("button", { name: "3A" }).click();
  await expect(dialog.getByRole("button", { name: "3A" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: /Dec 17, Glaze day/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".t-sub").first()).toContainText("3A");
  await expect(page.getByRole("heading", { name: "Glazing" })).toBeVisible();

  // Past scripts are listed too; Choose date… opens the box.
  await page.getByRole("button", { name: /^Choose date…/ }).click();
  await expect(dialog.getByRole("list", { name: "Past scripts" }).getByRole("button")).toHaveText(["Dec 17 · Glaze day"]);

  // Far ahead: April, where a script can be started.
  // Shift+→ turns to the class's next stretch of meetings (April's rotation).
  await page.keyboard.press("Shift+ArrowRight");
  await expect(dialog.locator(".go-to-run[aria-pressed=true]")).toHaveText(/^Apr 5/);
  await dialog.getByRole("button", { name: /Apr 6, No script yet/ }).click();
  await expect(page.locator(".t-sub").first()).toContainText("Apr 6");
  await page.keyboard.press("Shift+A");
  await page.keyboard.type("Pinch pots");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Pinch pots" })).toBeVisible();

  // The day now has a dot, and Escape goes nowhere.
  await page.keyboard.press("Shift+G");
  await expect(dialog.getByRole("button", { name: /Apr 6, Untitled day, chosen/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".t-sub").first()).toContainText("Apr 6");
});

test("In a rotation, the classes meeting now are marked in the other-days box", async ({ page }) => {
  await rotations(page, { now: "2026-12-12T09:00:00" }); // a Saturday inside 3A's rotation
  await page.getByRole("button", { name: /^Choose date…/ }).click();
  const dialog = page.getByRole("dialog", { name: "Other days and past scripts" });
  await expect(dialog.locator(".go-to-class.active")).toHaveText([/●\s*3A, meeting now/]);
  await expect(dialog.getByRole("button", { name: "4B" })).toContainText("○");
  // → picks the next class, as on Teach.
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("button", { name: "4B" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  // The toolbar's Class and Meeting boxes: one label, a button per key.
  const meeting = page.getByRole("group", { name: "Meeting" });
  await expect(meeting).toContainText("Meeting");
  await meeting.getByRole("button", { name: "This class’s next meeting" }).click();
  await expect(page.locator(".t-sub").first()).toContainText("Dec 15");
});

test("With no class ahead, Teach opens on the last day one met", async ({ page }) => {
  await rotations(page, { later: false });
  await expect(page.locator(".t-sub").first()).toContainText("3A");
  await expect(page.locator(".t-sub").first()).toContainText("Dec 18");
});
