import { test, expect } from "@playwright/test";
import { openPage } from "./helpers.js";

// The tab names in the header, left to right.
const tabNames = (page) => page.getByRole("navigation", { name: "Main" }).locator(".tab-label");
const DEFAULT = ["Calendar", "Teach", "Plans", "Students", "Grades", "Data"];

test("drag a tab to move it; the order is remembered", async ({ page }) => {
  await openPage(page, "calendar");
  await expect(tabNames(page)).toHaveText(DEFAULT);
  const nav = page.getByRole("navigation", { name: "Main" });
  // Dropped on the left half of Calendar: Data lands before it.
  await nav.getByRole("link", { name: "Data" }).dragTo(nav.getByRole("link", { name: "Calendar" }), { targetPosition: { x: 2, y: 10 } });
  await expect(tabNames(page)).toHaveText(["Data", "Calendar", "Teach", "Plans", "Students", "Grades"]);
  // The open page keeps its mark.
  await expect(nav.getByRole("link", { name: "Calendar" })).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(tabNames(page)).toHaveText(["Data", "Calendar", "Teach", "Plans", "Students", "Grades"]);
});

test("Setup → Appearance → Page order moves tabs from the keyboard; Back to the defaults resets it", async ({ page }) => {
  await openPage(page, "settings/appearance");
  const appearance = page.getByRole("region", { name: "Appearance" });
  const order = appearance.getByRole("list", { name: "Page order" });
  await expect(order.getByRole("listitem")).toHaveText(DEFAULT.map((name) => new RegExp(name)));
  await expect(order.getByRole("button", { name: "Move Calendar up" })).toBeDisabled();

  // Space on ↑ moves Students up, and the keyboard stays on it.
  await order.getByRole("button", { name: "Move Students up" }).focus();
  await page.keyboard.press("Space");
  await expect(tabNames(page)).toHaveText(["Calendar", "Teach", "Students", "Plans", "Grades", "Data"]);
  await expect(order.getByRole("button", { name: "Move Students up" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(tabNames(page)).toHaveText(["Calendar", "Students", "Teach", "Plans", "Grades", "Data"]);
  // At the top its ↑ turns off, so the keyboard moves to its ↓.
  await page.keyboard.press("Space");
  await expect(tabNames(page)).toHaveText(["Students", "Calendar", "Teach", "Plans", "Grades", "Data"]);
  await expect(order.getByRole("button", { name: "Move Students down" })).toBeFocused();

  await page.reload();
  await expect(tabNames(page)).toHaveText(["Students", "Calendar", "Teach", "Plans", "Grades", "Data"]);
  await appearance.getByRole("button", { name: "Back to the defaults" }).click();
  await expect(tabNames(page)).toHaveText(DEFAULT);
  await expect(order.getByRole("listitem")).toHaveText(DEFAULT.map((name) => new RegExp(name)));
});
