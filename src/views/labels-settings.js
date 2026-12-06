// Settings section: color labels. The teacher's markers for classwork, like
// "High rigor" or "Non-academic", shown on the Schedule and in Plans so the
// mix of work is easy to see. In Plans, L then a label's number puts it on
// (or takes it off) the selected classwork.

import { h, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { listLabels, updateLabel, addLabel, moveLabel, deleteLabel, labelUseCount, LABEL_COLORS, MAX_LABELS } from "../data/labels.js";
import { FLAG_SHAPES, markShapeId } from "../data/flags.js";
import { labelMark, labelKeys } from "../ui/label-mark.js";

export function labelsSection() {
  const list = h("ol", { class: "plain-list flag-list", "aria-label": "Color labels" });
  const addButton = h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add color label");
  const section = h(
    "section",
    { class: "panel", id: "labels", "aria-labelledby": "labels-heading" },
    h("h2", { class: "label", id: "labels-heading" }, "Color labels"),
    h(
      "p",
      { class: "small" },
      "Optional marks for classwork, like level of rigor or content focus. They show on the Schedule and in Plans, so you can see the mix at a glance (say, too many quizzes in a row). In Plans, select classwork and press ",
      h("kbd", {}, "L"),
      ", then the label’s number. Classwork can have several. Pick a color and a shape for each, so labels don’t depend on color alone.",
    ),
    list,
    h("div", { class: "button-row" }, addButton),
  );

  let labels = [];

  async function refresh() {
    labels = await listLabels();
    // Never rebuilt while a name is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    addButton.disabled = labels.length >= MAX_LABELS;
    fill(
      list,
      !labels.length ? h("li", { class: "muted small" }, "No color labels yet.") : null,
      labels.map((label, i) => {
        const name = h("input", { type: "text", id: `label-name-${label.id}`, value: label.name, "aria-label": `Color label ${i + 1} name`, class: "flag-name-input" });
        name.addEventListener("change", () => {
          const text = name.value.trim();
          if (!text) name.value = label.name;
          else if (text !== label.name) updateLabel(label.id, { name: text }, "Rename color label");
        });
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));

        const color = h(
          "select",
          { "aria-label": `Color label ${i + 1} color` },
          LABEL_COLORS.map((c) => h("option", { value: c.id, selected: c.id === label.color }, c.label)),
        );
        // A new color keeps the shape the label shows now.
        color.addEventListener("change", () => updateLabel(label.id, { color: color.value, shape: markShapeId(label) }, "Change color label color"));
        const shape = h(
          "select",
          { "aria-label": `Color label ${i + 1} shape` },
          FLAG_SHAPES.map((s) => h("option", { value: s.id, selected: s.id === markShapeId(label) }, `${s.shape} ${s.label}`)),
        );
        shape.addEventListener("change", () => updateLabel(label.id, { shape: shape.value }, "Change color label shape"));

        return h(
          "li",
          { class: "flag-row" },
          labelKeys(i),
          labelMark(label),
          name,
          color,
          shape,
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${label.name} up`, disabled: i === 0, onclick: () => moveLabel(label.id, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${label.name} down`, disabled: i === labels.length - 1, onclick: () => moveLabel(label.id, 1) }, "↓"),
          h("button", { type: "button", class: "small-button", onclick: () => remove(label) }, "Delete…"),
        );
      }),
    );
  }

  async function add() {
    const label = await addLabel();
    if (!label) return;
    await refresh();
    const box = list.querySelector(`#label-name-${CSS.escape(label.id)}`);
    box?.focus();
    box?.select();
  }

  async function remove(label) {
    const used = await labelUseCount(label.id);
    const ok = await confirmAction({
      title: `Delete the color label “${label.name}”?`,
      message: used
        ? `It’s on ${used} classwork ${used === 1 ? "item" : "items"}, and comes off all of them. Undo brings it back.`
        : "It isn’t on any classwork yet.",
      confirmLabel: "Delete color label",
    });
    if (ok) await deleteLabel(label.id);
  }

  whileConnected(section, "datachange", () => refresh());
  refresh();
  return section;
}
