// Add, edit, or delete a sub day (used by Settings and the Calendar).

import { openSubDayDialog } from "./sub-day-dialog.js";
import { confirmAction } from "../../ui/confirm.js";
import { announce } from "../../ui/toolbar.js";
import { loadSchedule } from "../../data/schedule.js";
import { listClasses } from "../../data/classes.js";
import { saveAbsence, deleteAbsence } from "../../data/absences.js";
import { formatWithWeekday, todayIso } from "../../data/dates.js";

export async function editSubDay(existing = null, { date = null } = {}) {
  const [schedule, classes] = await Promise.all([loadSchedule(), listClasses()]);
  // One sub day per date: adding on a date that has one edits that one.
  if (!existing) existing = schedule.absences.find((a) => a.date === (date ?? todayIso())) ?? null;
  const result = await openSubDayDialog({ existing, schedule, classes, date });
  if (!result) return;
  if (result.action === "switch") return editSubDay(result.absence);
  if (result.action === "delete") {
    const ok = await confirmAction({
      title: `Delete the sub day on ${formatWithWeekday(existing.date)}?`,
      message: ["Any classwork it pushed later moves back."],
      confirmLabel: "Delete sub day",
    });
    if (ok) {
      await deleteAbsence(existing.id);
      announce(`Deleted the sub day on ${formatWithWeekday(existing.date)}.`);
    }
    return;
  }
  await saveAbsence(result);
  const pushed = Object.values(result.effects).filter((e) => e === "push").length;
  announce(
    `Sub day ${formatWithWeekday(result.date)} saved` +
      (pushed ? `: classwork pushed later for ${pushed} ${pushed === 1 ? "class" : "classes"}.` : "."),
  );
}
