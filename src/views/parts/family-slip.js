// A folder's Family slip window: half a page to send home. Choices on the
// left, the slip itself on the right, as it prints.
//
// The slip looks like the other half-page slips (slips.js): the name row,
// a small heading, then the text. The family keeps the left side; the right
// side is cut off and sent back, and starts the same way. Rules that keep
// it looking like one thing:
// - every section is a small heading and its text
// - a sentence's translation goes under it; a short label's goes beside it
// - writing lines run the whole width, the same distance apart
// - spare room becomes more writing lines, then larger type (fitFamily)
//
// Students' names print only if a class is chosen, and never in student view.

import { h, fill, autoGrow, keyCaps } from "../../ui/dom.js";
import { keyFor } from "../../ui/keyboard.js";
import { bindText } from "../../ui/autosave.js";
import { announce, cantDo } from "../../ui/toolbar.js";
import { isStudentView } from "../../ui/student-view.js";
import { pastedImage, fetchImage } from "../../ui/paste-image.js";
import { listClasses, listStudents, sortStudents, classLabel } from "../../data/classes.js";
import { listLanguages } from "../../data/languages.js";
import { readImage } from "../../data/questions.js";
import { saveUnit } from "../../data/classwork.js";
import { familyRows } from "../../data/translations.js";
import { PARTS, partsIn, newFamilySlip, familySlipSettings, saveFamilySlipSettings } from "../../data/family-slip.js";
import { languageField, loadPrintLanguage, rememberPrintLanguage, below, beside } from "./print-language.js";
import { openWindow } from "./folder-windows.js";

// ── The slip on paper ──
const line = () => h("div", { class: "family-line", "aria-hidden": "true" });
const heading = (tr, text) => h("p", { class: "slip-type" }, beside(tr, text));
const section = (tr, title, ...content) => h("div", { class: "family-section" }, heading(tr, title), content);
const blank = (tr, label, value) => h("span", { class: "slip-blank" }, h("span", { class: "slip-blank-label" }, beside(tr, label)), h("span", { class: "slip-blank-line" }, value ?? ""));

// student: { name, className }, or null for blank lines.
function familySlip({ unit, slip, settings, tr, student, src }) {
  const { parts } = settings;
  const on = (group) => partsIn(group).filter((p) => parts[p.id]);
  const writes = on("The student writes");
  const ticks = on("The family sends back").filter((p) => p.id !== "comment");
  const reply = ticks.length || parts.comment;
  const making = parts.making && slip.making.trim();
  const ask = parts.ask && slip.ask.trim();
  const contact = parts.contact && settings.contact.trim();
  const picture = parts.image && slip.image;
  return h(
    "div",
    { class: `family-slip${reply ? " has-reply" : ""}` },
    h(
      "div",
      { class: "family-side" },
      h("div", { class: "slip-blanks" }, blank(tr, "Name", student?.name), blank(tr, "Class", student?.className)),
      h(
        "div",
        { class: "family-top" },
        h(
          "div",
          {},
          heading(tr, "For your family"),
          h("p", { class: "slip-question" }, unit.title?.trim() || "", below(tr, tr.of(unit, "title"))),
          making ? h("p", { class: "family-text" }, making, below(tr, tr.of(slip, "making"))) : null,
        ),
        picture ? h("img", { src, alt: "" }) : null,
      ),
      ask ? section(tr, "Ask your child", h("p", { class: "family-text" }, ask, below(tr, tr.of(slip, "ask")))) : null,
      writes.length
        ? h("div", { class: "family-section family-writes", style: `--parts: ${writes.length}` }, heading(tr, "From your child"), writes.map((p) => h("div", { class: "family-prompt" }, h("p", { class: "family-line" }, beside(tr, p.text)), line(), line(), line())))
        : null,
      parts.note ? h("div", { class: "family-section family-writes", style: "--parts: 1" }, heading(tr, "Teacher’s note"), h("div", { class: "family-prompt is-note" }, line(), line())) : null,
      contact ? h("div", { class: "family-contact" }, heading(tr, "Contact"), h("p", {}, contact)) : null,
    ),
    reply
      ? h(
          "div",
          { class: "family-side family-reply" },
          h("div", { class: "slip-blanks" }, blank(tr, "Name", student && `${student.name} · ${student.className}`)),
          student ? null : h("div", { class: "slip-blanks" }, blank(tr, "Class")),
          section(tr, "Family reply", h("p", { class: "family-text" }, "Cut here and send back.", below(tr, tr.word("Cut here and send back.")))),
          ticks.length ? h("ul", { class: "family-ticks" }, ticks.map((p) => h("li", {}, h("span", { class: "family-box", "aria-hidden": "true" }), h("span", {}, p.text, below(tr, tr.word(p.text)))))) : null,
          parts.comment ? h("p", { class: "family-text" }, "Comments, in any language", below(tr, tr.word("Comments, in any language"))) : null,
          parts.comment ? h("div", { class: "family-comment", "aria-hidden": "true" }, Array.from({ length: 12 }, line)) : null,
        )
      : null,
  );
}

