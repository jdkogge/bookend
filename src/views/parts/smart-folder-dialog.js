// Create or edit a smart folder: a name, an optional group, and rules.
//
//   const result = await openSmartFolderDialog({ existing, groups, fields, countFor });
//   // result: folder fields to save, { action: "delete" }, or null.
//   // countFor(rules) -> how many things match (shown live).

import { h, fill } from "../../ui/dom.js";

let count = 0;

export function openSmartFolderDialog({ existing = null, groups, fields, countFor }) {
  return new Promise((resolve) => {
    const n = ++count;
    let finished = false;
    const conditions = structuredClone(existing?.rules?.conditions ?? [{ field: "grade", value: "", not: false }]);

    const name = h("input", { type: "text", id: `sf-name-${n}`, value: existing?.name ?? "", required: true, autocomplete: "off", placeholder: "e.g. 5th grade clay units" });
    const group = h(
      "select",
      { id: `sf-group-${n}` },
      h("option", { value: "" }, "— none —"),
      groups.map((g) => h("option", { value: g.id, selected: g.id === existing?.parentId }, g.name)),
    );
    const match = h(
      "select",
      { id: `sf-match-${n}`, "aria-label": "Match" },
      h("option", { value: "all", selected: existing?.rules?.match !== "any" }, "all"),
      h("option", { value: "any", selected: existing?.rules?.match === "any" }, "any"),
    );
    const rows = h("div", { class: "rule-rows" });
    const preview = h("p", { class: "small", role: "status" });
    const error = h("p", { class: "form-message form-error", role: "alert" });

    const rules = () => ({ match: match.value, conditions: conditions.filter((c) => c.value !== "" && c.value !== undefined) });
    const updatePreview = () => {
      const r = rules();
      const k = r.conditions.length ? countFor(r) : 0;
      preview.textContent = r.conditions.length ? `${k} ${k === 1 ? "match" : "match"} right now.` : "Add a rule to fill the folder.";
    };
    match.addEventListener("change", updatePreview);

    function valueControl(c, i) {
      const f = fields[c.field];
      if (f.options) {
        const select = h(
          "select",
          { "aria-label": `Rule ${i + 1} value` },
          h("option", { value: "" }, "choose…"),
          f.options.map(([v, label]) => h("option", { value: v, selected: v === c.value }, label)),
        );
        select.addEventListener("change", () => {
          c.value = select.value;
          updatePreview();
        });
        return select;
      }
      const input = h("input", { type: f.input === "number" ? "number" : "text", "aria-label": `Rule ${i + 1} value`, value: c.value ?? "", min: f.input === "number" ? "0" : undefined });
      input.addEventListener("input", () => {
        c.value = input.value;
        updatePreview();
      });
      return input;
    }

    function render(focusIndex) {
      fill(
        rows,
        conditions.map((c, i) => {
          const field = h(
            "select",
            { "aria-label": `Rule ${i + 1} field` },
            Object.entries(fields).map(([id, f]) => h("option", { value: id, selected: id === c.field }, f.label)),
          );
          field.addEventListener("change", () => {
            c.field = field.value;
            c.value = "";
            render(i);
          });
          const not = h(
            "select",
            { "aria-label": `Rule ${i + 1} is or is not` },
            h("option", { value: "", selected: !c.not }, "is"),
            h("option", { value: "not", selected: Boolean(c.not) }, "is not"),
          );
          not.addEventListener("change", () => {
            c.not = not.value === "not";
            updatePreview();
          });
          return h(
            "div",
            { class: "rule-row" },
            field,
            not,
            valueControl(c, i),
            h(
              "button",
              {
                type: "button",
                class: "chip-remove",
                "aria-label": `Remove rule ${i + 1}`,
                onclick: () => {
                  conditions.splice(i, 1);
                  render();
                },
              },
              "×",
            ),
          );
        }),
      );
      updatePreview();
      if (focusIndex !== undefined) rows.querySelectorAll(".rule-row")[focusIndex]?.querySelector("select")?.focus();
    }

    const addRule = h(
      "button",
      {
        type: "button",
        onclick: () => {
          conditions.push({ field: "grade", value: "", not: false });
          render(conditions.length - 1);
        },
      },
      "+ Add rule",
    );

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, existing ? "Save" : "Create smart folder");
    const del = existing ? h("button", { type: "button", class: "button-left" }, "Delete smart folder…") : null;
    const dialog = h(
      "dialog",
      { class: "smart-dialog", "aria-labelledby": `sf-title-${n}` },
      h("h2", { id: `sf-title-${n}` }, existing ? "Edit smart folder" : "New smart folder"),
      h("p", { class: "muted small" }, "A smart folder fills itself with the units and classwork that fit its rules, and keeps up as things change."),
      h("div", { class: "field-pair" }, h("div", { class: "form-row" }, h("label", { for: `sf-name-${n}` }, "Name"), name), h("div", { class: "form-row" }, h("label", { for: `sf-group-${n}` }, "In group"), group)),
      h("p", {}, "Match ", match, " of these rules:"),
      rows,
      addRule,
      preview,
      error,
      h("div", { class: "dialog-actions" }, del, cancel, ok),
    );

    ok.addEventListener("click", () => {
      if (!name.value.trim()) {
        error.textContent = "Give the smart folder a name.";
        name.focus();
        return;
      }
      if (!rules().conditions.length) {
        error.textContent = "Add at least one rule with a value.";
        return;
      }
      finished = true;
      resolve({ ...existing, kind: "smart", name: name.value, parentId: group.value || null, rules: rules() });
      dialog.close();
    });
    del?.addEventListener("click", () => {
      finished = true;
      resolve({ action: "delete" });
      dialog.close();
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!finished) resolve(null);
    });

    render();
    document.body.append(dialog);
    dialog.showModal();
    name.focus();
  });
}
