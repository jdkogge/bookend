// "Merge a backup": shows what merging would do, lets the teacher choose
// which version to keep where both computers differ, then merges.
//
//   const choices = await openMergeDialog(plan, backup, { exportFirst })
//   // Map(key -> "here" | "there"), or null if cancelled

import { h } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { formatShort, formatWithWeekday } from "../../data/dates.js";

const KIND = {
  classes: ["Class", "classes"],
  students: ["Student", "students"],
  units: ["Folder", "folders"],
  assignments: ["Classwork", "classwork items"],
  scheduled: ["Schedule", "schedule placements"],
  submissions: ["Grade", "grades"],
  scans: ["Scans", "sets of scans"],
  scanFiles: ["Scanned file", "scanned files"],
  flags: ["Flag", "flags"],
  studentNotes: ["Student note", "student notes"],
  noteTags: ["Note tag", "note tags"],
  trash: ["Recently deleted", "recently deleted items"],
  dayNotes: ["Day note", "day notes"],
  classChecks: ["Class check", "class checks"],
  merits: ["Star", "stars"],
  absences: ["Sub day", "sub days"],
  folders: ["Folder", "folders"],
  jobs: ["Job", "jobs"],
  jobWeeks: ["Jobs week", "job weeks"],
  standardPacks: ["Standards pack", "standards packs"],
  standards: ["Standard", "standards"],
  get targets() { return [words().One, words().many]; },
  rubrics: ["Rubric", "rubrics"],
  periods: ["Period", "periods"],
  groups: ["Class schedule", "class schedules"],
  rotations: ["Rotation", "rotations"],
  noSchoolDays: ["No-school day", "no-school days"],
  terms: ["Grading period", "grading periods"],
};
const kindOne = (store) => KIND[store]?.[0] ?? store;
const kindMany = (store) => KIND[store]?.[1] ?? store;

// "3 grades, 1 unit"
export function kindCounts(counts) {
  return Object.entries(counts)
    .map(([store, n]) => `${n} ${n === 1 ? kindOne(store).toLowerCase() : kindMany(store)}`)
    .join(", ");
}

const FIELD_WORDS = { scores: "scores", status: "missing/absent", note: "note", flags: "flags", title: "title", name: "name", text: "text" };

