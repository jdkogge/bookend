// The Translations window: the English on the left, a box for the
// translation on the right, one language at a time. Opened from a folder
// (its title, objectives and targets) or classwork (its title, question
// and targets).
//
// Any translation can be typed or pasted. Where the browser can translate
// (see ui/translator.js), buttons fill the boxes in for checking. Where it
// can't, the English is copied as one numbered list for any translator, and
// the translated list is pasted back (see data/translation-list.js).
// Closing it, with Done or Esc, saves everything as one Undo step.

import { h, fill, autoGrow, keyed } from "../../ui/dom.js";
import { isMac } from "../../ui/selection.js";
import { translatorState, startTranslator, hasTranslator } from "../../ui/translator.js";
import { numberedList, readNumberedList } from "../../data/translation-list.js";
import { isStale, saveTranslations, applyTranslations } from "../../data/translations.js";

let lastCode = null; // the language used last, offered first

// rows: from data/translations.js. records: the ones open on screen,
// updated in place. Answers true if anything was saved.
export function openTranslations({ name, rows, languages, records = [] }) {
  return new Promise((resolve, reject) => {
    let code = languages.some((l) => l.code === lastCode) ? lastCode : languages[0].code;
    let state = "no"; // can the browser translate this language?
    let busy = false;
    let open = true;
    const edits = new Map(); // "code|row key" → { row, code, text, from }
    const translators = new Map(); // code → a started translator
    const nameOf = (c) => languages.find((l) => l.code === c).name;

    const now = (row, c = code) => edits.get(`${c}|${row.key}`) ?? row.translations[c] ?? null;
    const set = (row, c, text) => edits.set(`${c}|${row.key}`, { row, code: c, text, from: row.english });

    const picker = h("select", { id: "translation-language" }, languages.map((l) => h("option", { value: l.code, selected: l.code === code }, l.name)));
    const all = h("button", { type: "button", onclick: () => translate(emptyRows()) }, "Translate empty boxes");
    const copy = h("button", { type: "button", onclick: copyEnglish }, "Copy the English");
    const paste = h("button", { type: "button", onclick: pasteButton }, "Paste translations");
    const help = h("p", { class: "muted small" });
    const chromeNote = h("p", { class: "muted small translation-chrome" }, "Chrome on a computer translates most languages with one click, and works offline once it has downloaded the language.");
    const status = h("p", { class: "small translation-status", role: "status" });
    const list = h("ul", { class: "plain-list translation-rows" });
    const done = h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done");
    const emptyRows = () => rows.filter((r) => !now(r)?.text.trim());
    // Empty, or older than its English: what copying takes and pasting fills.
    const needsText = (r) => !now(r)?.text.trim() || isStale(now(r), r.english);
    const pasted = new Map(); // "code|row key" → what a paste put there, so pasting again can replace it
    let parts = []; // each row's { refresh } for the language showing

    function draw() {
      parts = rows.map((row, i) => {
        const id = `translation-${i}`;
        const box = autoGrow(h("textarea", { id, rows: 1, dir: "auto", lang: code.startsWith("x-") ? null : code, "aria-label": `${nameOf(code)} for: ${row.english}` }));
        const note = h("p", { class: "small translation-note" });
        const button = h("button", { type: "button", class: "small-button", onclick: () => translate([row]) });
        const stillFine = h("button", { type: "button", class: "small-button", onclick: () => { set(row, code, box.value); refresh(); box.focus(); } }, "It’s still right");
        const refresh = () => {
          const t = now(row);
          const old = isStale(t, row.english) && Boolean(t.text.trim());
          if (box.value !== (t?.text ?? "")) {
            box.value = t?.text ?? "";
            box.fit?.();
          }
          fill(note, old ? ["The English has changed. It was: “", t.from, "” ", stillFine] : null);
          note.hidden = !old;
          button.hidden = state === "no";
          button.disabled = busy;
          button.textContent = t?.text.trim() ? "Translate again" : "Translate";
          button.setAttribute("aria-label", `${button.textContent}: ${row.english}`);
        };
        box.addEventListener("input", () => {
          set(row, code, box.value);
          refresh();
          refreshTop();
        });
        return {
          refresh,
          element: h("li", { class: "translation-row" }, h("div", {}, h("p", { class: "label" }, row.label), h("p", { class: "translation-english" }, row.english)), h("div", {}, box, note, button)),
        };
      });
      fill(list, parts.map((p) => p.element));
      refreshAll();
    }

    function refreshTop() {
      all.hidden = state === "no";
      all.disabled = busy || !emptyRows().length;
      copy.hidden = paste.hidden = state !== "no";
      copy.disabled = !rows.some(needsText);
    }

    function refreshAll() {
      refreshTop();
      // A language typed in by hand isn't one Chrome knows.
      chromeNote.hidden = state !== "no" || hasTranslator() || code.startsWith("x-");
      fill(
        help,
        state === "no"
          ? `This browser can’t translate ${nameOf(code)} by itself. Copy the English, paste it into any translator, then copy the result and paste it back here. Or type in the boxes.`
          : "Translated on this computer; nothing is sent anywhere. Check the wording before students see it.",
      );
      parts.forEach((p) => p.refresh());
    }

    async function showLanguage(c) {
      code = lastCode = c;
      state = "no";
      draw();
      const found = await translatorState(c);
      if (!open || code !== c) return;
      state = found;
      refreshAll();
    }

    async function copyEnglish() {
      const which = rows.map((row, i) => ({ row, number: i + 1, text: row.english })).filter((e) => needsText(e.row));
      try {
        await navigator.clipboard.writeText(numberedList(which));
        status.textContent = `Copied ${which.length}. Paste into a translator, and keep the numbers in [ ].`;
      } catch {
        status.textContent = "The browser didn’t allow copying. Type the translations in the boxes instead.";
      }
    }

    async function pasteButton() {
      const c = code;
      let text;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        if (open) fill(status, keyed(`The browser didn’t allow that. Click in any box and press {key:${isMac ? "Meta" : "Ctrl"}+v} instead.`));
        return;
      }
      if (!open || code !== c) return;
      if (!pasteList(text)) status.textContent = "No numbered translations to paste. Copy the English, translate it, and copy the whole result with its [1], [2]…";
    }

    // Puts a translated list in its boxes. False if the text isn't one.
    function pasteList(text) {
      const found = readNumberedList(text, rows.length);
      if (!found.size) return false;
      if ([...found].every(([number, t]) => t === rows[number - 1].english)) {
        status.textContent = `That’s still the English. Translate it to ${nameOf(code)} first, then copy the result.`;
        return true;
      }
      let filled = 0;
      for (const [number, t] of found) {
        const row = rows[number - 1];
        const key = `${code}|${row.key}`;
        // Keep what was typed or corrected.
        if (!needsText(row) && now(row).text !== pasted.get(key)) continue;
        set(row, code, t);
        pasted.set(key, t);
        filled += 1;
      }
      const kept = found.size - filled;
      status.textContent = `Filled ${filled}.${kept ? ` Kept ${kept} already written.` : ""} Check the wording before students see it.`;
      refreshAll();
      return true;
    }
    // Pasting the list into any one box fills them all.
    list.addEventListener("paste", (event) => {
      if (pasteList(event.clipboardData?.getData("text/plain") ?? "")) event.preventDefault();
    });

    async function translate(which) {
      if (busy) return;
      const c = code; // the teacher may switch languages meanwhile
      busy = true;
      refreshAll();
      status.textContent = state === "download" ? `Getting ${nameOf(c)} ready (only needed once)…` : "Translating…";
      try {
        if (!translators.has(c)) {
          const started = await startTranslator(c, (percent) => open && (status.textContent = `Getting ${nameOf(c)} ready (only needed once)… ${percent}%`));
          if (!open) return started.destroy?.();
          translators.set(c, started);
        }
        status.textContent = "Translating…";
        for (const row of which) {
          const before = now(row, c)?.text ?? "";
          const text = await translators.get(c).translate(row.english);
          if (!open) return;
          // Typed in while it was working: keep what was typed.
          if ((now(row, c)?.text ?? "") === before) set(row, c, text);
          refreshAll();
        }
        status.textContent = which.length === 1 ? "Translated. Check the wording." : `Translated ${which.length}. Check the wording.`;
      } catch (error) {
        console.warn("Translation failed:", error);
        if (open) status.textContent = "The browser couldn’t translate this. Try again, or type or paste the translation.";
      } finally {
        busy = false;
        if (open) refreshAll();
      }
    }

    // What's different from what was saved.
    const changes = () =>
      [...edits.values()].filter((e) => {
        const saved = e.row.translations[e.code];
        return e.text.trim() !== (saved?.text ?? "") || (e.text.trim() && e.from !== saved?.from);
      });
    const saveIfLeaving = () => changes().length && saveTranslations(changes());
    window.addEventListener("pagehide", saveIfLeaving);

    picker.addEventListener("change", () => {
      status.textContent = "";
      showLanguage(picker.value);
    });
    const dialog = h(
      "dialog",
      { "aria-labelledby": "translations-title", class: "translations-dialog" },
      h("h2", { id: "translations-title" }, "Translations ", h("span", { class: "muted" }, name)),
      h(
        "div",
        { class: "translation-top" },
        h("div", { class: "translation-main" }, h("div", { class: "translation-tools" }, h("label", { for: picker.id }, "Language"), picker, all, copy, paste), help),
        chromeNote,
      ),
      status,
      list,
      h("div", { class: "dialog-actions" }, done),
    );
    dialog.addEventListener("close", async () => {
      open = false;
      window.removeEventListener("pagehide", saveIfLeaving);
      translators.forEach((t) => t.destroy?.());
      dialog.remove();
      try {
        const changed = changes();
        applyTranslations(changed, records);
        if (changed.length) await saveTranslations(changed);
        resolve(changed.length > 0);
      } catch (error) {
        reject(error);
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    showLanguage(code);
    list.querySelector("textarea")?.focus();
  });
}
