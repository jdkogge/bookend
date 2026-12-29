import { test, expect } from "@playwright/test";

const html = (page) => page.locator("html");
const cssVar = (page, name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
// A background color as [r, g, b] (0-255), whichever notation the browser uses.
const bgOf = async (page, selector) => {
  const text = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const nums = text.match(/[\d.]+/g).map(Number);
  return text.startsWith("color(") ? nums.slice(0, 3).map((x) => Math.round(x * 255)) : nums.slice(0, 3);
};

test.beforeEach(async ({ page }) => {
  await page.goto("/#/settings/appearance");
});

test("font, background, highlight, and panel contrast apply right away and are remembered", async ({ page }) => {
  const section = page.getByRole("region", { name: "Appearance" });
  await section.getByLabel("Font for Bookended").selectOption({ label: "Sans-serif (the system font)" });
  await expect(html(page)).toHaveAttribute("data-font", "sans");
  expect(await cssVar(page, "--font-body")).toContain("system-ui");

  await section.getByLabel("Background").selectOption({ label: "Cool" });
  await expect(html(page)).toHaveAttribute("data-bg", "cool");
  expect(await bgOf(page, "html")).toEqual([243, 245, 248]);

  await section.getByLabel("Highlight color").selectOption({ label: "Green" });
  await expect(html(page)).toHaveAttribute("data-accent", "green");
  expect(await cssVar(page, "--color-accent")).toBe("#285f33");

  await page.goto("/#/calendar"); // a page with side panels
  const subtle = await bgOf(page, ".side-panel");
  await page.goto("/#/settings/appearance");
  await page.getByRole("region", { name: "Appearance" }).getByLabel("Panel contrast").selectOption({ label: "Strong" });
  await page.goto("/#/calendar");
  const strong = await bgOf(page, ".side-panel");
  expect(strong).not.toEqual(subtle);

  await page.reload();
  await expect(html(page)).toHaveAttribute("data-font", "sans");
  await expect(html(page)).toHaveAttribute("data-bg", "cool");
  await expect(html(page)).toHaveAttribute("data-accent", "green");
  await expect(html(page)).toHaveAttribute("data-panels", "strong");
});

test("no panel contrast makes side panels match the page", async ({ page }) => {
  await page.getByRole("region", { name: "Appearance" }).getByLabel("Panel contrast").selectOption({ label: "None (same as the page)" });
  await page.goto("/#/classes");
  expect(await bgOf(page, ".side-panel")).toEqual(await bgOf(page, "html"));
});

test("theme can go back to matching the computer, and defaults reset everything", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const section = page.getByRole("region", { name: "Appearance" });
  await section.getByLabel("Theme").selectOption({ label: "Dark" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await section.getByLabel("Highlight color").selectOption({ label: "Brick" });

  await section.getByRole("button", { name: "Back to the defaults" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "light"); // matches the (light) computer again
  await expect(html(page)).toHaveAttribute("data-accent", "blue");
  await expect(section.getByLabel("Theme")).toHaveValue("system");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "dark"); // follows the computer
});

test("handouts and slides follow Bookended's font until they get their own", async ({ page }) => {
  const section = page.getByRole("region", { name: "Appearance" });
  await section.getByLabel("Font for Bookended").selectOption("sans");
  expect(await cssVar(page, "--font-handouts")).toContain("system-ui");

  await section.getByLabel("Font for handouts and slides").selectOption("comic");
  await page.reload();
  expect(await cssVar(page, "--font-body")).toContain("system-ui");
  expect(await cssVar(page, "--font-handouts")).toContain("Comic Sans MS");

  // Student and family pages use it; the teacher's own printing doesn't.
  const fontOf = (cls) =>
    page.evaluate((c) => {
      const el = document.createElement("div");
      el.className = c;
      document.body.append(el);
      document.body.classList.add("printing");
      const font = getComputedStyle(el).fontFamily;
      document.body.classList.remove("printing");
      el.remove();
      return font;
    }, cls);
  await page.emulateMedia({ media: "print" });
  for (const cls of ["slips-print", "goals-print", "quiz-print", "wall-print"]) expect(await fontOf(`print-area ${cls}`)).toContain("Comic Sans MS");
  for (const cls of ["family-slip", "slips-measure", "goals-measure", "wall-page"]) expect(await fontOf(cls)).toContain("Comic Sans MS");
  for (const cls of ["itinerary-print", "script-print", "notes-log-print"]) expect(await fontOf(`print-area ${cls}`)).toContain("system-ui");
  await page.emulateMedia({ media: null });

  await section.getByRole("button", { name: "Back to the defaults" }).click();
  await expect(section.getByLabel("Font for handouts and slides")).toHaveValue("same");
  expect(await cssVar(page, "--font-handouts")).toContain("Iowan");
});
