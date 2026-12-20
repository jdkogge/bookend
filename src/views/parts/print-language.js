// Printing (and slides) in English only, or with a translation under it.
//
// loadPrintLanguage(code) answers what the printing code asks for words:
//   { code, name, of(record, field), word(english) }
//     of:   the record's saved translation (see data/translations.js) or null
//     word: a fixed word's translation (see data/print-words.js) or null
// ENGLISH_ONLY answers null to everything, so there's one way to print.

import { h, fill } from "../../ui/dom.js";
import { getSetting, setSetting } from "../../data/db.js";
import { listLanguages } from "../../data/languages.js";
import { printWords } from "../../data/print-words.js";
import { translationOf, isStale } from "../../data/translations.js";

export const ENGLISH_ONLY = { code: null, name: null, of: () => null, word: () => null };

export async function loadPrintLanguage(code) {
  const language = code && (await listLanguages()).find((l) => l.code === code);
  if (!language) return ENGLISH_ONLY;
  const fixed = await printWords(code);
  return { ...language, of: (record, field) => translationOf(record, code, field)?.text.trim() || null, word: (english) => fixed[english] || null };
}

const langOf = (tr) => (tr.code?.startsWith("x-") ? null : tr.code);
// The translation on its own line under the English, smaller.
export const below = (tr, text) => (text ? h("span", { class: "tr-below", lang: langOf(tr), dir: "auto" }, text) : null);
// A fixed word with its translation beside it: "Name / Nombre".
export const beside = (tr, english) => {
  const text = tr.word(english);
  return text ? [english, " / ", h("span", { class: "tr-beside", lang: langOf(tr), dir: "auto" }, text)] : english;
};

// What's not ready in this language, or "". rows: from unitRows/itemRows.
function gapText(rows, language) {
  const missing = rows.filter((r) => !r.translations[language.code]).length;
  const old = rows.filter((r) => isStale(r.translations[language.code], r.english)).length;
  const parts = [];
  if (missing) parts.push(`${missing} ${missing === 1 ? "text has" : "texts have"} no ${language.name} yet (shown in English only).`);
  if (old) parts.push(`${old} ${old === 1 ? "translation is" : "translations are"} older than the English.`);
  return parts.length ? `Here: ${parts.join(" ")} Translations… in Plans fixes this.` : "";
}

// The Language menu for a print window, starting on the last choice, or
// null when there are no languages. rows: the texts that may print.
// Answers { element, value() }.
export async function languageField(rows, id = "print-language") {
  const languages = await listLanguages();
  if (!languages.length) return null;
  const saved = await getSetting("printLanguage", "");
  // Each text once, and not a classwork's title when its question prints instead.
  const asked = new Set(rows.filter((r) => r.field === "prompt").map((r) => r.id));
  const texts = [...new Map(rows.filter((r) => !(r.field === "title" && asked.has(r.id))).map((r) => [r.key, r])).values()];
  const menu = h(
    "select",
    { id },
    h("option", { value: "" }, "English only"),
    languages.map((l) => h("option", { value: l.code, selected: l.code === saved }, `English and ${l.name}`)),
  );
  const note = h("p", { class: "muted small", role: "status" });
  const update = () => {
    const language = languages.find((l) => l.code === menu.value);
    fill(note, language ? gapText(texts, language) : null);
  };
  menu.addEventListener("change", update);
  update();
  return { element: h("div", { class: "form-row" }, h("label", { for: id }, "Language"), menu, note), value: () => menu.value };
}

export const rememberPrintLanguage = (code) => setSetting("printLanguage", code);

// For printing that has no window of its own: asks only when the teacher
// has languages. Answers a print language, or null when cancelled.
export async function askPrintLanguage(title, rows) {
  const field = await languageField(rows);
  if (!field) return ENGLISH_ONLY;
  const code = await new Promise((resolve) => {
    let answer = null;
    const cancel = h("button", { type: "button", onclick: () => dialog.close() }, "Cancel");
    const go = h("button", { type: "submit", class: "button-strong" }, "Print");
    const form = h("form", { method: "dialog" }, h("h2", { id: "print-language-title" }, title), field.element, h("div", { class: "dialog-actions" }, cancel, go));
    const dialog = h("dialog", { "aria-labelledby": "print-language-title" }, form);
    form.addEventListener("submit", () => (answer = field.value()));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    go.focus();
  });
  if (code === null) return null;
  await rememberPrintLanguage(code);
  return loadPrintLanguage(code);
}
