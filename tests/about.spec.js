import { test, expect } from "@playwright/test";

// A first visit: no "aboutSeen" and no "welcomeSeen".
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("started")) {
      localStorage.removeItem("aboutSeen");
      localStorage.removeItem("welcomeSeen");
      sessionStorage.setItem("started", "1");
    }
  });
});

test("a first visit opens About (from about.md); Open Bookend leads to the welcome box", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Bookend" })).toBeVisible();
  await expect(page.getByText("Your data stays with you")).toBeVisible();
  await expect(page.getByText(/Notes like this|-->/)).toHaveCount(0); // notes in the file aren’t shown
  await page.getByRole("button", { name: "Open Bookend" }).click();
  await expect(page.getByRole("dialog", { name: "Welcome to Bookend" })).toBeVisible();
  await page.getByRole("button", { name: "Look around first" }).click();
  await page.reload();
  await expect(page.locator(".about-page")).toHaveCount(0);
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.locator(".about-page")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName !== "chromium", "isMobile is Chromium-only");

  test("a phone page asks to switch to a computer, with Continue anyway", async ({ page }) => {
    await page.goto("/");
    const phone = page.getByRole("dialog", { name: /works on a laptop or desktop/ });
    await expect(phone).toBeVisible();
    await expect(phone.getByRole("button", { name: "Copy the link" })).toBeVisible();
    await phone.getByRole("button", { name: "Continue anyway" }).click();
    await expect(phone).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".phone-page")).toHaveCount(0);
  });
});

test("About has a Made with AI section and downloads the source code as a zip", async ({ page }) => {
  await page.goto("/#/about");
  await expect(page.getByRole("heading", { name: "Made with AI" })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download the source code (.zip)" }).click()]);
  expect(download.suggestedFilename()).toBe("bookend-source.zip");
  const fs = await import("node:fs/promises");
  const bytes = await fs.readFile(await download.path());
  const text = bytes.toString("latin1");
  expect(text.startsWith("PK")).toBe(true); // a zip file
  for (const name of ["bookend/HOW-TO-CHANGE-BOOKEND.md", "bookend/CLAUDE.md", "bookend/LICENSE", "bookend/src/main.js"]) expect(text).toContain(name);
  for (const name of ["CLAUDE.local.md", "bookend/setup/", "node_modules"]) expect(text).not.toContain(name);
});

test("About ends with copyright and license; Licenses shows all three license texts", async ({ page }) => {
  await page.goto("/#/about");
  const credit = page.locator(".about-credit");
  await expect(credit).toContainText("© 2026 Jesse Kogge");
  await expect(credit).toContainText("MIT License");
  await credit.getByRole("link", { name: "Licenses" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Licenses" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Bookend" })).toContainText("Copyright (c) 2026 Jesse Kogge");
  await expect(page.getByRole("region", { name: "pdf.js" })).toContainText("Apache License");
  await expect(page.getByRole("region", { name: "idb" })).toContainText("ISC License");
});
