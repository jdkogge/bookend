// The folder's overview in Plans' left panel, to read while making its
// classwork: hidden to start, [ shows it, and a line at the bottom says so.
import { test, expect } from "@playwright/test";
import { openPage } from "./helpers.js";

test.use({ viewport: { width: 1093, height: 520 } }); // a small laptop at 125%

const panel = (page) => page.getByRole("complementary", { name: "Folder overview" });
const body = (page) => page.locator("#left-panel-body");
const hint = (page) => page.locator(".plans-side-hint");

async function seed(page) {
  await openPage(page, "classwork");
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({
      ...u,
      title: "Coil pots",
      grasps: { ...u.grasps, goal: "Clay remembers how it was handled.", audience: "Families at the spring show" },
      objectives: [{ id: "o1", text: "Build a pot from coils", standardIds: [], targetIds: [] }],
    });
    const i = await c.createItem({ unitId: u.id, type: "lesson", startDay: 1, days: 2 });
    await c.saveItem({ ...i, title: "Coil practice" });
  });
  await page.reload();
  await page.locator(".plans-folder-card").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".plans-stack")).toBeFocused();
}

test("the overview starts hidden in an open folder; [ shows it, and the choice is its own", async ({ page }) => {
  await seed(page);
  await expect(page.locator(".side-panel-left")).toBeHidden(); // not on the cover
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect(body(page)).toBeHidden();
  await expect(hint(page)).toBeInViewport();
  await expect(hint(page).locator(".when-hidden")).toHaveText("[ shows the folder’s overview");
  await expect(hint(page).locator(".when-shown")).toBeHidden();

  await page.keyboard.press("[");
  await expect(body(page)).toBeVisible();
  await expect(hint(page).locator(".when-shown")).toBeVisible();
  await expect(body(page)).toContainText("Clay remembers how it was handled.");
  await expect(body(page)).toContainText("Families at the spring show");
  await expect(body(page)).toContainText("Build a pot from coils");
  await expect(body(page).getByText("Student role")).toHaveCount(0); // not written: left out
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Also on a classwork's full page, and after a reload.
  await page.locator(".plans-sheets").getByText("Coil practice", { exact: true }).first().dblclick();
  await expect(page.locator("main")).toContainText("in Coil pots");
  await expect(body(page)).toContainText("Clay remembers");
  await expect(hint(page)).toBeInViewport();
  await page.reload();
  await expect(body(page)).toContainText("Clay remembers");

  // Hidden here, the shelf's own panel still shows.
  await page.keyboard.press("[");
  await expect(body(page)).toBeHidden();
  await page.locator(".plans-path-line").getByRole("button", { name: "All folders" }).click();
  await expect(page.getByRole("complementary", { name: "Plans" })).toBeVisible();
  await expect(body(page)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Shelves" })).toBeVisible();
});

test("words in the overview open their window there, and the panel shows the change", async ({ page }) => {
  await seed(page);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Show left panel" }).click();
  // From the keyboard (Safari doesn't focus a button that's clicked).
  await body(page).getByRole("button", { name: "Not written yet" }).focus(); // Final work
  await page.keyboard.press("Enter");
  const box = page.locator("#u-grasps-product");
  await expect(box).toBeFocused();
  await box.fill("A coil pot with a pattern");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  const words = body(page).getByRole("button", { name: "A coil pot with a pattern" });
  await expect(words).toBeVisible();
  await expect(words).toBeFocused();
  await body(page).getByRole("button", { name: "Build a pot from coils" }).click();
  await expect(page.getByRole("dialog", { name: /Learning goals/ })).toBeVisible();
});

test("the headings and their keys each stay on one line, also in a wide font", async ({ page }) => {
  await seed(page);
  await page.keyboard.press("Enter");
  await expect(hint(page)).toBeVisible();
  await page.keyboard.press("[");
  await expect(body(page)).toBeVisible();
  await page.addStyleTag({ content: ":root, body { --font-body: Helvetica, Arial, sans-serif !important; }" });
  for (const name of ["Overview", "Learning goals"]) {
    const button = body(page).getByRole("button", { name: `Open ${name}` });
    const tops = await button.locator("kbd").evaluateAll((keys) => keys.map((k) => Math.round(k.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    const lines = await body(page).getByRole("heading", { name, exact: true }).evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
    expect(lines).toBe(1);
  }
});

test("a long overview scrolls to its end inside the panel, without scrolling the page", async ({ page }) => {
  await seed(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const [u] = await c.listUnits();
    await c.saveUnit({ ...u, grasps: { ...u.grasps, goal: "Clay remembers how it was handled. ".repeat(40) } });
  });
  await page.keyboard.press("Enter");
  await expect(hint(page)).toBeVisible();
  await page.keyboard.press("[");
  await expect(body(page)).toBeVisible();
  const last = body(page).getByRole("button", { name: "Build a pot from coils" });
  const toEnd = () => body(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
  const fits = () => last.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight);
  await expect.poll(async () => (await toEnd(), fits())).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // Scrolled down, the panel uses the room the header left.
  const before = await body(page).evaluate((el) => el.clientHeight);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => body(page).evaluate((el) => el.clientHeight)).toBeGreaterThan(before);
  await expect.poll(async () => (await toEnd(), fits())).toBe(true);
  // And a smaller window.
  await page.evaluate(() => scrollTo(0, 0));
  await page.setViewportSize({ width: 1093, height: 420 });
  await expect.poll(async () => (await toEnd(), fits())).toBe(true);
});
