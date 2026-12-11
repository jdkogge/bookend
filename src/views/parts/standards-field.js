// The chosen standards for a unit or standalone classwork: a list with
// remove buttons, and "Choose standards…" (a picker filtered by grade).

import { h, fill } from "../../ui/dom.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { confirmAction } from "../../ui/confirm.js";
import { goTo } from "../../ui/navigate.js";
import { GRADES, gradeLabel, gradesOf, isRange, gradeRangeLabel } from "../../data/grades.js";
import { chipList } from "./chip-list.js";

// box: element to draw into. record: has standardIds and grade.
// onChange(): called after the selection changes.
export function renderStandardsField(box, { record, standards, packs, emptyText = "No standards chosen yet.", onChange }) {
  const chosen = record.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
  fill(box,
    chosen.length
      ? chipList(box, "Chosen standards", {
          chips: chosen.map((s) => ({ id: s.id, code: s.code, text: s.text })),
          onRemove: (ids) => {
            record.standardIds = record.standardIds.filter((id) => !ids.includes(id));
            onChange();
          },
        })
      : h("p", { class: "muted" }, emptyText),
    h("button", { type: "button", onclick: () => chooseStandards({ record, standards, packs, onChange }) }, "Choose standards…"),
  );
}

export async function chooseStandards({ record, standards, packs, onChange }) {
  if (!standards.length) {
    const ok = await confirmAction({
      title: "No standards yet",
      message: ["Import your standards in Setup first."],
      confirmLabel: "Go to the standards library",
    });
    if (ok) goTo("settings/standards");
    return;
  }
  const ids = GRADES.map((g) => g.id);
  const range = gradesOf(record);
  const at = ids.indexOf(record.grade);
  const neighbors = at === -1 ? [] : ids.slice(Math.max(0, at - 1), at + 2);
  const packName = (id) => packs.find((p) => p.id === id)?.name ?? "";
  const picked = await openPickDialog({
    title: "Choose standards",
    items: standards
      .filter((s) => !s.retired || record.standardIds.includes(s.id))
      .map((s) => ({ id: s.id, label: s.code, detail: s.text, group: packName(s.packId), grades: s.grades ?? [], searchText: `${s.code} ${s.text}` })),
    selected: record.standardIds,
    searchPlaceholder: "Code or words",
    // Starts on the record's grade (or its whole range); any grade can be chosen.
    filter: {
      label: "Grade",
      value: isRange(record) ? "range" : record.grade || "all",
      options: [
        { value: "all", label: "All grades" },
        ...(isRange(record) ? [{ value: "range", label: gradeRangeLabel(record) }] : []),
        ...(record.grade && !isRange(record) ? [{ value: "near", label: `${gradeLabel(record.grade)} and neighboring grades` }] : []),
        ...GRADES.map((g) => ({ value: g.id, label: g.label })),
      ],
      test: (item, value) =>
        value === "all" ||
        (value === "range" ? item.grades.some((g) => range.includes(g))
          : value === "near" ? item.grades.some((g) => neighbors.includes(g))
          : item.grades.includes(value)),
    },
  });
  if (!picked) return;
  record.standardIds = picked;
  onChange();
}
