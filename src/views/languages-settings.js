// Settings section: the languages student materials are translated into.

import { h, fill, whileConnected } from "../ui/dom.js";
import { announce } from "../ui/toolbar.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { translatorState } from "../ui/translator.js";
import { LANGUAGE_CHOICES, listLanguages, addLanguage, removeLanguage } from "../data/languages.js";

const OTHER = "other";

export function languagesSection() {
  const list = h("ul", { class: "plain-list flag-list", "aria-label": "Languages" });
  const choose = h("select", { id: "language-add" });
  const section = h(
    "section",
    { class: "panel", id: "languages", "aria-labelledby": "languages-heading" },
    h("h2", { class: "label", id: "languages-heading" }, "Languages"),
    h("p", { class: "small" }, "Optional: languages your students and families read. Once you add one, folders and classwork in Plans get a Translations button for their questions, objectives and targets."),
    h("p", { class: "muted small" }, "You can always type or paste a translation. Chrome on a computer can also translate for you, on the computer itself: the text isn’t sent anywhere."),
    list,
    h("div", { class: "form-row" }, h("label", { for: "language-add" }, "Add a language"), choose),
  );

  async function draw() {
    const languages = await listLanguages();
    const states = await Promise.all(languages.map((l) => translatorState(l.code)));
    fill(
      list,
      languages.length ? null : h("li", { class: "muted small" }, "No languages yet."),
      languages.map((l, i) =>
        h(
          "li",
          { class: "flag-row category-row" },
          h("span", {}, l.name),
          h("span", { class: "muted small" }, states[i] === "no" ? "type or paste translations in this browser" : "this browser can translate it"),
          h("button", { type: "button", class: "note-delete", "aria-label": `Remove ${l.name}`, title: `Remove ${l.name}`, onclick: () => remove(l) }, "×"),
        ),
      ),
    );
    fill(
      choose,
      h("option", { value: "" }, "Choose…"),
      LANGUAGE_CHOICES.filter((c) => !languages.some((l) => l.code === c.code)).map((c) => h("option", { value: c.code }, c.name)),
      h("option", { value: OTHER }, "Another language…"),
    );
  }

  choose.addEventListener("change", async () => {
    let picked = { code: choose.value };
    if (!choose.value) return;
    if (choose.value === OTHER) {
      choose.value = "";
      const values = await openFormDialog({
        title: "Another language",
        fields: [{ name: "language", label: "Language", required: true }],
        submitLabel: "Add",
        validate: (v) => (v.language.trim() ? null : "Type the language first."),
      });
      if (!values) return;
      picked = { name: values.language };
    }
    await addLanguage(picked);
  });

  // Nothing is lost (translations stay with their text), so no confirm box.
  async function remove(l) {
    await removeLanguage(l.code);
    announce(`Removed ${l.name}. Its translations are kept, and show again if you add it back.`);
  }

  whileConnected(section, "datachange", draw);
  whileConnected(section, "settingschange", draw);
  draw();
  return section;
}
