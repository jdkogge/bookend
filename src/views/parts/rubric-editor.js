// The rubric (or quick-scale) editor: a wide dialog.
//
// Rubric: levels across the top (highest first), one row per criterion,
// and in each cell a description of that level. Each criterion can be
// linked to learning targets and given a weight.
// Quick scale: just the levels (number and label).
//
//   const result = await openRubricEditor({ title, scoring, targetOptions, folder });
//   // result is the edited scoring, or null if cancelled.
//
// folder: { unit, standards, targets }, for the strip that shows a rubric's
// writer the folder's product (product-strip.js). Only the middle scrolls:
// the title, the strip and the buttons stay in view.

import { h, fill } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { confirmAction } from "../../ui/confirm.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { productStrip } from "./product-strip.js";
import { newCriterion, sortLevels, maxScore, checkScoring } from "../../data/rubrics.js";

let count = 0;

export function openRubricEditor({ title, scoring: original, targetOptions = [], folder = null }) {
  return new Promise((resolve) => {
    const n = ++count;
    const scoring = structuredClone(original);
    scoring.levels = sortLevels(scoring.levels);
    let dirty = false;
    let done = false;
    const changed = () => {
      dirty = true;
      updateTotal();
    };

    const grid = h("div", { class: "rubric-wrap" });
    const total = h("p", { class: "muted small", role: "status" });
    const error = h("p", { class: "form-message form-error", role: "alert" });
    const isRubric = scoring.kind === "rubric";

    function updateTotal() {
      const top = Math.max(...scoring.levels.map((l) => Number(l.value)).filter(Number.isFinite), 0);
      total.textContent = isRubric
        ? `Up to ${maxScore({ ...scoring, levels: scoring.levels.map((l) => ({ ...l, value: Number(l.value) })) })} points (top level ${top} × each criterion’s weight).`
        : `Scores from ${Math.min(...scoring.levels.map((l) => Number(l.value)))} to ${top}.`;
    }

    // Text field bound to obj[prop]; numbers stay numbers.
    function input(obj, prop, attrs = {}, { number = false } = {}) {
      const el = h(attrs.rows ? "textarea" : "input", { ...attrs, type: attrs.rows ? undefined : number ? "number" : "text" }, attrs.rows ? obj[prop] ?? "" : null);
      if (!attrs.rows) el.value = obj[prop] ?? "";
      el.addEventListener("input", () => {
        obj[prop] = number ? (el.value === "" ? "" : Number(el.value)) : el.value;
        changed();
      });
      return el;
    }

    const levelLabel = (l) => String(l.label).trim() || String(l.value);

    // Redraw the grid (after adding or removing a row or column) and put
    // the cursor in `focusSelector` if given.
    function render(focusSelector) {
      if (isRubric) renderRubric();
      else renderQuick();
      updateTotal();
      if (focusSelector) grid.querySelector(focusSelector)?.focus();
    }

    // Screen-reader names of description boxes: "criterion: level".
    function relabelDescriptors() {
      grid.querySelectorAll("[data-desc-of]").forEach((el) => {
        const c = scoring.criteria[Number(el.dataset.descOf)];
        const l = scoring.levels[Number(el.dataset.descLevel)];
        if (c && l) el.setAttribute("aria-label", `${c.name || `Criterion ${Number(el.dataset.descOf) + 1}`}: ${levelLabel(l)}`);
      });
    }

    function levelHeader(l, i) {
      const label = input(l, "label", { "aria-label": `Level ${i + 1} label`, class: "level-label", "data-level": i });
      label.addEventListener("input", relabelDescriptors);
      return h(
        "div",
        { class: "level-head" },
        label,
        h(
          "div",
          { class: "level-value-row" },
          h("label", { class: "muted small", for: `lv-${n}-${i}` }, "= "),
          (() => {
            const v = input(l, "value", { id: `lv-${n}-${i}`, "aria-label": `Level ${i + 1} number`, class: "level-value" }, { number: true });
            let before = l.value;
            v.addEventListener("focus", () => (before = l.value));
            v.addEventListener("change", () => {
              // Descriptions are filed under the level's number: move them too.
              for (const c of scoring.criteria ?? []) {
                if (String(before) in c.descriptors && String(before) !== String(l.value)) {
                  c.descriptors[String(l.value)] = c.descriptors[String(before)];
                  delete c.descriptors[String(before)];
                }
              }
              before = l.value;
              scoring.levels = sortLevels(scoring.levels.map((x) => ({ ...x, value: Number(x.value) })));
              render();
            });
            return v;
          })(),
          scoring.levels.length > 1
            ? h(
                "button",
                {
                  type: "button",
                  class: "chip-remove",
                  "aria-label": `Remove level ${levelLabel(l)}`,
                  onclick: () => {
                    scoring.levels.splice(i, 1);
                    for (const c of scoring.criteria ?? []) delete c.descriptors[String(l.value)];
                    changed();
                    render();
                  },
                },
                "×",
              )
            : null,
        ),
      );
    }

    function addLevel() {
      const top = Math.max(...scoring.levels.map((l) => Number(l.value)), -1);
      scoring.levels.unshift({ value: top + 1, label: "" });
      changed();
      render(`[data-level="0"]`);
    }

    function renderQuick() {
      fill(
        grid,
        h(
          "div",
          { class: "quick-levels" },
          scoring.levels.map((l, i) => levelHeader(l, i)),
        ),
      );
    }

    function renderRubric() {
      const cols = `minmax(12rem, 16rem) repeat(${scoring.levels.length}, minmax(9rem, 1fr))`;
      const head = h(
        "div",
        { class: "rubric-row rubric-head", style: `grid-template-columns: ${cols};` },
        h("div", { class: "label rubric-corner" }, "Criterion"),
        scoring.levels.map((l, i) => levelHeader(l, i)),
      );
      const rows = scoring.criteria.map((c, ci) => {
        const name = input(c, "name", { rows: 2, "aria-label": `Criterion ${ci + 1} name`, "data-criterion": ci, class: "criterion-name" });
        name.addEventListener("input", relabelDescriptors); // keep names in step
        const targetsText = () =>
          c.targetIds.length ? `${c.targetIds.length} ${c.targetIds.length === 1 ? words().short : words().shorts}` : `No ${words().shorts}`;
        const targetsButton = h(
          "button",
          {
            type: "button",
            class: "small-button",
            onclick: async () => {
              const picked = await openPickDialog({
                title: `Link ${words().many}`,
                items: targetOptions.map((t) => ({ id: t.id, label: t.text })),
                selected: c.targetIds,
                emptyText: `Add ${words().many} to the folder or classwork first.`,
              });
              if (!picked) return;
              c.targetIds = picked;
              targetsButton.textContent = targetsText() + "…";
              changed();
            },
          },
          targetsText() + "…",
        );
        return h(
          "div",
          { class: "rubric-row", style: `grid-template-columns: ${cols};` },
          h(
            "div",
            { class: "criterion-cell" },
            name,
            h(
              "div",
              { class: "criterion-tools" },
              h("label", { class: "muted small" }, "Weight ", input(c, "weight", { "aria-label": `Criterion ${ci + 1} weight`, class: "weight-input", min: "0", step: "0.5" }, { number: true })),
              targetsButton,
              h(
                "button",
                {
                  type: "button",
                  class: "small-button",
                  "aria-label": `Remove criterion ${ci + 1}`,
                  onclick: () => {
                    scoring.criteria.splice(ci, 1);
                    changed();
                    render();
                  },
                },
                "Remove",
              ),
            ),
          ),
          scoring.levels.map((l, li) => {
            const holder = { text: c.descriptors[String(l.value)] ?? "" };
            const area = input(holder, "text", {
              rows: 3,
              class: "descriptor",
              "data-desc-of": ci,
              "data-desc-level": li,
              "aria-label": `${c.name || `Criterion ${ci + 1}`}: ${levelLabel(l)}`,
              placeholder: "What this level looks like",
            });
            area.addEventListener("input", () => {
              c.descriptors[String(l.value)] = holder.text;
            });
            return h("div", { class: "rubric-cell" }, area);
          }),
        );
      });
      fill(grid, h("div", { class: "rubric-grid" }, head, rows));
    }

    function addCriterion() {
      scoring.criteria.push(newCriterion(""));
      changed();
      render(`[data-criterion="${scoring.criteria.length - 1}"]`);
    }

    // Descriptors are kept by level number; if a level's number changed,
    // move its descriptions along with it before saving.
    function finish() {
      const problem = checkScoring({ ...scoring, levels: scoring.levels.map((l) => ({ ...l, value: l.value === "" ? NaN : Number(l.value) })) });
      if (problem) {
        error.textContent = problem;
        return;
      }
      scoring.levels = sortLevels(scoring.levels.map((l) => ({ value: Number(l.value), label: String(l.label).trim() || String(l.value) })));
      if (isRubric) scoring.criteria = scoring.criteria.map((c) => ({ ...c, name: c.name.trim(), weight: Number(c.weight) }));
      done = true;
      resolve(scoring);
      dialog.close();
    }

    const cancel = h("button", { type: "button" }, "Cancel");
    const ok = h("button", { type: "button", class: "button-strong" }, "Done");
    const dialog = h(
      "dialog",
      { class: "folder-window rubric-dialog", "aria-labelledby": `rubric-title-${n}` },
      h("div", { class: "folder-window-head" }, h("h2", { id: `rubric-title-${n}` }, title)),
      isRubric && folder ? productStrip(folder) : null,
      h(
        "div",
        { class: "folder-window-body" },
        h(
          "p",
          { class: "muted small" },
          isRubric
            ? "Levels go across the top, highest first; each has a word and the number it counts as. Each criterion is a row: describe what each level looks like."
            : "Each level has a word and the number it counts as.",
        ),
        grid,
        total,
      ),
      h(
        "div",
        { class: "folder-window-foot" },
        error,
        h(
          "div",
          { class: "rubric-add" },
          isRubric ? h("button", { type: "button", onclick: addCriterion }, "+ Add criterion") : null,
          h("button", { type: "button", onclick: addLevel }, "+ Add level"),
        ),
        h("div", { class: "rubric-done" }, cancel, ok),
      ),
    );

    async function askToClose() {
      if (!dirty) return dialog.close();
      const discard = await confirmAction({
        title: "Discard your changes?",
        message: ["Your changes to this " + (isRubric ? "rubric" : "scale") + " won’t be saved."],
        confirmLabel: "Discard changes",
        cancelLabel: "Keep editing",
      });
      if (discard) dialog.close();
    }

    cancel.addEventListener("click", askToClose);
    ok.addEventListener("click", finish);
    // Esc: ask first if anything changed.
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      askToClose();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (!done) resolve(null);
    });

    render();
    document.body.append(dialog);
    dialog.showModal();
    (grid.querySelector(".criterion-name") ?? grid.querySelector(".level-label"))?.focus();
  });
}
