// The Home language menu on the Students tab, for one student or several at
// once. The choices are the languages in Setup → Languages; with none there,
// it doesn't show. Family slips use it (see parts/family-slip.js).
// About a student, so it's hidden in student view (class "private").

import { h, fill, keyCaps, whileConnected } from "../../ui/dom.js";
import { keyFor } from "../../ui/keyboard.js";
import { announce } from "../../ui/toolbar.js";
import { listLanguages } from "../../data/languages.js";
import { listStudents, saveHomeLanguage } from "../../data/classes.js";

const MIXED = "mixed";

// students: from one class. onSaved: after a choice is saved (optional).
export function homeLanguagePart(students, { onSaved = null } = {}) {
  const ids = students.map((s) => s.id);
  const menu = h("select", { id: "home-language" });
  const el = h("div", { class: "form-row home-language private", hidden: true }, h("label", { for: menu.id }, "Home language ", keyCaps(keyFor("classes-language"))), menu);

  async function draw() {
    const [languages, all] = await Promise.all([listLanguages(), listStudents(students[0].classId)]);
    // One taken out of Setup counts as not set (it's kept, in case it's added back).
    const codes = new Set(all.filter((s) => ids.includes(s.id)).map((s) => (languages.some((l) => l.code === s.homeLanguage) ? s.homeLanguage : "")));
    const mixed = codes.size > 1;
    const now = mixed ? MIXED : [...codes][0] ?? "";
    fill(
      menu,
      mixed ? h("option", { value: MIXED, disabled: true }, "Different languages") : null,
      h("option", { value: "" }, "English, or not set"),
      languages.map((l) => h("option", { value: l.code }, l.name)),
    );
    menu.value = now;
    el.hidden = !languages.length;
  }

  menu.addEventListener("change", async () => {
    const name = menu.value ? menu.selectedOptions[0].textContent : "English, or not set";
    await saveHomeLanguage(ids, menu.value);
    announce(`Home language for ${students.length === 1 ? students[0].name : `${students.length} students`}: ${name}.`);
    onSaved?.();
  });
  whileConnected(el, "datachange", draw);
  whileConnected(el, "settingschange", draw);
  draw();
  return el;
}
