// Setup section: gradebook categories, like "Do-nows" or "Projects".
// Each classwork type can count in a category by default; a piece of
// classwork can pick another in Plans. Data and Export grades then give
// one score per category per student. The math is in data/categories.js.

import { h, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { getAll } from "../data/db.js";
import { ITEM_TYPES } from "../data/classwork.js";
import { loadCategories, addCategory, renameCategory, moveCategory, deleteCategory, setTypeCategory, pickedCount } from "../data/categories.js";

export function categoriesSection() {
  const list = h("ol", { class: "plain-list flag-list", "aria-label": "Gradebook categories" });
  const types = h("div", { class: "category-types" });
  const typesPart = h("fieldset", { class: "plain-fieldset" }, h("legend", { class: "small" }, "Each type of classwork counts in"), types, h("p", { class: "muted small" }, "One piece of classwork can count somewhere else: pick its category in Plans."));
  const section = h(
    "section",
    { class: "panel", id: "categories", "aria-labelledby": "categories-heading" },
    h("h2", { class: "label", id: "categories-heading" }, "Gradebook categories"),
    h(
      "p",
      { class: "small" },
      "Optional: the categories your gradebook uses, like Do-nows, Participation or Projects. The Data tab and Export grades then give each student one score per category (the average of their scores in it, each piece counting the same), ready to copy into the gradebook. Weights between categories stay in your gradebook.",
    ),
    list,
    h("div", { class: "button-row" }, h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add category")),
    typesPart,
  );

  let categories = { list: [], byType: {} };
  let focusId = null; // a just-added category: its name box gets the focus once drawn

  async function refresh() {
    categories = await loadCategories();
    // Never rebuilt while a name is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    fill(
      list,
      !categories.list.length ? h("li", { class: "muted small" }, "No categories yet.") : null,
      categories.list.map((c, i) => {
        const name = h("input", { type: "text", id: `category-name-${c.id}`, value: c.name, "aria-label": `Category ${i + 1} name`, class: "flag-name-input" });
        name.addEventListener("change", () => {
          const text = name.value.trim();
          if (!text) name.value = c.name;
          else if (text !== c.name) renameCategory(c.id, text);
        });
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));
        return h(
          "li",
          { class: "flag-row category-row" },
          name,
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${c.name} up`, disabled: i === 0, onclick: () => moveCategory(c.id, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${c.name} down`, disabled: i === categories.list.length - 1, onclick: () => moveCategory(c.id, 1) }, "↓"),
          h("button", { type: "button", class: "note-delete", "aria-label": `Delete ${c.name}`, title: "Delete", onclick: () => remove(c) }, h("span", { "aria-hidden": "true" }, "×")),
        );
      }),
    );
    const box = focusId && list.querySelector(`#category-name-${CSS.escape(focusId)}`);
    if (box) {
      focusId = null;
      box.focus();
      box.select();
    }
    typesPart.hidden = !categories.list.length;
    fill(
      types,
      ITEM_TYPES.map((t) => {
        const select = h(
          "select",
          { id: `category-type-${t.id}` },
          h("option", { value: "" }, "No category"),
          categories.list.map((c) => h("option", { value: c.id, selected: categories.byType[t.id] === c.id }, c.name)),
        );
        select.addEventListener("change", () => setTypeCategory(t.id, select.value));
        return h("label", { class: "category-type", for: `category-type-${t.id}` }, h("span", {}, t.label), select);
      }),
    );
  }

  async function add() {
    const c = await addCategory(`Category ${categories.list.length + 1}`);
    focusId = c.id;
    await refresh();
  }

  async function remove(c) {
    const picked = pickedCount(c.id, await getAll("assignments"));
    const usedBy = ITEM_TYPES.filter((t) => categories.byType[t.id] === c.id).map((t) => t.label);
    const parts = [];
    if (usedBy.length) parts.push(`${usedBy.join(", ")} will count in no category.`);
    if (picked) parts.push(`${picked} piece${picked === 1 ? "" : "s"} of classwork picked it and will go back to ${picked === 1 ? "its" : "their"} type’s category.`);
    const ok = await confirmAction({
      title: `Delete the category “${c.name}”?`,
      message: [...parts, "Scores aren’t changed. Undo brings it back."].join(" "),
      confirmLabel: "Delete category",
    });
    if (ok) await deleteCategory(c.id);
  }

  whileConnected(section, "datachange", () => refresh());
  whileConnected(section, "settingschange", (e) => ["categories", "all"].includes(e.detail?.name) && refresh());
  refresh();
  return section;
}