function when(iso) {
  if (!iso) return "unknown time";
  const d = new Date(iso);
  return `${formatShort(iso.slice(0, 10))}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

// Plain words for one record, using names from either computer.
function describer(plan) {
  const find = (store, id) => plan.here[store]?.get(id) ?? plan.adds.find((a) => a.store === store && a.record.id === id)?.record;
  const student = (id) => find("students", id)?.name ?? "a student";
  const klass = (id) => find("classes", id)?.name ?? "a class";
  const item = (id) => find("assignments", id)?.title || "untitled classwork";
  const unit = (id) => find("units", id)?.title || "untitled folder";
  return (store, r) => {
    const what = kindOne(store);
    switch (store) {
      case "submissions":
        return `${what} · ${student(r.studentId)} · ${item(r.itemId)}`;
      case "students":
        return `${what} · ${r.name} (${klass(r.classId)})`;
      case "studentNotes":
        return `${what} · ${student(r.studentId)} · ${formatShort(r.date)}`;
      case "dayNotes":
      case "classChecks":
        return `${what} · ${klass(r.classId)} · ${formatWithWeekday(r.date)}`;
      case "scheduled":
        return `${what} · ${r.kind === "unit" ? unit(r.unitId) : item(r.itemId)} · ${klass(r.classId)}`;
      case "scans":
        return `${what} · ${item(r.itemId)} · ${klass(r.classId)}`;
      case "merits":
        return `${what} · ${r.studentId ? student(r.studentId) : klass(r.classId)} · ${formatShort(r.date)}`;
      case "absences":
        return `${what} · ${formatWithWeekday(r.date)}`;
      case "rotations":
        return `${what} ${r.number}`;
      case "standards":
        return `${what} · ${r.code}`;
      default:
        return `${what} · ${r.title || r.name || r.label || r.text || "untitled"}`;
    }
  };
}

export function openMergeDialog(plan, backup, { exportFirst }) {
  return new Promise((resolve) => {
    const describe = describer(plan);
    const choices = new Map(plan.differences.map((d) => [d.key, d.newer]));
    let done = false;

    const choiceRow = (d, i) => {
      const name = `merge-${i}`;
      const option = (side, label, record) =>
        h(
          "label",
          { class: "merge-choice" },
          h("input", {
            type: "radio",
            name,
            value: side,
            checked: d.newer === side,
            onchange: () => choices.set(d.key, side),
          }),
          ` ${label} `,
          h("span", { class: "muted small" }, `(${when(record.updatedAt)}${d.newer === side ? ", newer" : ""})`),
        );
      const fields = d.fields.map((f) => FIELD_WORDS[f] ?? f).join(", ");
      return h(
        "li",
        { class: "merge-row" },
        h("div", {}, d.both ? h("strong", {}, describe(d.store, d.here)) : describe(d.store, d.here), fields ? h("span", { class: "muted small" }, ` · differs in ${fields}`) : null),
        h("div", { class: "merge-options", role: "radiogroup", "aria-label": `Keep which version of ${describe(d.store, d.here)}` }, option("here", "This computer", d.here), option("there", "Backup", d.there)),
      );
    };

    const conflicts = plan.differences.filter((d) => d.both);
    const others = plan.differences.filter((d) => !d.both);
    const addText = kindCounts(plan.counts.adds);
    const removeText = kindCounts(plan.counts.removes);
    const newerThere = others.filter((d) => d.newer === "there").length;

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, "Merge");
    const nothing = !plan.adds.length && !plan.removes.length && !plan.differences.length;
    const dialog = h(
      "dialog",
      { class: "merge-dialog", "aria-labelledby": "merge-title" },
      h("h2", { id: "merge-title" }, "Merge this backup?"),
      h("p", { class: "muted small" }, `Backup made ${when(backup.exportedAt)}. Nothing is changed until you click Merge, and Undo takes the whole merge back.`),
      nothing
        ? h("p", {}, "This computer already has everything in this backup.")
        : h(
            "ul",
            { class: "plain-list merge-summary" },
            h("li", {}, h("strong", {}, "Adds: "), addText || "nothing"),
            h("li", {}, h("strong", {}, "Removes: "), removeText ? `${removeText} (deleted on the other computer)` : "nothing"),
            h("li", {}, h("strong", {}, "Different on the two computers: "), plan.differences.length ? `${plan.differences.length} (the newer version of each is kept unless you choose otherwise below)` : "nothing"),
          ),
      conflicts.length
        ? h(
            "section",
            { class: "merge-section", "aria-labelledby": "merge-conflicts" },
            h("h3", { class: "label", id: "merge-conflicts" }, `Changed on both computers (${conflicts.length})`),
            h("p", { class: "muted small" }, "Both versions were changed since the computers last matched. Choose which to keep."),
            h("ul", { class: "plain-list" }, conflicts.map((d, i) => choiceRow(d, `c${i}`))),
          )
        : null,
      others.length
        ? h(
            "details",
            { class: "merge-section", open: conflicts.length === 0 && others.length <= 12 },
            h("summary", {}, `Other differences (${others.length}): ${newerThere} newer in the backup, ${others.length - newerThere} newer here`),
            h("ul", { class: "plain-list" }, others.slice(0, 300).map((d, i) => choiceRow(d, `o${i}`))),
            others.length > 300 ? h("p", { class: "muted small" }, `…and ${others.length - 300} more, each keeping the newer version.`) : null,
          )
        : null,
      h("p", {}, h("button", { type: "button", onclick: exportFirst }, "Export this computer’s data first")),
      h("div", { class: "dialog-actions" }, cancel, nothing ? null : ok),
    );
    ok.addEventListener("click", () => {
      done = true;
      resolve(choices);
      dialog.close();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!done) resolve(null);
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
