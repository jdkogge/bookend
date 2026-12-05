import { test, expect } from "@playwright/test";

// Grading options: curves, a minimum score, and what missing work counts as.

test("the math: curve, then minimum; missing credit in the overall", async ({ page }) => {
  await page.goto("/#/data");
  const out = await page.evaluate(async () => {
    const g = await import("/src/data/grading.js");
    const ins = await import("/src/data/insights.js");
    const grading = { ...g.DEFAULT_GRADING, minimum: 50 };
    const add = g.adjustPercent(62, { curve: { kind: "add", amount: 10 }, grading: g.DEFAULT_GRADING });
    const capped = g.adjustPercent(95, { curve: { kind: "add", amount: 10 }, grading: g.DEFAULT_GRADING });
    const top = g.adjustPercent(60, { curve: { kind: "top" }, top: 80, grading: g.DEFAULT_GRADING });
    const floor = g.adjustPercent(20, { curve: { kind: "add", amount: 10 }, grading });
    const results = (credit) => [
      { status: null, points: 3, max: 4, percent: 75 },
      { status: "missing", points: 0, max: 4, percent: null, credit },
    ];
    return {
      add, capped, top, floor,
      zero: ins.overall(results(0)),
      half: ins.overall(results(50)),
      skip: ins.overall(results(null)),
      credit: [g.missingCredit(g.DEFAULT_GRADING), g.missingCredit({ missing: "percent", missingPercent: 50 }), g.missingCredit({ missing: "skip" })],
    };
  });
  expect(out.add).toEqual({ percent: 72, notes: ["curved +10"] });
  expect(out.capped.percent).toBe(100);
  expect(out.top.percent).toBe(75);
  expect(out.floor).toEqual({ percent: 50, notes: ["curved +10", "minimum 50%"] });
  expect([out.zero, out.half, out.skip]).toEqual([37.5, 62.5, 75]);
  expect(out.credit).toEqual([0, 50, null]);
});
