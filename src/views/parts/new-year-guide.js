// The end-of-year guide: Setup → School year → "Start a new school year…".
// It clears last year's students and days and keeps the plans (what it
// keeps and removes: data/new-year.js). Nothing is removed until the
// year's final backup has been saved, and the clearing is one Undo step.

import { h, fill, keyed } from "../../ui/dom.js";
import { openWizard } from "../../ui/wizard.js";
import { confirmAction } from "../../ui/confirm.js";
import { announce } from "../../ui/toolbar.js";
import { exportWorkspace } from "../../data/backup.js";
import { getScheduleSettings } from "../../data/schedule.js";
import { formatRange } from "../../data/dates.js";
import { yearName, finalBackupName, newYearCounts, startNewYear } from "../../data/new-year.js";

// The same date a year later, as a first guess for the new year.
function nextYear(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${Number(y) + 1}-${m}-${d === "29" && m === "02" ? "28" : d}`;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function openNewYearGuide() {
  const settings = await getScheduleSettings();
  const oldName = yearName(settings.yearStart, settings.yearEnd);
  const fileName = finalBackupName(settings.yearStart, settings.yearEnd);
  const isCycle = settings.kind === "cycle";
  let backedUp = false;
  let removeClasses = false;
  let started = false;

  // The new year's dates (step 4).
  const dateBox = (id, value) => h("input", { type: "date", id, value });
  const startInput = dateBox("new-year-start", nextYear(settings.yearStart));
  const endInput = dateBox("new-year-end", nextYear(settings.yearEnd));
  const cycleInput = dateBox("new-year-cycle", "");
  const dates = () => ({ yearStart: startInput.value, yearEnd: endInput.value, cycleStart: isCycle ? cycleInput.value : null });
  const field = (label, input, hint) =>
    h("div", { class: "form-row" }, h("label", { for: input.id }, label, hint ? h("span", { class: "muted small" }, ` (${hint})`) : null), input);

  const steps = [
    {
      title: "Final backup",
      required: true,
      hint: `This file is the record of ${oldName}: grades, scans, notes and all. Keep it somewhere safe, not only in Downloads.`,
      render(box) {
        const status = h("p", { class: "small", role: "status" }, backedUp ? `✓ Saved ${fileName}.` : "");
        const save = h("button", { type: "button", class: "button-strong" }, "Save the final backup");
        save.addEventListener("click", async () => {
          save.disabled = true;
          try {
            await exportWorkspace(fileName);
            backedUp = true;
            status.textContent = `✓ Saved ${fileName}. Check that it’s in your Downloads folder, then move it somewhere safe.`;
          } catch (error) {
            status.textContent = `The backup couldn’t be saved: ${error.message}`;
          } finally {
            save.disabled = false;
          }
        });
        box.append(
          h("p", {}, `The file will be named ${fileName}. To look back at this year later, import it on any computer (after backing up what's there).`),
          h("p", {}, save),
          status,
        );
      },
      leave: ({ check }) => (check && !backedUp ? "Save the final backup first. Nothing is removed until you have." : null),
    },
    {
      title: "Grades and reports",
      hint: "Anything you still need from this year, get it now.",
      render(box) {
        box.append(
          h("ul", { class: "small" },
            h("li", {}, keyed("Grades for your gradebook: Data → Export grades {key:data-export}.")),
            h("li", {}, keyed("Notes on a student (for a meeting or a new teacher): Students → open the student → Print log {key:classes-print-log}.")),
          ),
          h("p", { class: "muted small" }, "To do that now, choose Skip the guide, then start this guide again when you're done. You'll save the final backup again then, so it has everything."),
        );
      },
    },
    {
      title: "What’s kept",
      hint: "Your plans stay. What was about last year’s students and days is removed.",
      async render(box) {
        const c = await newYearCounts();
        const radio = (value, label) =>
          h("label", { class: "check-label" },
            h("input", { type: "radio", name: "new-year-classes", value, checked: String(removeClasses) === value, onchange: () => (removeClasses = value === "true") }),
            " ", label);
        box.append(
          h("h4", { class: "label" }, "Kept"),
          h("ul", { class: "small" },
            h("li", {}, `Plans: ${plural(c.units, "folder")}, ${plural(c.items, "piece")} of classwork, ${plural(c.rubrics, "rubric")}, questions`),
            h("li", {}, "Standards, flags, labels, jobs, note tags"),
            h("li", {}, "Bell schedule and class schedule, Teach scripts for folder days, your settings"),
          ),
          h("h4", { class: "label" }, "Removed"),
          h("ul", { class: "small" },
            h("li", {}, `${plural(c.grades, "grade")} (with flags on work and curves) and ${plural(c.scans, "set")} of scans`),
            h("li", {}, `${plural(c.stars, "star")}, ${plural(c.notes, "student note")} and check-ins`),
            h("li", {}, `${plural(c.subDays, "sub day")}, day notes, class checks, scripts for a date`),
            h("li", {}, `Last year’s Schedule: ${plural(c.scheduled, "placement")} (the classwork stays in Plans, with No day yet)`),
            h("li", {}, "Rotations, no-school days and grading periods that end before the new first day"),
            h("li", {}, "Recently deleted"),
          ),
          h("fieldset", {},
            h("legend", { class: "label" }, `Classes (${c.classes}) and rosters (${plural(c.students, "student")})`),
            radio("false", "Keep the classes, with empty rosters"),
            h("br"),
            radio("true", "Remove the classes too"),
          ),
        );
      },
    },
    {
      title: "New dates",
      required: true,
      hint: "The new school year. Add its rotations, no-school days and grading periods in Setup afterwards.",
      render(box) {
        fill(box,
          field("First day of school", startInput),
          field("Last day of school", endInput),
          isCycle ? field("First day of the cycle", cycleInput, `the new year’s first ${settings.cycleDays[0] ?? "A"} day`) : null,
        );
      },
      leave({ check }) {
        if (!check) return null;
        const { yearStart, yearEnd, cycleStart } = dates();
        if (!yearStart || !yearEnd) return "Enter the first and last day of school.";
        if (yearEnd < yearStart) return "The last day you entered occurs before the first day of school.";
        if (settings.yearEnd && yearStart <= settings.yearEnd) return `The new year should start after ${oldName} ends.`;
        if (isCycle && !cycleStart) return "Choose the date of the first cycle day.";
        return null;
      },
    },
    {
      title: "Start",
      required: true,
      render(box) {
        const { yearStart, yearEnd } = dates();
        box.append(
          h("p", {}, `${yearName(yearStart, yearEnd)}: ${formatRange(yearStart, yearEnd)}.`),
          h("p", {}, removeClasses ? "Classes and rosters will be removed." : "Classes are kept, with empty rosters."),
          h("p", { class: "muted small" }, keyed("This clears last year in one step. You can undo it right after with {key:undo}; after that, the final backup is the record of the year.")),
        );
      },
      async leave({ check }) {
        if (!check) return null;
        if (!backedUp) return "Save the final backup first (step 1).";
        const ok = await confirmAction({
          title: `Clear ${oldName} and start ${yearName(dates().yearStart, dates().yearEnd)}?`,
          message: [`Grades, scans, notes and last year’s Schedule are removed. Your final backup, ${fileName}, keeps them.`],
          confirmLabel: "Start the new school year",
        });
        if (!ok) return "Nothing was changed.";
        await startNewYear({ ...dates(), removeClasses });
        started = true;
        return null;
      },
    },
  ];

  await openWizard({ title: "Start a new school year", steps, finishLabel: "Start the new school year", offerTurnOff: false });
  if (started) {
    announce(`Started ${yearName(dates().yearStart, dates().yearEnd)}. Next: this year's rotations, no-school days and grading periods. Undo: {key:undo}.`);
  }
}
