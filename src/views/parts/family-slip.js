// A folder's Family slip window: half a page to send home. What it says is
// in a few plain text boxes on the left (an empty one leaves that part
// off); the slip itself is on the right, as it prints.
//
// The family keeps the left side; the right side is cut off and sent back.
// What keeps it calm to read:
// - no headings: the title, the message, then lines to write on
// - with two languages, each is a block of its own, not mixed line by line.
//   The teacher picks which is on top and larger
// - writing lines run the whole width, the same distance apart
// - spare room becomes more writing lines, then larger type (fitFamily)
//
// Students' names print only if a class is chosen, and never in student view.
// With a class chosen, each student's slip can be in their home language
// (set on the Students tab): the same English, with that family's language.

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
import { familyRows, translationOf, isStale } from "../../data/translations.js";
import { words as targetWords } from "../../data/target-words.js";
import { linesOf, familyTargets, newFamilySlip, savedFamilySlip, familySlipSettings, saveFamilySlipSettings } from "../../data/family-slip.js";
import { languageField, loadPrintLanguage, rememberPrintLanguage } from "./print-language.js";
import { openWindow } from "./folder-windows.js";
import { openFamilyReplies } from "./family-replies.js";

// ── The slip on paper ──
const line = () => h("div", { class: "family-line", "aria-hidden": "true" });

// A text's translation, unless the English has changed since: families must
// not read two different things.
function current(tr, record, field) {
  const t = tr.code ? translationOf(record, tr.code, field) : null;
  return t && !isStale(t, record[field]) ? t.text.trim() || null : null;
}

// The message: a paragraph for each line, and bullets for lines starting
// with "-" (or a pasted bullet).
function messageParts(text) {
  const parts = [];
  for (const l of linesOf(text)) {
    const bullet = l.match(/^[-–—•*]\s*(.+)$/)?.[1];
    if (!bullet) parts.push(h("p", { class: "family-text", dir: "auto" }, l));
    else if (parts.at(-1)?.tagName === "UL") parts.at(-1).append(h("li", { dir: "auto" }, bullet));
    else parts.push(h("ul", { class: "family-bullets" }, h("li", { dir: "auto" }, bullet)));
  }
  return parts;
}

