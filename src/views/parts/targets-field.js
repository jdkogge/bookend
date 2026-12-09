// The chosen learning targets (or success criteria, see data/target-words.js)
// for a unit or standalone classwork: a list with remove buttons
// (double-click or Enter edits a target's wording), a field to write a new
// one, and "Choose from your library…".
//
// Each target belongs to a standard (Jesse, 2026-12-08). A new one is tied
// to one of the record's standards (picked from a menu when there are
// several), and the library shows only targets tied to the record's own
// standards, grouped by standard, never the whole library at once. With no
// standards yet, both say to pick a standard first.
//
// The "write a new target" box is created once and kept when the field
// refreshes, so text being typed is never lost to a background redraw.

import { h, fill, keyed } from "../../ui/dom.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { cantDo } from "../../ui/toolbar.js";
import { saveTarget } from "../../data/classwork.js";
import { words } from "../../data/target-words.js";
import { chipList } from "./chip-list.js";

// The record's standards, in code order: [{ id, code, text }].
function recordStandards({ record, standards }) {
  return record.standardIds
    .map((id) => standards.find((s) => s.id === id))
    .filter(Boolean)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

export function renderTargetsField(box, ctx) {
  // ctx: { record, targets, standards, onChange, inputId } — the latest is
  // always used, even by the box's long-lived input.
  box.targetsCtx = ctx;
  if (!box.targetsParts) box.targetsParts = buildParts(box, ctx.inputId ?? "new-target");
  const { record, targets } = ctx;
  const w = words();
  const chosen = record.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
  fill(box.targetsParts.chips,
    chosen.length
      ? chipList(box, `Chosen ${w.shorts}`, {
          chips: chosen.map((t) => ({ id: t.id, text: t.text })),
          removeLabel: (c) => `Remove ${w.short}: ${c.text}`,
          editLabel: `Edit ${w.short}`,
          // Targets live in the library, so the new wording shows
          // everywhere this target is used.
          onEdit: async (id, text) => {
            const target = targets.find((t) => t.id === id);
            if (!target) return;
            target.text = text;
            // The chip already shows the new text; no redraw, so focus stays.
            Object.assign(target, await saveTarget(target));
          },
          onRemove: (ids) => {
            record.targetIds = record.targetIds.filter((id) => !ids.includes(id));
            ctx.onChange();
          },
        })
      : h("p", { class: "muted" }, `No ${w.many} yet.`),
  );
  box.targetsParts.refresh();
}

function buildParts(box, inputId) {
  const chips = h("div", {});
  const input = h("input", { type: "text", id: inputId, class: "wide-input", placeholder: "I can…", autocomplete: "off" });
  // Which standard a new target belongs to (shown when there are several).
  const forStandard = h("select", { id: `${inputId}-standard`, class: "target-standard" });
  const forLabel = h("label", { for: forStandard.id, class: "small" }, "for ");
  const forRow = h("span", { class: "target-standard-row" }, forLabel, forStandard);
  const label = h("label", { for: inputId });
  const hint = h("p", { class: "muted small" });
  const chooseButton = h("button", { type: "button", onclick: choose });

  // Labels and the standards menu follow the record's current standards.
  function refresh() {
    const w = words();
    const mine = recordStandards(box.targetsCtx);
    fill(label, `Write a new ${w.short}`, h("span", { class: "muted small" }, keyed(" (press {key:Enter}; saved to your library)")));
    chooseButton.textContent = "Choose from your library…";
    const kept = forStandard.value;
    fill(forStandard, mine.map((s) => h("option", { value: s.id, title: s.text, selected: s.id === kept }, s.code)));
    forRow.hidden = mine.length < 2;
    input.disabled = !mine.length;
    hint.hidden = Boolean(mine.length);
    hint.textContent = `Pick a standard first: each ${w.short} belongs to one.`;
  }

  async function addNew() {
    const text = input.value.trim();
    if (!text) return;
    const { record, targets, onChange } = box.targetsCtx;
    const mine = recordStandards(box.targetsCtx);
    if (!mine.length) return cantDo(`Pick a standard first: each ${words().short} belongs to one.`);
    const standardId = mine.some((s) => s.id === forStandard.value) ? forStandard.value : mine[0].id;
    input.value = "";
    const saved = await saveTarget({ text, standardIds: [standardId] });
    if (!targets.some((t) => t.id === saved.id)) targets.push(saved);
    record.targetIds = [...record.targetIds, saved.id];
    onChange();
  }
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addNew();
    }
  });

  // The library, narrowed to this record's standards and grouped by them.
  async function choose() {
    const { record, targets, onChange } = box.targetsCtx;
    const w = words();
    const mine = recordStandards(box.targetsCtx);
    if (!mine.length) return cantDo(`Pick a standard first, then choose its ${w.many} from your library.`);
    const items = [];
    for (const s of mine) {
      const theirs = targets.filter((t) => t.standardIds?.includes(s.id)).sort((a, b) => a.text.localeCompare(b.text));
      for (const t of theirs) {
        // A target tied to several of these standards (from before targets
        // had one standard each) is listed once, under the first.
        if (items.some((i) => i.id === t.id)) continue;
        items.push({ id: t.id, label: t.text, group: s.code, standardId: s.id, searchText: `${t.text} ${s.code}` });
      }
    }
    const picked = await openPickDialog({
      title: `Choose ${w.many}`,
      intro: `Only the ${w.many} that belong to ${mine.length === 1 ? "this standard" : "these standards"}.`,
      items,
      filter: mine.length > 1
        ? {
            label: "Standard",
            options: [{ value: "", label: "All of these" }, ...mine.map((s) => ({ value: s.id, label: s.code }))],
            value: "",
            test: (item, value) => !value || item.standardId === value,
          }
        : null,
      selected: record.targetIds,
      emptyText: `None in your library for ${mine.length === 1 ? "this standard" : "these standards"} yet. Write one to start.`,
    });
    if (!picked) return;
    record.targetIds = picked;
    onChange();
  }

  fill(box,
    chips,
    h("div", { class: "form-row" }, label, h("span", { class: "target-new-row" }, input, forRow)),
    hint,
    chooseButton,
  );
  return { chips, input, refresh };
}
