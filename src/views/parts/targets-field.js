// The chosen learning targets for a unit or standalone classwork: a list
// with remove buttons (double-click or Enter edits a target's wording), a field to write a new one (saved to the library,
// linked to the record's standards), and "Choose from your library…".
//
// The "write a new target" box is created once and kept when the field
// refreshes, so text being typed is never lost to a background redraw.

import { h, fill, keyed } from "../../ui/dom.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { saveTarget, sortTargetsFor } from "../../data/classwork.js";
import { chipList } from "./chip-list.js";

export function renderTargetsField(box, ctx) {
  // ctx: { record, targets, standards, onChange, inputId } — the latest is
  // always used, even by the box's long-lived input.
  box.targetsCtx = ctx;
  if (!box.targetsParts) box.targetsParts = buildParts(box, ctx.inputId ?? "new-target");
  const { record, targets } = ctx;
  const chosen = record.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
  fill(box.targetsParts.chips,
    chosen.length
      ? chipList(box, "Chosen targets", {
          chips: chosen.map((t) => ({ id: t.id, text: t.text })),
          removeLabel: (c) => `Remove target: ${c.text}`,
          editLabel: "Edit target",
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
      : h("p", { class: "muted" }, "No learning targets yet."),
  );
}

function buildParts(box, inputId) {
  const chips = h("div", {});
  const input = h("input", { type: "text", id: inputId, class: "wide-input", placeholder: "I can…", autocomplete: "off" });

  async function addNew() {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    const { record, targets, onChange } = box.targetsCtx;
    const saved = await saveTarget({ text, standardIds: [...record.standardIds] });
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

  async function choose() {
    const { record, targets, standards, onChange } = box.targetsCtx;
    const codes = (t) => t.standardIds.map((id) => standards.find((s) => s.id === id)?.code).filter(Boolean).join(", ");
    const linked = (t) => t.standardIds.some((id) => record.standardIds.includes(id));
    const picked = await openPickDialog({
      title: "Choose learning targets",
      intro: record.standardIds.length ? "Targets linked to these standards are listed first." : null,
      items: sortTargetsFor(targets, record.standardIds).map((t) => ({
        id: t.id,
        label: t.text,
        detail: codes(t) || "No standards linked",
        group: linked(t) ? "Linked to these standards" : "Other targets",
      })),
      selected: record.targetIds,
      emptyText: "Your library is empty. Write a target to start it.",
    });
    if (!picked) return;
    record.targetIds = picked;
    onChange();
  }

  fill(box,
    chips,
    h(
      "div",
      { class: "form-row" },
      h("label", { for: inputId }, "Write a new target", h("span", { class: "muted small" }, keyed(" (press {key:Enter}; saved to your library)"))),
      input,
    ),
    h("button", { type: "button", onclick: choose }, "Choose from your library…"),
  );
  return { chips, input };
}
