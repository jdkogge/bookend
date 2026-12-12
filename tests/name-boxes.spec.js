import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Safari offers your Contacts on any text box that looks like a name field
// (and ignores autocomplete="off" for that). Name boxes use nameBox() from
// ui/dom.js, a search box, which Safari leaves alone.
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".js") ? [join(dir, f)] : []));

test("no plain text box looks like a name field", () => {
  const found = [];
  for (const file of files("src")) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!line.includes('h("input", {')) return;
      // The input's attributes: up to the line that closes them.
      let end = i;
      while (end < lines.length - 1 && end - i < 15 && !/\}\)/.test(lines[end])) end++;
      const attrs = lines.slice(i, end + 1).join(" ");
      if (!/type: "text"/.test(attrs)) return;
      if (/name/i.test(attrs.replace(/name:\s*\w+[,\s]/g, ""))) found.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});

test("Esc in a name box keeps the text; in a dialog it still closes the dialog", async ({ page }) => {
  await page.goto("/#/settings");
  const kept = await page.evaluate(() => import("/src/ui/dom.js").then((d) => {
    const box = d.nameBox({ id: "nb-test", value: "Ms. Rivera", "aria-label": "Test" });
    document.body.append(box);
    return box.type;
  }));
  expect(kept).toBe("search");
  await page.locator("#nb-test").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#nb-test")).toHaveValue("Ms. Rivera");

  await page.evaluate(() => import("/src/ui/form-dialog.js").then((f) => {
    window.__form = f.openFormDialog({ title: "Test", fields: [{ name: "name", label: "Name", value: "Clay" }] });
  }));
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("searchbox", { name: "Name" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__form)).toBeNull();
});
