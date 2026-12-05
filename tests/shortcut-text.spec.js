import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Shortcuts named in text are written {key:id} (keyed() / keyText() in
// ui/dom.js), so they show as bordered keys and follow customized keys.
// This catches shortcuts typed straight into text, like "press C" or "(Shift+N)".
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".js") ? [join(dir, f)] : []));
const TYPED = /[Pp]ress (?:Shift\+|⌘|Ctrl\+)?(?:[A-Z?=]|Esc|Enter)\b|\((?:Shift|Ctrl)\+[A-Za-z]\)|\(⌘[A-Za-z]\)|\((?:Esc|Enter)\)/;

test("no shortcut is typed straight into text", () => {
  const found = [];
  for (const file of files("src")) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (TYPED.test(line)) found.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});

test("{key:id} shows the shortcut's current key as bordered keys", async ({ page }) => {
  await page.goto("/#/data");
  const out = await page.evaluate(async () => {
    const d = await import("/src/ui/dom.js");
    const p = d.h("p", {}, d.keyed("Press {key:data-curve} or {key:Enter}."));
    return { text: p.textContent, keys: p.querySelectorAll("kbd").length, plain: d.keyedText("Press {key:data-curve}."), mac: d.keyText("Meta+Enter") };
  });
  expect(out).toEqual({ text: "Press Shift C or ↵.", keys: 3, plain: "Press Shift+C.", mac: "⌘↵" });
});
