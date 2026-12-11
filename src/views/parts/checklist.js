// A checklist kept in a plain text field, one entry per line (Plans'
// materials and links). Ticking an entry crosses it out; the ticked lines
// are listed in a second field (e.g. materialsDone), so the text itself
// stays as it was and still reads well on the Day view and in backups.
//
//   renderChecklist(box, { id: "u-mat", record: unit, prop: "materials",
//     doneProp: "materialsDone", onChange, addLabel: "Add material" });
//
// doneProp: null makes a plain list (links): no checkboxes. Lines that
// hold a web address show it as a link. Each entry has a × (on hover or
// focus) to take it off; "+ Add" saves on Enter.
//
// sets: true (materials) adds a menu to add a whole material set from
// Setup (data/materials.js), shown once a set exists.

import { h, fill, enterSaves } from "../../ui/dom.js";
import { announce } from "../../ui/toolbar.js";
import { cachedMaterialSets, sameMaterial } from "../../data/materials.js";

export const linesOf = (text) =>
  String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const URL = /(https?:\/\/\S+)/;

// "Weaving slides https://…" → the words, then the address as a link.
function withLinks(line) {
  const parts = line.split(URL).filter(Boolean);
  return parts.map((part) =>
    URL.test(part) ? h("a", { href: part, target: "_blank", rel: "noopener noreferrer" }, parts.length === 1 ? part : "link") : part,
  );
}

export function renderChecklist(box, { id, record, prop, doneProp = null, onChange, addLabel = "Add", emptyText = "None yet", sets = false }) {
  const lines = linesOf(record[prop]);
  const done = new Set(doneProp ? record[doneProp] ?? [] : []);
  const save = (nextLines, nextDone = done) => {
    record[prop] = nextLines.join("\n");
    if (doneProp) record[doneProp] = [...nextDone].filter((line) => nextLines.includes(line));
    onChange();
    renderChecklist(box, { id, record, prop, doneProp, onChange, addLabel, emptyText, sets });
  };
  // Keep the add box (and what's typed in it) across redraws.
  const input = box.checklistInput ?? h("input", { type: "text", id: `${id}-add`, class: "checklist-add", placeholder: `+ ${addLabel}`, "aria-label": addLabel, autocomplete: "off" });
  if (!box.checklistInput) {
    box.checklistInput = input;
    enterSaves(input, () => {
      const words = input.value.trim();
      if (!words) return;
      input.value = "";
      box.checklistSave([...linesOf(box.checklistRecord[box.checklistProp]), words]);
      box.checklistInput.focus();
    });
  }
  box.checklistSave = save;
  box.checklistRecord = record;
  box.checklistProp = prop;

  const entry = (line, i) => {
    const remove = h(
      "button",
      { type: "button", class: "note-delete checklist-remove", "aria-label": `Remove ${line}`, title: "Remove", onclick: () => save(lines.filter((_, j) => j !== i)) },
      "×",
    );
    if (!doneProp) return h("li", { class: "checklist-item" }, h("span", {}, withLinks(line)), remove);
    const boxId = `${id}-${i}`;
    const check = h("input", { type: "checkbox", id: boxId, checked: done.has(line) });
    check.addEventListener("change", () => {
      const next = new Set(done);
      if (check.checked) next.add(line);
      else next.delete(line);
      save(lines, next);
      box.querySelector(`#${CSS.escape(boxId)}`)?.focus();
    });
    return h("li", { class: `checklist-item pick-item${done.has(line) ? " done" : ""}` }, check, h("label", { for: boxId }, withLinks(line)), remove);
  };
  const hadFocus = box.contains(document.activeElement) && document.activeElement === input;
  fill(
    box,
    lines.length ? h("ul", { class: "plain-list checklist" }, lines.map(entry)) : h("p", { class: "muted small" }, emptyText),
    input,
    sets ? setPicker(id, lines, save) : null,
  );
  if (hadFocus) input.focus();
}

// "+ Add a set…": adds a material set's materials not listed yet.
function setPicker(id, lines, save) {
  const list = cachedMaterialSets().sets.filter((s) => linesOf(s.items).length);
  if (!list.length) return null;
  const pick = h(
    "select",
    { id: `${id}-set`, class: "checklist-set small", "aria-label": "Add a material set" },
    h("option", { value: "" }, "+ Add a set…"),
    list.map((s) => h("option", { value: s.id }, s.name)),
  );
  pick.addEventListener("change", () => {
    const set = list.find((s) => s.id === pick.value);
    if (!set) return;
    const added = linesOf(set.items).filter((m) => !lines.some((l) => sameMaterial(l, m)));
    save([...lines, ...added]);
    announce(added.length ? `Added ${added.length} from “${set.name}”.` : `Everything in “${set.name}” is already listed.`);
  });
  return pick;
}
