import { test, expect } from "@playwright/test";

// A first visit: no "welcomeSeen".
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("started")) {
      localStorage.removeItem("welcomeSeen");
      sessionStorage.setItem("started", "1");
    }
  });
});

test("a first visit opens Calendar with the welcome box, which links to About", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^Calendar/);
  const welcome = page.getByRole("dialog", { name: "Welcome to Bookended" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("link", { name: "About Bookended" }).click();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByText("Your data stays with you")).toBeVisible();
  await expect(page.getByText(/Notes like this|-->/)).toHaveCount(0); // notes in the file aren’t shown
  await page.getByRole("button", { name: "Open Bookended" }).click();
  await expect(page).toHaveTitle(/^Calendar/);
  await page.reload();
  await expect(page.locator("dialog[open]")).toHaveCount(0); // the welcome box shows once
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
    await expect(phone).toBeVisible(); // every visit, even after Continue anyway
  });
});

test("About has a AI Disclosure section and downloads the source code as a zip", async ({ page }) => {
  await page.goto("/#/about");
  await expect(page.getByRole("heading", { name: "AI Disclosure" })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download the source code (.zip)" }).click()]);
  expect(download.suggestedFilename()).toBe("bookended-source.zip");
  const fs = await import("node:fs/promises");
  const bytes = await fs.readFile(await download.path());
  const text = bytes.toString("latin1");
  expect(text.startsWith("PK")).toBe(true); // a zip file
  for (const name of ["bookended/HOW-TO-CHANGE-BOOKENDED.md", "bookended/CLAUDE.md", "bookended/LICENSE", "bookended/src/main.js"]) expect(text).toContain(name);
  for (const name of ["CLAUDE.local.md", "bookended/setup/", "node_modules"]) expect(text).not.toContain(name);
});

test("About ends with copyright and license; Licenses shows all three license texts", async ({ page }) => {
  await page.goto("/#/about");
  const credit = page.locator(".about-credit");
  await expect(credit).toContainText("© 2026 Jesse Kogge");
  await expect(credit).toContainText("MIT License");
  await expect(credit).toContainText("Logo by Kadence Brock");
  await credit.getByRole("link", { name: "Licenses" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Licenses" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Bookended" })).toContainText("Copyright (c) 2026 Jesse Kogge");
  await expect(page.getByRole("region", { name: "pdf.js" })).toContainText("Apache License");
  await expect(page.getByRole("region", { name: "idb" })).toContainText("ISC License");
});

test("Contact, on About and Setup, gives the email address to write to or copy", async ({ page, browserName }) => {
  if (browserName === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const path of ["about", "settings"]) {
    await page.goto(`/#/${path}`);
    // A first visit to Setup may bring the welcome box; these pages are tested without it.
    await page.evaluate(() => localStorage.setItem("welcomeSeen", "1"));
    await page.reload();
    await page.getByRole("button", { name: "Contact", exact: true }).click();
    const contact = page.getByRole("dialog", { name: "Contact" });
    await expect(contact).toContainText("hello@bookended.app");
    await expect(contact).toContainText("leave out student names");
    await expect(contact.getByRole("link", { name: "Write an email" })).toHaveAttribute("href", /^mailto:hello@bookended\.app\?/);
    if (browserName === "chromium") {
      await contact.getByRole("button", { name: "Copy the address" }).click();
      await expect(contact.getByRole("button", { name: "Copied ✓" })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("hello@bookended.app");
    }
    await contact.getByRole("button", { name: "Close" }).click();
    await expect(contact).toHaveCount(0);
  }
});
