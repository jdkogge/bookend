import { chromium } from "@playwright/test";
const b = await chromium.launch();
const ctx = await b.newContext();
// Tab 1: holds the database open at the old version (like a tab left open from step 3).
const old = await ctx.newPage();
await old.goto("http://localhost:5173/#/settings");
await old.evaluate(() => new Promise((ok) => {
  indexedDB.deleteDatabase("grading-studio").onsuccess = () => {
    const r = indexedDB.open("grading-studio", 1);
    r.onupgradeneeded = () => { for (const s of ["classes","students","settings"]) r.result.createObjectStore(s, s === "settings" ? undefined : { keyPath: "id" }); };
    r.onsuccess = () => { window.keep = r.result; ok(); };
  };
}));
// Tab 2: the current app tries to save a class.
const p = await ctx.newPage();
await p.goto("http://localhost:5173/#/classes");
await p.keyboard.press("n");
const d = p.getByRole("dialog", { name: "New class" });
await d.getByLabel("Name").fill("Test");
await d.getByLabel("Name").press("Enter");
await p.waitForTimeout(1500);
console.log("heading:", await p.locator("h1").textContent());
await b.close();
