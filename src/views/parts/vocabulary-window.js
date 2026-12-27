// The folder's Vocabulary window (mockups/vocabulary.html): a word, what
// it means, and a picture if wanted, a row each, with a blank row at the
// end. Enter goes to the next box. A picture is pasted, dropped or chosen
// onto its row (see ui/paste-image.js).
//
// Typing saves by itself. Deleting a word, and adding or removing a
// picture, are each their own Undo step.

import { h, fill, autoGrow, enterSaves, keyCaps, keyText } from "../../ui/dom.js";
import { keyFor } from "../../ui/keyboard.js";
import { bindText } from "../../ui/autosave.js";
import { announce, cantDo } from "../../ui/toolbar.js";
import { isMac } from "../../ui/selection.js";
import { pastedImage, fetchImage } from "../../ui/paste-image.js";
import { readImage } from "../../data/questions.js";
import { saveUnit } from "../../data/classwork.js";
import { newWord, vocabularyOf, isBlankWord } from "../../data/vocabulary.js";
import { openWindow } from "./folder-windows.js";

const mod = isMac ? "Meta" : "Ctrl"; // for copy and paste

// translate: the Translations… button, or null. print(): Print or slide….
export function openVocabularyWindow({ unit, name, translate, print, control }) {
  const { autosave } = control;
  const list = h("ol", { class: "vocab-rows plain-list" });
  const urls = new Map(); // image id → a local address to show it (freed on close)
  const urlOf = (image) => {
    if (!urls.has(image.id)) urls.set(image.id, URL.createObjectURL(new Blob([image.bytes], { type: image.type })));
    return urls.get(image.id);
  };
  let last = null; // the row last used: where a paste goes when no box has the keyboard

  const find = (id) => vocabularyOf(unit).find((w) => w.id === id);
  // One change of its own, apart from typing: change() edits the folder.
  let steps = Promise.resolve();
  function step(label, change) {
    steps = steps.then(async () => {
      await autosave.flush();
      change();
      draw();
      await saveUnit({ ...unit }, { label });
    });
    return steps;
  }

  // ── Pictures ──
  async function setImage(id, source) {
    try {
      if (typeof source === "string") announce("Getting the picture…");
      const image = await readImage(typeof source === "string" ? await fetchImage(source) : source);
      await step(find(id)?.image ? "Replace image" : "Add image", () => {
        // On the blank row, the picture starts a new word.
        if (!find(id)) unit.vocabulary = [...vocabularyOf(unit), { ...newWord(), id }];
        find(id).image = image;
      });
      announce("Picture added.");
    } catch (error) {
      cantDo(error.message);
    }
  }
  const picker = h("input", { type: "file", accept: "image/*", hidden: true });
  picker.addEventListener("change", () => {
    if (picker.files[0]) setImage(last, picker.files[0]);
    picker.value = "";
  });
  const choose = (id) => {
    last = id;
    picker.click();
  };

  function pictureCell(w) {
    const what = w.word.trim() || "this word";
    if (!w.image) return h("button", { type: "button", class: "vocab-add-image small muted", title: `Paste (${keyText(`${mod}+v`)}) or drop a picture anywhere on this row, or click to choose a file`, "aria-label": `Add an image for ${what}`, onclick: () => choose(w.id) }, "+ Image");
    return h(
      "span",
      { class: "vocab-picture" },
      h("button", { type: "button", class: "vocab-thumb", title: "Replace the image", "aria-label": `Replace the image for ${what}`, onclick: () => choose(w.id) }, h("img", { src: urlOf(w.image), alt: "" })),
      deleteButton(`Delete the image for ${what}`, () => step("Delete image", () => find(w.id) && (find(w.id).image = null))),
    );
  }
  const deleteButton = (label, onclick) => h("button", { type: "button", class: "note-delete", title: label, "aria-label": label, onclick }, "×");

  // ── Rows ──
  // The blank row's word isn't on the list until something is typed in it.
  function rowFor(w, blank = false) {
    const onEdit = () => {
      if (!blank) return;
      blank = false;
      unit.vocabulary = [...vocabularyOf(unit), w];
      meaning.placeholder = "What it means";
      row.classList.remove("is-blank");
      row.after(rowFor(newWord(), true));
    };
    const word = bindText(autoGrow(h("textarea", { id: `vocab-word-${w.id}`, class: "vocab-word", rows: 1, "aria-label": "Word", placeholder: blank ? "Add a word" : "Word" })), w, "word", { onEdit, autosave });
    const meaning = bindText(autoGrow(h("textarea", { id: `vocab-meaning-${w.id}`, rows: 1, "aria-label": "What it means", placeholder: blank ? "" : "What it means" })), w, "meaning", { onEdit, autosave });
    for (const box of [word, meaning])
      enterSaves(box, () => {
        const boxes = [...list.querySelectorAll("textarea")];
        boxes[boxes.indexOf(box) + 1]?.focus();
      });
    const row = h(
      "li",
      { class: `vocab-row${blank ? " is-blank" : ""}`, "data-word": w.id },
      word,
      meaning,
      pictureCell(w),
      h("span", { class: "vocab-delete" }, deleteButton("Delete this word", () => step("Delete word", () => (unit.vocabulary = vocabularyOf(unit).filter((x) => x.id !== w.id))))),
    );
    row.addEventListener("focusin", () => (last = w.id));
    // A click beside the boxes counts too: the keyboard goes to the word.
    row.addEventListener("click", (event) => !event.target.closest("textarea, button") && word.focus());
    return row;
  }

  function draw() {
    const active = document.activeElement;
    const kept = list.contains(active) && active.id ? { id: active.id, at: [active.selectionStart, active.selectionEnd] } : null;
    fill(list, vocabularyOf(unit).map((w) => rowFor(w)), rowFor(newWord(), true));
    const box = kept && document.getElementById(kept.id);
    if (box) {
      box.focus({ preventScroll: true });
      box.setSelectionRange(...kept.at);
    }
  }

  const rowOf = (target) => target.closest?.(".vocab-row")?.dataset.word ?? null;
  const body = h(
    "div",
    { class: "vocab" },
    h("div", { class: "vocab-head label", "aria-hidden": "true" }, h("span", {}, "Word"), h("span", {}, "What it means, in plain words"), h("span", {}, "Image")),
    list,
    picker,
  );
  const printButton = h("button", { type: "button", id: "vocab-print", class: "small-button", onclick: print }, "Print or slide… ", keyCaps(keyFor("classwork-print-slips")));
  draw();

  return openWindow({
    id: "u-vocabulary",
    title: "Vocabulary",
    name,
    hint: `Saves as you type. For a picture: copy one from any website or app {key:${mod}+c}, click anywhere on its row here, and paste {key:${mod}+v}.`,
    buttons: h("span", { class: "goals-dt-buttons" }, translate, printButton),
    body,
    keyId: "classwork-vocabulary",
    onKey: (key) => {
      if (key === keyFor("classwork-print-slips")) return printButton.click(), true;
      if (translate && key === keyFor("classwork-translate")) return translate.click(), true;
      return false;
    },
    control,
    reload: draw,
    afterOpen: (dialog) => {
      dialog.addEventListener("paste", (event) => {
        const source = pastedImage(event.clipboardData);
        if (!source) return; // text: pasted as usual
        event.preventDefault();
        const id = rowOf(event.target) ?? last;
        if (id) setImage(id, source);
        else cantDo("Click the word the picture is for, then paste.");
      });
      const over = (row) => list.querySelectorAll(".vocab-row").forEach((r) => r.classList.toggle("drop-target", r === row));
      list.addEventListener("dragover", (event) => {
        const types = [...(event.dataTransfer?.types ?? [])];
        if (!types.some((t) => ["Files", "text/uri-list"].includes(t))) return;
        event.preventDefault();
        over(event.target.closest(".vocab-row"));
      });
      list.addEventListener("dragleave", (event) => !list.contains(event.relatedTarget) && over(null));
      list.addEventListener("drop", (event) => {
        over(null);
        const source = pastedImage(event.dataTransfer);
        const id = rowOf(event.target);
        if (!source || !id) return;
        event.preventDefault();
        setImage(id, source);
      });
      list.querySelector("textarea").focus();
    },
    beforeClose: async () => {
      await steps;
      // Rows emptied by hand go when the window closes.
      if (vocabularyOf(unit).some(isBlankWord)) {
        unit.vocabulary = vocabularyOf(unit).filter((w) => !isBlankWord(w));
        autosave.changed();
      }
      await autosave.flush();
      for (const url of urls.values()) URL.revokeObjectURL(url);
    },
  });
}