// student: { name, className }, or null for blank lines.
function familySlip({ unit, slip, targets, settings, tr, student, src }) {
  // Both languages of a text, the chosen one first: [{ text, lang }].
  const both = (english, other) => {
    const list = [{ text: english, lang: "en" }];
    if (other) list[settings.first === "other" ? "unshift" : "push"]({ text: other, lang: tr.code.startsWith("x-") ? null : tr.code });
    return list;
  };
  const words = (english) => both(english, tr.word(english));
  const second = (t) => t && h("span", { class: "family-second", lang: t.lang, dir: "auto" }, t.text);
  const first = (t) => h("span", { lang: t.lang, dir: "auto" }, t.text);
  const beside = (english) => {
    const [a, b] = words(english);
    return [first(a), b ? [" ", second(b)] : null];
  };
  const blank = (label, value) => h("p", { class: "family-blank" }, h("span", {}, beside(label)), h("span", { class: "family-blank-line" }, value ?? ""));

  // The title, message and success criteria: a block for each language,
  // with only what's written in it.
  const criteria = slip.criteria ? familyTargets(unit, targets) : [];
  const block = (lang, title, making, heading, list) =>
    title || making || list.length
      ? {
          lang,
          content: [
            title ? h("p", { class: "family-title", dir: "auto" }, title) : null,
            making ? messageParts(making) : null,
            list.length ? h("div", {}, h("p", { class: "family-criteria" }, heading), h("ul", { class: "family-bullets" }, list.map((t) => h("li", { dir: "auto" }, t)))) : null,
          ],
        }
      : null;
  const many = targetWords().Many;
  const blocks = [
    block("en", unit.title?.trim(), slip.making.trim(), many, criteria.map((t) => t.text.trim())),
    tr.code ? block(tr.code.startsWith("x-") ? null : tr.code, current(tr, unit, "title"), current(tr, slip, "making"), tr.word(many) ?? many, criteria.map((t) => current(tr, t, "text")).filter(Boolean)) : null,
  ].filter(Boolean);
  if (settings.first === "other") blocks.reverse();
  const messages = blocks.map((b, i) => h("div", { class: `family-message${i ? " family-second" : ""}`, lang: b.lang, dir: "auto" }, b.content));

  const prompts = slip.work === "lines" ? linesOf(settings.prompts) : [];
  const replies = slip.reply ? linesOf(settings.replies) : [];
  const contact = settings.contact.trim();
  const { image } = slip;
  return h(
    "div",
    { class: `family-slip${replies.length ? " has-reply" : ""}` },
    h(
      "div",
      { class: "family-side" },
      h("div", { class: "family-blanks" }, blank("Name", student?.name), blank("Class", student?.className)),
      // (Its shape is given, so the slip measures right before the picture loads.)
      h("div", { class: "family-top" }, image ? h("img", { src, alt: "", style: `--ratio: ${image.width / image.height}` }) : null, messages),
      prompts.length ? h("div", { class: "family-writes" }, prompts.map((p) => h("div", { class: "family-prompt" }, h("p", { class: "family-line" }, h("span", {}, beside(p))), line(), line(), line()))) : null,
      slip.work === "draw" ? h("div", { class: "family-draw" }, beside("My drawing")) : null,
      contact ? h("p", { class: "family-contact" }, beside("Contact"), "  ", contact) : null,
    ),
    replies.length
      ? h(
          "div",
          { class: "family-side family-reply" },
          h("div", {}, blank("Name", student?.name), blank("Class", student?.className)),
          h("p", {}, words("Cut here and send back.").map((t, i) => h("span", { class: `family-under${i ? " family-second" : ""}`, lang: t.lang, dir: "auto" }, t.text))),
          h("ul", { class: "family-ticks" }, replies.map((r) => h("li", {}, h("span", { class: "family-box", "aria-hidden": "true" }), h("span", {}, words(r).map((t, i) => h("span", { class: `family-under${i ? " family-second" : ""}`, lang: t.lang, dir: "auto" }, t.text)))))),
          h("div", { class: "family-comment" }, h("p", { class: "family-line" }, h("span", {}, beside("Comments"))), Array.from({ length: 12 }, line)),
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
const HOME = "home"; // the Language menu's choice for each student's own

// getTargets(): every success criterion, as they are now.
// translate(rows): opens the Translations window; null without languages.
export async function openFamilySlip({ unit, name, getTargets, translate, control }) {
  const { autosave } = control;
  const settings = await familySlipSettings();
  const classes = await listClasses();
  const languages = await listLanguages();
  // Not part of the folder until something is written.
  let draft = newFamilySlip(unit, getTargets());
  const slipNow = () => savedFamilySlip(unit, getTargets()) ?? draft;
  const keep = () => (unit.familySlips ??= [draft]);
  // The settings save when leaving a box, each its own Undo step.
  let unsaved = false;
  const settingsSave = {
    changed: () => (unsaved = true),
    flush: async () => {
      if (!unsaved) return;
      unsaved = false;
      await saveFamilySlipSettings(settings);
    },
  };

  let students = []; // the chosen class's, or none for blank names
  let byHome = true; // each student's home language, when the class has any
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
  const gapNote = h("p", { class: "small", role: "status" });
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
  const isHome = () => language?.value() === HOME;
  const codeFor = (student) => (isHome() ? student?.home ?? "" : language?.value() ?? "");
  const languageName = (code) => languages.find((l) => l.code === code)?.name;
  const make = async (list) => {
    const loaded = new Map();
    for (const code of new Set(list.map(codeFor))) loaded.set(code, await loadPrintLanguage(code));
    const slips = list.map((student) => familySlip({ unit, slip: slipNow(), targets: getTargets(), settings, tr: loaded.get(codeFor(student)), student, src: src() }));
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
    who.textContent = list.length ? [list[at].name, isHome() ? languageName(codeFor(list[at])) ?? "English" : null, `${at + 1} of ${list.length}`].filter(Boolean).join(" · ") : "";
    scale();
    // What prints in English only, and why.
    const codes = [...new Set((list.length ? list : [null]).map(codeFor))].filter(Boolean);
    const rows = codes.length ? await rowsNow() : [];
    if (mine !== run) return;
    const gaps = codes
      .map((code) => {
        const missing = rows.filter((r) => !r.translations[code]?.text.trim() || isStale(r.translations[code], r.english));
        return { name: languageName(code), labels: [...new Set(missing.map((r) => (r.store === "words" ? "short lines" : r.label.toLowerCase())))].join(", ") };
      })
      .filter((g) => g.labels);
    gapNote.textContent = !gaps.length
      ? ""
      : isHome()
        ? `English only for now. ${gaps.map((g) => `${g.name}: ${g.labels}.`).join(" ")} Translations… fixes this.`
        : `English only for now: ${gaps[0].labels}. The ${gaps[0].name} is missing, or older than the English. Translations… fixes this.`;
    const sheets = Math.ceil(list.length / 2);
    status.textContent = !fit.ok
      ? "This is too much for half a page. Shorten the text or take out a line."
      : fit.small
        ? "The type is getting small. Shorten the text or take out a line."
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
    // (A language taken out of Setup counts as not set.)
    students = list.map((s) => ({ name: s.name, className, home: languages.some((l) => l.code === s.homeLanguage) ? s.homeLanguage : "" }));
    at = 0;
    await drawLanguage();
    await drawSlip();
    if (id && !list.length) status.textContent = "That class has no students yet, so the names are blank.";
  });
  const languageBox = h("div", { class: "family-language" });
  const rowsNow = () => familyRows(unit, slipNow(), settings, getTargets(), languages);
  async function drawLanguage() {
    language = await languageField([], "family-language");
    if (!language) return fill(languageBox, null);
    const menu = language.element.querySelector("select");
    if (names().some((s) => s.home)) {
      menu.append(h("option", { value: HOME }, "Each student’s own"));
      if (byHome) menu.value = HOME;
    }
    const option = (value, text) => h("option", { value, selected: settings.first === value }, text);
    const first = h("select", { id: "family-first" });
    const firstRow = h("div", { class: "form-row" }, h("label", { for: first.id }, "Larger, on top"), first);
    const showFirst = () => {
      firstRow.hidden = !language.value();
      fill(first, option("english", "English"), option("other", isHome() ? "Home language" : languageName(language.value()) ?? ""));
    };
    first.addEventListener("change", async () => {
      settings.first = first.value;
      drawSlip();
      await saveFamilySlipSettings(settings);
    });
    menu.addEventListener("change", async () => {
      showFirst();
      // The home languages are the usual choice for a class with any, so
      // only another choice is remembered.
      if (menu.querySelector(`[value="${HOME}"]`)) byHome = isHome();
      if (!isHome()) await rememberPrintLanguage(language.value());
      drawSlip();
    });
    showFirst();
    fill(languageBox, language.element, gapNote, firstRow);
  }

  // The student's part and the part to send back: this folder's own choice.
  const choose = (field, value) =>
    (steps = steps.then(async () => {
      await autosave.flush();
      keep();
      slipNow()[field] = value;
      drawChoices();
      document.getElementById(`family-${field}`)?.focus();
      await saveUnit({ ...unit }, { label: "Change family slip" });
    }));
  const choice = (label, field, options) => {
    const menu = h("select", { id: `family-${field}` }, options.map(([value, text]) => h("option", { value: String(value), selected: slipNow()[field] === value }, text)));
    menu.addEventListener("change", () => choose(field, options.find(([value]) => String(value) === menu.value)[0]));
    return h("div", { class: "form-row" }, h("label", { for: menu.id }, label), menu);
  };

  const textBox = (label, holder, field, placeholder, save) => {
    const id = `family-${field}`;
    const box = bindText(autoGrow(h("textarea", { id, rows: 1, placeholder })), holder, field, { onEdit: drawSlip, autosave: save });
    return h("div", { class: "form-row" }, h("label", { for: id }, label), box);
  };
  const textsBox = h("div", { class: "family-texts" });
  function drawChoices() {
    const slip = slipNow();
    const written = { changed: () => (keep(), autosave.changed()), flush: () => autosave.flush() };
    fill(
      textsBox,
      textBox("Message", slip, "making", "What students are making. Start a line with - for a bullet.", written),
      familyTargets(unit, getTargets()).length ? choice(targetWords().Many, "criteria", [[true, "Listed under the message"], [false, "Not on the slip"]]) : null,
      h(
        "div",
        { class: "family-image" },
        h("button", { type: "button", class: "small-button", onclick: () => picker.click() }, slip.image ? "Replace picture…" : "+ Picture"),
        slip.image ? h("button", { type: "button", class: "small-button", "aria-label": "Delete picture", onclick: () => changeImage("Delete image", null) }, "×") : null,
      ),
      choice("Student’s part", "work", [["lines", "Lines to write on"], ["draw", "Space to draw"], ["none", "None"]]),
      slip.work === "lines" ? textBox("Starts of their lines, one per line", settings, "prompts", "Nothing: no lines to write on", settingsSave) : null,
      choice("Part to send back", "reply", [[true, "Yes"], [false, "No"]]),
      slip.reply ? textBox("Boxes to tick, one per line", settings, "replies", "Nothing: no part to cut off", settingsSave) : null,
      textBox("How to reach you", settings, "contact", "Your email or school app", settingsSave),
    );
    drawSlip();
  }

  const print = async () => {
    await control.flush();
    await settingsSave.flush();
    const list = names();
    const { slips, fit } = await make(list.length ? list : [null, null]);
    if (!fit.ok) return cantDo("This is too much for half a page. Shorten the text or take out a line.");
    await printFamily(slips);
  };
  const translateNow = async () => {
    keep(); // the translations are kept on the slip, so it has to be saved
    autosave.changed();
    await control.flush();
    await settingsSave.flush();
    await translate(await rowsNow());
    await drawLanguage();
    drawSlip();
  };
  const translateButton = translate ? h("button", { type: "button", id: "family-translate", class: "small-button", onclick: translateNow }, "Translations… ", keyCaps(keyFor("classwork-translate"))) : null;
  // Checking in what came back, starting on the class chosen here.
  const openReplies = async () => {
    if (isStudentView()) return cantDo("Replies are hidden in student view.");
    await control.flush();
    await settingsSave.flush();
    await openFamilyReplies({ unit, name, classId: classMenu.value || null, control: {} });
    repliesButton.focus();
  };
  const repliesButton = h("button", { type: "button", id: "family-open-replies", class: "small-button private", onclick: openReplies }, "Replies… ", keyCaps(keyFor("classwork-replies")));
  const printButton = h("button", { type: "button", id: "family-print", class: "small-button", onclick: print }, "Print… ", keyCaps(keyFor("classwork-print-slips")));

  await drawLanguage();
  drawChoices();
  // (Without names there are no home languages either.)
  const viewChanged = async () => {
    await drawLanguage();
    drawSlip();
  };
  document.addEventListener("studentviewchange", viewChanged);
  return openWindow({
    id: "u-family",
    title: "Family slip",
    name,
    hint: "Saves as you type. An empty box leaves that part off. Paste or drop a picture anywhere here.",
    buttons: h("span", { class: "goals-dt-buttons" }, repliesButton, translateButton, printButton),
    body: [
      h("div", { class: "vocab-choices" }, h("div", { class: "form-row private" }, h("label", { for: classMenu.id }, "Names"), classMenu), stepper, languageBox, textsBox, status, picker),
      stage,
    ],
    keyId: "classwork-family",
    onKey: (key) => {
      if (key === keyFor("classwork-replies")) return openReplies(), true;
      if (key === keyFor("classwork-print-slips")) return printButton.click(), true;
      if (translateButton && key === keyFor("classwork-translate")) return translateButton.click(), true;
      return false;
    },
    control,
    // After Undo: the saved slip and settings, drawn again.
    reload: async () => {
      draft = newFamilySlip(unit, getTargets());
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
      [...dialog.querySelectorAll("select, textarea")].find((el) => el.getClientRects().length)?.focus();
      drawSlip();
    },
    beforeClose: async () => {
      run++;
      resized.disconnect();
      document.removeEventListener("studentviewchange", viewChanged);
      await steps;
      await autosave.flush();
      await settingsSave.flush();
      if (url) URL.revokeObjectURL(url);
    },
  });
}
