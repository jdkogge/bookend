// Settings section: note tags. Short labels for students' daily notes
// (Off task, Family contact...), so a student's log can be filtered and
// printed by kind. Starts with a few general ones to rename or delete.

import { h, fill, keyed, whileConnected, enterSaves } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { listNoteTags, addNoteTag, renameNoteTag, moveNoteTag, deleteNoteTag, noteTagUseCount } from "../data/note-tags.js";

export function noteTagsSection() {
  const list = h("ol", { class: "plain-list flag-list", "aria-label": "Note tags" });
  const newTag = h("input", { type: "text", id: "new-note-tag", class: "note-tag-input", autocomplete: "off", "aria-label": "New note tag", placeholder: "New tag" });
  enterSaves(newTag, async () => {
    const name = newTag.value.trim();
    if (!name) return;
    newTag.value = "";
    await addNoteTag(name);
  });

  const section = h(
    "section",
    { class: "panel", id: "note-tags", "aria-labelledby": "note-tags-heading" },
    h("h2", { class: "label", id: "note-tags-heading" }, "Note tags"),
    h(
      "p",
      { class: "small" },
      "Short labels for students’ daily notes, so one student’s notes can be filtered and printed by kind (say, for a behavior plan meeting). Notes don’t need a tag. Pick tags when you write a note on the Students tab.",
    ),
    list,
    h("div", { class: "note-tag-add" }, newTag, h("span", { class: "muted small" }, keyed(" Hit {key:Enter} to add."))),
  );

  let tags = [];

  async function refresh() {
    tags = await listNoteTags();
    // Never rebuilt while a name is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    fill(
      list,
      !tags.length ? h("li", { class: "muted small" }, "No note tags yet.") : null,
      tags.map((tag, i) => {
        const name = h("input", { type: "text", value: tag.name, "aria-label": `Note tag ${i + 1} name`, class: "flag-name-input" });
        name.addEventListener("change", () => {
          const text = name.value.trim();
          if (!text) name.value = tag.name;
          else if (text !== tag.name) renameNoteTag(tag.id, text);
        });
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));
        return h(
          "li",
          { class: "flag-row category-row" },
          name,
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${tag.name} up`, disabled: i === 0, onclick: () => moveNoteTag(tag.id, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${tag.name} down`, disabled: i === tags.length - 1, onclick: () => moveNoteTag(tag.id, 1) }, "↓"),
          h("button", { type: "button", class: "note-delete", title: "Delete", "aria-label": `Delete ${tag.name}`, onclick: () => remove(tag) }, h("span", { "aria-hidden": "true" }, "×")),
        );
      }),
    );
  }

  async function remove(tag) {
    const used = await noteTagUseCount(tag.id);
    const ok = await confirmAction({
      title: `Delete the note tag “${tag.name}”?`,
      message: used ? `It’s on ${used} ${used === 1 ? "note" : "notes"}, and comes off all of them. The notes stay. Undo brings it back.` : "It isn’t on any notes yet.",
      confirmLabel: "Delete note tag",
    });
    if (ok) await deleteNoteTag(tag.id);
  }

  whileConnected(section, "datachange", () => refresh());
  refresh();
  return section;
}
