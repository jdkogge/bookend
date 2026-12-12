// One student's notes printed as a dated log, to help fill in a school's
// own forms (behavior plans, IEP or 504 meetings, referrals). No form is
// built in: just a heading and a table, oldest first, on letter paper.
// Always light, like all printing. Check-in reminders aren't printed.

import { h } from "../../ui/dom.js";
import { formatWithWeekday, formatShort, todayIso } from "../../data/dates.js";
import { filterNotes, timeLabel } from "../../data/student-notes.js";
import { tagsOf } from "../../data/note-tags.js";
import { openFormDialog } from "../../ui/form-dialog.js";
import { cantDo } from "../../ui/toolbar.js";

const year = (iso) => iso.slice(0, 4);

// "Oct 1 – Dec 11, 2026", "From Oct 1, 2026", "All notes"
function rangeText(from, to) {
  if (from && to) return `${formatShort(from)}${year(from) !== year(to) ? `, ${year(from)}` : ""} – ${formatShort(to)}, ${year(to)}`;
  if (from) return `From ${formatShort(from)}, ${year(from)}`;
  if (to) return `Through ${formatShort(to)}, ${year(to)}`;
  return "All notes";
}

// Ask for the range, tag and About, then print.
//   student, className, notes (all of the student's), tags (all),
//   filter: the page's { from, to, tagId } to start from.
export async function openNotesLogPrint({ student, className, notes, tags, filter }) {
  if (!notes.length) return cantDo("No notes to print yet. Add one first.");
  const values = await openFormDialog({
    title: `Print notes log · ${student.name}`,
    intro: "Oldest first. Check-in reminders aren’t printed. Your browser’s print box opens next (Save as PDF works there).",
    fields: [
      { name: "from", label: "From", type: "date", value: filter.from },
      { name: "to", label: "To", type: "date", value: filter.to },
      { name: "tagId", label: "Tags", type: "select", value: filter.tagId, options: [{ value: "", label: "All tags" }, ...tags.map((t) => ({ value: t.id, label: t.name }))] },
      { name: "about", label: "Include About (permanent notes)", type: "checkbox", value: false },
    ],
    submitLabel: "Print…",
    validate: (v) => {
      if (v.from && v.to && v.to < v.from) return "The To date is before the From date.";
      return filterNotes(notes, v).length ? null : "No notes in this range. Change the dates or the tag.";
    },
  });
  if (!values) return;
  printNotesLog({ student, className, notes: filterNotes(notes, values), tags, ...values, about: values.about === "yes" });
}

export function printNotesLog({ student, className, notes, tags, from, to, tagId, about }) {
  const oldestFirst = [...notes].reverse();
  const tagName = tags.find((t) => t.id === tagId)?.name;
  const anyTime = oldestFirst.some((n) => n.time);
  const anyTags = oldestFirst.some((n) => tagsOf(n, tags).length);
  const count = `${oldestFirst.length} ${oldestFirst.length === 1 ? "note" : "notes"}`;
  const sheet = h(
    "div",
    { class: "print-area notes-log-print" },
    h("h1", { class: "notes-log-title" }, `Notes log · ${student.name}`),
    h("p", { class: "notes-log-sub" }, [className, rangeText(from, to), tagName, count].filter(Boolean).join(" · ")),
    about && student.about?.trim()
      ? h("div", { class: "notes-log-about" }, h("h2", {}, "About"), h("p", {}, student.about.trim()))
      : null,
    h(
      "table",
      { class: "notes-log-table" },
      h(
        "thead",
        {},
        h("tr", {}, h("th", {}, "Date"), anyTime ? h("th", {}, "Time") : null, anyTags ? h("th", {}, "Tags") : null, h("th", {}, "What happened"), h("th", {}, "What I did")),
      ),
      h(
        "tbody",
        {},
        oldestFirst.map((n) =>
          h(
            "tr",
            {},
            h("td", { class: "num is-date" }, formatWithWeekday(n.date), year(n.date) !== year(to || todayIso()) ? `, ${year(n.date)}` : ""),
            anyTime ? h("td", { class: "num is-time" }, timeLabel(n.time)) : null,
            anyTags ? h("td", { class: "is-tags" }, tagsOf(n, tags).map((t) => t.name).join(", ")) : null,
            h("td", { class: "is-text" }, n.text),
            h("td", { class: "is-did" }, n.did ?? ""),
          ),
        ),
      ),
    ),
    h("p", { class: "notes-log-foot" }, `Printed ${formatShort(todayIso())}, ${year(todayIso())} from Bookended`),
  );
  const pageSize = h("style", {}, "@page { size: letter portrait; margin: 0.6in; }");
  document.head.append(pageSize);
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    pageSize.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000); // in case afterprint doesn't fire
}
