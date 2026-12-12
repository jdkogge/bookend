// Setup section "Materials": material sets ("Clay": clay, slip, clay
// tools, mats), added to a folder or classwork in Plans in one go;
// remembered materials (first written on a Teach Out line on a day with
// no folder, or added here); and materials that can't share the tables
// ("pencils" not with "clay"), which Teach warns about. The data is in
// data/materials.js.

import { h, nameBox, fill, keyed, whileConnected, enterSaves } from "../ui/dom.js";
import { announce } from "../ui/toolbar.js";
import { getAll } from "../data/db.js";
import { linesOf } from "./parts/checklist.js";
import { loadMaterialSets, addSet, changeSet, moveSet, deleteSet, addApart, deleteApart, addKnown, forgetKnown, setMaterials, unique, sameMaterial } from "../data/materials.js";

export function materialsSection() {
  const list = h("ol", { class: "plain-list mat-sets", "aria-label": "Material sets" });
  const knownList = h("ul", { class: "plain-list mat-known", "aria-label": "Remembered materials" });
  const knownBox = nameBox({ id: "mat-known-add", class: "flag-name-input", "aria-label": "Add a material", placeholder: "Add a material" });
  const addOne = async () => {
    const text = knownBox.value.trim();
    if (!text) return;
    if (known.some((n) => sameMaterial(n, text))) {
      announce(`${text} is already known.`);
    } else await addKnown(text);
    knownBox.value = "";
    knownBox.focus();
  };
  enterSaves(knownBox, addOne);
  const apartList = h("ul", { class: "plain-list mat-apart", "aria-label": "Materials not used together" });
  // Menus of the materials in the sets and in Plans (the names Teach knows).
  // "From" narrows both to one set or one folder (its own materials and its
  // classwork's), so the menus stay short as Plans grows. A pair made this
  // way still counts everywhere: pairs are names, not tied to the folder.
  const from = h("select", { id: "mat-apart-from", "aria-label": "Materials from" });
  const first = h("select", { id: "mat-apart-a", "aria-label": "Material" });
  const second = h("select", { id: "mat-apart-b", "aria-label": "Not with this material" });
  from.addEventListener("change", () => fillMenus());
  let known = [];
  let sources = []; // [{ key, label, items }]
  const fillMenus = () => {
    const was = from.value;
    fill(
      from,
      h("option", { value: "" }, "All materials"),
      sources.map((s) => h("option", { value: s.key, selected: s.key === was }, s.label)),
    );
    const names = sources.find((s) => s.key === from.value)?.items ?? known;
    for (const [menu, words] of [[first, "Pick a material"], [second, "Pick another"]]) {
      const had = menu.value;
      fill(menu, h("option", { value: "" }, names.length ? words : "No materials yet"), names.map((n) => h("option", { value: n, selected: n === had }, n)));
    }
  };
  const addPair = async () => {
    if (!first.value || !second.value) return announce("Pick both materials.");
    if (first.value === second.value) return announce("Pick two different materials.");
    await addApart(first.value, second.value);
    first.value = "";
    second.value = "";
    first.focus();
  };
  const section = h(
    "section",
    { class: "panel", id: "materials", "aria-labelledby": "materials-heading" },
    h("h2", { class: "label", id: "materials-heading" }, "Materials"),
    h(
      "p",
      { class: "small" },
      keyed("The materials Teach’s Out and Away lines know (and finish with {key:Tab}): every folder’s and classwork’s in Plans, plus the ones here. A new material on an Out line is added to the folder’s Main materials, or listed under Remembered on a day with no folder."),
    ),
    h("h3", { class: "label" }, "Sets"),
    h("p", { class: "small" }, "Optional: the materials a kind of work needs, like a Clay set or a Drawing set, one material per line. In Plans, add a whole set to a folder or a piece of classwork at once. On Teach, a set’s name puts all of it out or away."),
    list,
    h("div", { class: "button-row" }, h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add material set")),
    h("h3", { class: "label" }, "Remembered"),
    h("p", { class: "small" }, "Materials that aren’t in a set or in Plans. Remove a typo with its ×."),
    knownList,
    h("div", { class: "button-row" }, knownBox),
    h("h3", { class: "label" }, "Not used together"),
    h("p", { class: "small" }, "Materials that shouldn’t be on the tables at the same time. Teach warns when a script has both out, in any folder. The menus list the materials in your sets and in Plans; pick a set or folder under From to see only its materials."),
    apartList,
    h("div", { class: "mat-apart-add" }, h("label", { class: "small", for: "mat-apart-from" }, "From"), from, first, h("span", { class: "small" }, "not with"), second, h("button", { type: "button", class: "small-button", onclick: addPair }, "Add")),
  );

  let data = { sets: [], apart: [] };
  let focusId = null; // a new set's name box, focused once drawn

  async function refresh() {
    data = await loadMaterialSets();
    const units = await getAll("units");
    const items = await getAll("assignments");
    const sorted = (names) => unique(names).sort((a, b) => a.localeCompare(b));
    known = sorted([...setMaterials(data), ...[...units, ...items].flatMap((r) => linesOf(r.materials))]);
    const folders = units
      .map((u) => ({ key: `folder:${u.id}`, label: `${u.title || "Untitled folder"} (folder)`, items: sorted([u, ...items.filter((i) => i.unitId === u.id)].flatMap((r) => linesOf(r.materials))) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    sources = [
      ...data.sets.map((s) => ({ key: `set:${s.id}`, label: `${s.name} (set)`, items: sorted(linesOf(s.items)) })),
      ...folders,
    ].filter((s) => s.items.length >= 2);
    fillMenus();
    // Never rebuilt while something is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    draw();
  }

  function draw() {
    fill(
      list,
      !data.sets.length ? h("li", { class: "muted small" }, "No material sets yet.") : null,
      data.sets.map((set, i) => {
        const name = nameBox({ id: `mat-set-title-${set.id}`, value: set.name, class: "flag-name-input", "aria-label": `Material set ${i + 1}` });
        name.addEventListener("change", () => {
          const text = name.value.trim();
          if (!text) name.value = set.name;
          else if (text !== set.name) changeSet(set.id, { name: text });
        });
        enterSaves(name, () => items.focus());
        const items = h("textarea", { id: `mat-set-items-${set.id}`, rows: Math.max(2, linesOf(set.items).length + 1), "aria-label": `Materials in ${set.name}`, placeholder: "One material per line" }, set.items);
        items.addEventListener("change", () => {
          const text = linesOf(items.value).join("\n");
          if (text !== set.items) changeSet(set.id, { items: text });
        });
        const leave = (el) => el.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));
        leave(name);
        leave(items);
        return h(
          "li",
          { class: "mat-set" },
          h(
            "div",
            { class: "flag-row" },
            name,
            h("button", { type: "button", class: "small-button", "aria-label": `Move ${set.name} up`, disabled: i === 0, onclick: () => moveSet(set.id, -1) }, "↑"),
            h("button", { type: "button", class: "small-button", "aria-label": `Move ${set.name} down`, disabled: i === data.sets.length - 1, onclick: () => moveSet(set.id, 1) }, "↓"),
            h("button", { type: "button", class: "note-delete", "aria-label": `Delete ${set.name}`, title: "Delete", onclick: () => remove(set) }, h("span", { "aria-hidden": "true" }, "×")),
          ),
          items,
        );
      }),
    );
    const box = focusId && list.querySelector(`#mat-set-title-${CSS.escape(focusId)}`);
    if (box) {
      focusId = null;
      box.focus();
      box.select();
    }
    fill(
      knownList,
      !data.known?.length ? h("li", { class: "muted small" }, "None yet.") : null,
      (data.known ?? []).map((name) =>
        h(
          "li",
          { class: "checklist-item" },
          h("span", {}, name),
          h("button", { type: "button", class: "note-delete checklist-remove", "aria-label": `Remove ${name}`, title: "Remove", onclick: () => forgetKnown(name) }, "×"),
        ),
      ),
    );
    fill(
      apartList,
      !data.apart.length ? h("li", { class: "muted small" }, "None yet.") : null,
      data.apart.map(([a, b], i) =>
        h(
          "li",
          { class: "checklist-item" },
          h("span", {}, h("strong", {}, a), " not with ", h("strong", {}, b)),
          h("button", { type: "button", class: "note-delete checklist-remove", "aria-label": `Remove ${a} not with ${b}`, title: "Remove", onclick: () => deleteApart(i) }, "×"),
        ),
      ),
    );
  }

  async function add() {
    const set = await addSet(`Set ${data.sets.length + 1}`);
    focusId = set.id;
    await refresh();
  }

  // Plans keep their own copy of a set's materials, so nothing else changes.
  async function remove(set) {
    await deleteSet(set.id);
    announce(`Deleted the set “${set.name}”. Materials already added in Plans stay. {key:undo} brings it back.`);
  }

  whileConnected(section, "datachange", () => refresh());
  whileConnected(section, "settingschange", (e) => ["materialSets", "all"].includes(e.detail?.name) && refresh());
  refresh();
  return section;
}