// Use the half page well, the same on every slip printed together: the most
// writing lines that fit, then the largest type; smaller type only when one
// line each is still too much. Measured off screen at the printed size.
// Answers false if it doesn't fit even then.
function fitFamily(slips) {
  const box = h("div", { class: "slips-print family-measure", "aria-hidden": "true" }, slips);
  document.body.append(box);
  const sides = [...box.querySelectorAll(".family-side")];
  const fits = (lines, scale) => {
    for (const s of slips) {
      s.dataset.lines = lines;
      s.style.setProperty("--slip-scale", scale);
    }
    return sides.every((s) => s.scrollHeight <= s.clientHeight + 1 && s.scrollWidth <= s.clientWidth + 1);
  };
  // Slightly smaller type is worth it for another line to write on.
  let lines = 4;
  let percent = 100;
  while (!fits(lines, percent / 100) && !(lines === 1 && percent <= 60)) {
    if (lines > 1 && percent <= 90) {
      lines--;
      percent = 100;
    } else percent -= 5;
  }
  while (percent >= 100 && percent < 130 && fits(lines, (percent + 5) / 100)) percent += 5;
  const ok = fits(lines, percent / 100);
  // The reply's lines are as far apart as the student's.
  for (const s of slips) {
    const first = s.querySelector(".family-writes .family-line");
    if (first) s.style.setProperty("--pitch", `${first.offsetHeight}px`);
  }
  box.remove();
  return { ok, small: percent < 80 };
}

