import { test, expect } from "@playwright/test";

// Build a schedule in the page and ask which classes meet on dates.
async function classesOn(page, setup, dates) {
  return page.evaluate(
    async ({ setup, dates }) => {
      const s = await import("/src/data/schedule.js");
      const schedule = { rotations: [], noSchoolDays: [], terms: [], ...setup };
      schedule.closed = s.closedDays(schedule.noSchoolDays);
      return Object.fromEntries(dates.map((d) => [d, s.classesOn(d, schedule).map((x) => `${x.period.name}:${x.classId}`)]));
    },
    { setup, dates },
  );
}

const periods = [
  { id: "p1", name: "P1", start: "08:00", end: "09:00" },
  { id: "p2", name: "P2", start: "09:00", end: "10:00" },
];

test.beforeEach(async ({ page }) => {
  await page.goto("/#/settings");
});

test("regular schedule: the same classes every school day in the year", async ({ page }) => {
  const result = await classesOn(
    page,
    {
      settings: { kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-11", cycleDays: [] },
      periods,
      groups: [{ id: "g", name: "All year", slots: [{ periodId: "p1", classId: "bio" }, { periodId: "p2", classId: "chem" }] }],
      noSchoolDays: [{ start: "2026-11-26", end: "2026-11-27", label: "Thanksgiving" }],
    },
    ["2026-11-25", "2026-11-26", "2026-11-28", "2027-07-01"],
  );
  expect(result).toEqual({
    "2026-11-25": ["P1:bio", "P2:chem"], // Wednesday
    "2026-11-26": [], // Thanksgiving
    "2026-11-28": [], // Saturday
    "2027-07-01": [], // after the school year
  });
});

test("A/B cycle: advances on school days and skips days off", async ({ page }) => {
  const result = await classesOn(
    page,
    {
      settings: { kind: "cycle", yearStart: "2026-08-24", yearEnd: "2027-06-11", cycleDays: ["A", "B"], cycleStart: "2026-11-23" },
      periods,
      groups: [
        {
          id: "g",
          name: "All year",
          slots: [
            { periodId: "p1", classId: "art1", cycleDay: "A" },
            { periodId: "p1", classId: "art2", cycleDay: "B" },
            { periodId: "p2", classId: "art3", cycleDay: "A" },
          ],
        },
      ],
      noSchoolDays: [{ start: "2026-11-25", end: "2026-11-27", label: "Thanksgiving break" }],
    },
    ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-30", "2026-12-01"],
  );
  expect(result).toEqual({
    "2026-11-23": ["P1:art1", "P2:art3"], // Mon: A
    "2026-11-24": ["P1:art2"], // Tue: B
    "2026-11-25": [], // break
    "2026-11-30": ["P1:art1", "P2:art3"], // Mon after break: A again
    "2026-12-01": ["P1:art2"], // B
  });
});

test("rotations: each rotation's group, nothing between rotations", async ({ page }) => {
  const result = await classesOn(
    page,
    {
      settings: { kind: "rotations", cycleDays: [] },
      periods,
      groups: [
        { id: "gA", name: "A", slots: [{ periodId: "p1", classId: "8th" }] },
        { id: "gB", name: "B", slots: [{ periodId: "p1", classId: "7th" }] },
      ],
      rotations: [
        { id: "r4", number: 4, start: "2026-10-26", end: "2026-11-20", groupId: "gA" },
        { id: "r5", number: 5, start: "2026-11-30", end: "2026-12-18", groupId: "gB" },
      ],
    },
    ["2026-11-20", "2026-11-23", "2026-11-30"],
  );
  expect(result).toEqual({ "2026-11-20": ["P1:8th"], "2026-11-23": [], "2026-11-30": ["P1:7th"] });
});

test("cycle days can be typed as a list or a range", async ({ page }) => {
  const parsed = await page.evaluate(async () => {
    const { parseCycleDays } = await import("/src/data/schedule.js");
    return [parseCycleDays("A, B"), parseCycleDays("1-6"), parseCycleDays("Red,White, Blue")];
  });
  expect(parsed).toEqual([["A", "B"], ["1", "2", "3", "4", "5", "6"], ["Red", "White", "Blue"]]);
});

test("Settings wording follows the schedule kind", async ({ page }) => {
  const year = page.getByRole("region", { name: "School year" });
  await year.getByRole("button", { name: "Edit school year and schedule" }).click();
  const dialog = page.getByRole("dialog", { name: "School year and schedule" });
  await dialog.getByLabel("First day of school").fill("2026-08-24");
  await dialog.getByLabel("Last day of school").fill("2027-06-11");
  await dialog.getByLabel("How does your schedule work?").selectOption("cycle");
  await dialog.getByLabel(/Cycle days/).fill("A, B");
  // A cycle needs a start date.
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Choose the date of the first cycle day.");
  await dialog.getByLabel(/First day of the cycle/).fill("2026-08-24");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(year).toContainText("A/B days or block schedule");
  await expect(page.getByRole("region", { name: "Class schedules" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Semesters" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Grading periods" })).toBeVisible();
});

test("Getting started ticks items off as they're done", async ({ page }) => {
  await page.goto("/#/welcome");
  // What's needed to start comes first; the rest can wait.
  await expect(page.locator(".checklist").first().locator(".check-item")).toHaveCount(4);
  await expect(page.locator(".checklist").last().locator(".check-item")).toHaveCount(4);
  const item = page.locator(".check-item", { hasText: "Bell schedule" });
  await expect(item).toContainText("(to do)");
  await page.evaluate(async () => {
    const { savePeriod } = await import("/src/data/schedule.js");
    await savePeriod({ name: "Period 1", start: "08:00", end: "09:00" });
  });
  await expect(item).toContainText("(done)");
  // Links go straight to the right Settings section.
  await item.getByRole("link", { name: "Add periods" }).click();
  await expect(page.getByRole("button", { name: /^Bell schedule/ })).toBeFocused();
});

test("new classes must have a grade level chosen", async ({ page }) => {
  await page.goto("/#/classes");

  await expect(page.locator('[data-path="classes"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill("Biology");
  await dialog.getByRole("button", { name: "Add class" }).click();
  await expect(dialog).toBeVisible(); // not saved yet
  await dialog.getByLabel("Grade level").selectOption({ label: "10th grade" });
  await dialog.getByRole("button", { name: "Add class" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Biology");
  await expect(page.locator(".page-heading")).toContainText("10th grade");
});