async function printFamily(slips) {
  const pages = Array.from({ length: Math.ceil(slips.length / 2) }, (_, i) => h("div", { class: "slip-page" }, slips.slice(i * 2, i * 2 + 2)));
  const sheet = h("div", { class: "print-area slips-print" }, pages);
  document.body.append(sheet);
  // Pictures must be ready before the print box takes its picture of the page.
  await Promise.all([...sheet.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000); // in case afterprint doesn't fire
}

// ── The window ──
// translate(slip): opens the Translations window; null without languages.
export async function openFamilySlip({ unit, name, targets, translate, control }) {
  const { autosave } = control;
  const settings = await familySlipSettings();
  const classes = await listClasses();
  const languages = await listLanguages();
  // Not part of the folder until something is written.
  let draft = newFamilySlip(unit, targets);
  const slipNow = () => unit.familySlips?.[0] ?? draft;
  const keep = () => (unit.familySlips ??= [draft]);

  let students = []; // the chosen class's, or none for blank names
  let at = 0;
  let language = null;
  let url = null;
  let urlFor = null;
  const src = () => {
    const { image } = slipNow();
    if (image && urlFor !== image.id) {
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([image.bytes], { type: image.type }));
      urlFor = image.id;
    }
    return url;
  };

  // ── The preview ──
  const paper = h("div", { class: "family-paper slips-print" });
  const stage = h("div", { class: "family-stage", tabindex: "0", role: "region", "aria-label": "Preview" }, paper);
  const status = h("p", { class: "muted small", role: "status" });
  const who = h("span", { class: "small" });
  const step = (by) => {
    at = (at + by + students.length) % students.length;
    drawSlip();
  };
  const stepper = h(
    "div",
    { class: "family-stepper private" },
    h("button", { type: "button", class: "small-button", "aria-label": "Previous student", onclick: () => step(-1) }, "◂"),
    who,
    h("button", { type: "button", class: "small-button", "aria-label": "Next student", onclick: () => step(1) }, "▸"),
  );
  const names = () => (isStudentView() ? [] : students);
  const make = async (list) => {
    const tr = await loadPrintLanguage(language?.value());
    const slips = list.map((student) => familySlip({ unit, slip: slipNow(), settings, tr, student, src: src() }));
    return { slips, fit: fitFamily(slips) };
  };
  let run = 0; // only the newest preview is shown
  async function drawSlip() {
    const mine = ++run;
    const list = names();
    const { slips, fit } = await make(list.length ? list : [null]);
    if (mine !== run) return;
    const slip = slips[list.length ? at : 0];
    fill(paper, slip);
    stepper.hidden = !list.length;
    who.textContent = list.length ? `${list[at].name} · ${at + 1} of ${list.length}` : "";
    scale();
    const sheets = Math.ceil(list.length / 2);
    status.textContent = !fit.ok
      ? "This is too much for half a page. Untick something or shorten the text."
      : fit.small
        ? "The type is getting small. Untick something or shorten the text."
        : list.length
          ? `${list.length} ${list.length === 1 ? "slip" : "slips"} on ${sheets} ${sheets === 1 ? "sheet" : "sheets"}.`
          : "Two slips on a sheet. Choose how many copies in the print box.";
  }
  // As large as the window allows, at the paper's own shape.
  function scale() {
    const slip = paper.firstElementChild;
    if (!slip || !stage.clientWidth) return;
    const s = Math.min(1.2, (stage.clientWidth - 64) / slip.offsetWidth, (stage.clientHeight - 56) / slip.offsetHeight);
    slip.style.transform = `scale(${s})`;
    paper.style.width = `${slip.offsetWidth * s}px`;
    paper.style.height = `${slip.offsetHeight * s}px`;
  }
  const resized = new ResizeObserver(scale);
  resized.observe(stage);

  // ── Picture ──
  let steps = Promise.resolve(); // one change at a time, each its own Undo step
  const changeImage = (label, image) =>
    (steps = steps.then(async () => {
      await autosave.flush();
      keep();
      slipNow().image = image;
      if (image && !settings.parts.image) {
        settings.parts.image = true;
        await saveFamilySlipSettings(settings);
      }
      await saveUnit({ ...unit }, { label });
      drawChoices();
    }));
  async function setImage(source) {
    try {
      if (typeof source === "string") announce("Getting the picture…");
      const image = await readImage(typeof source === "string" ? await fetchImage(source) : source);
      await changeImage(slipNow().image ? "Replace image" : "Add image", image);
      announce("Picture added.");
    } catch (error) {
      cantDo(error.message);
    }
  }
  const picker = h("input", { type: "file", accept: "image/*", hidden: true });
  picker.addEventListener("change", () => {
    if (picker.files[0]) setImage(picker.files[0]);
    picker.value = "";
  });

  // ── Choices ──
  const classMenu = h("select", { id: "family-class" }, h("option", { value: "" }, "Blank lines"), classes.map((c) => h("option", { value: c.id }, classLabel(c))));
  classMenu.addEventListener("change", async () => {
    const id = classMenu.value;
    const list = id ? sortStudents(await listStudents(id)) : [];
    if (classMenu.value !== id) return;
    const className = id ? classLabel(classes.find((c) => c.id === id)) : "";
    students = list.map((s) => ({ name: s.name, className }));
    at = 0;
    await drawSlip();
    if (id && !list.length) status.textContent = "That class has no students yet, so the names are blank.";
  });
  const languageBox = h("div", {});
  async function drawLanguage() {
    language = await languageField(await familyRows(unit, slipNow(), languages), "family-language");
    fill(languageBox, language?.element);
    language?.element.querySelector("select").addEventListener("change", async () => {
      await rememberPrintLanguage(language.value());
      drawSlip();
    });
  }

  const textBox = (id, holder, placeholder, save) => bindText(autoGrow(h("textarea", { id: `family-${id}`, rows: 1, placeholder, "aria-label": PARTS.find((p) => p.id === id).label })), holder, id, { onEdit: drawSlip, autosave: save });
  // How to reach the teacher is a setting: saved on leaving the box.
  const contactSave = { changed() {}, flush: () => saveFamilySlipSettings(settings) };
  const partsBox = h("div", { class: "family-parts" });
  function drawChoices() {
    const slip = slipNow();
    const written = { changed: () => (keep(), autosave.changed()), flush: () => autosave.flush() };
    const extra = {
      making: () => textBox("making", slip, "What students are making and learning", written),
      ask: () => textBox("ask", slip, "A question to ask at home", written),
      contact: () => textBox("contact", settings, "Your email or school app", contactSave),
      image: () =>
        h(
          "span",
          { class: "family-image" },
          h("button", { type: "button", class: "small-button", onclick: () => picker.click() }, slip.image ? "Replace…" : "+ Image"),
          slip.image ? h("button", { type: "button", class: "small-button", onclick: () => changeImage("Delete image", null) }, "Delete") : null,
        ),
    };
    fill(
      partsBox,
      [...new Set(PARTS.map((p) => p.group))].map((group) =>
        h(
          "fieldset",
          {},
          h("legend", { class: "label" }, group),
          partsIn(group).map((p) => {
            const tick = h("input", { type: "checkbox", checked: settings.parts[p.id] });
            tick.addEventListener("change", async () => {
              settings.parts[p.id] = tick.checked;
              drawSlip();
              await saveFamilySlipSettings(settings);
            });
            return h("div", {}, h("label", {}, tick, " ", p.label), extra[p.id]?.());
          }),
        ),
      ),
    );
    drawSlip();
  }

  const print = async () => {
    await control.flush();
    const list = names();
    const { slips, fit } = await make(list.length ? list : [null, null]);
    if (!fit.ok) return cantDo("This is too much for half a page. Untick something or shorten the text.");
    await printFamily(slips);
  };
  const translateNow = async () => {
    keep(); // the translations are kept on the slip, so it has to be saved
    autosave.changed();
    await control.flush();
    await translate(slipNow());
    await drawLanguage();
    drawSlip();
  };
  const translateButton = translate ? h("button", { type: "button", id: "family-translate", class: "small-button", onclick: translateNow }, "Translations… ", keyCaps(keyFor("classwork-translate"))) : null;
  const printButton = h("button", { type: "button", id: "family-print", class: "small-button", onclick: print }, "Print… ", keyCaps(keyFor("classwork-print-slips")));

  await drawLanguage();
  drawChoices();
  document.addEventListener("studentviewchange", drawSlip);
  return openWindow({
    id: "u-family",
    title: "Family slip",
    name,
    hint: "Saves as you type. Paste or drop a picture anywhere here.",
    buttons: h("span", { class: "goals-dt-buttons" }, translateButton, printButton),
    body: [
      h("div", { class: "vocab-choices" }, languageBox, h("div", { class: "form-row private" }, h("label", { for: classMenu.id }, "Names"), classMenu), stepper, status, partsBox, picker),
      stage,
    ],
    keyId: "classwork-family",
    onKey: (key) => {
      if (key === keyFor("classwork-print-slips")) return printButton.click(), true;
      if (translateButton && key === keyFor("classwork-translate")) return translateButton.click(), true;
      return false;
    },
    control,
    // After Undo: the saved slip and settings, drawn again.
    reload: async () => {
      draft = newFamilySlip(unit, targets);
      Object.assign(settings, await familySlipSettings());
      await drawLanguage();
      drawChoices();
    },
    afterOpen: (dialog) => {
      const take = (event, data) => {
        const source = pastedImage(data);
        if (!source) return; // text: as usual
        event.preventDefault();
        setImage(source);
      };
      dialog.addEventListener("paste", (event) => take(event, event.clipboardData));
      dialog.addEventListener("dragover", (event) => [...(event.dataTransfer?.types ?? [])].some((t) => ["Files", "text/uri-list"].includes(t)) && event.preventDefault());
      dialog.addEventListener("drop", (event) => take(event, event.dataTransfer));
      dialog.querySelector("select, textarea").focus();
      drawSlip();
    },
    beforeClose: async () => {
      run++;
      resized.disconnect();
      document.removeEventListener("studentviewchange", drawSlip);
      await steps;
      await autosave.flush();
      if (url) URL.revokeObjectURL(url);
    },
  });
}
