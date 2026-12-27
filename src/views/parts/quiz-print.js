// Printing a quiz or test (step 6 of the translation and assessments
// plan; approved as mockups/quiz-print.html, Jesse, 2026-12-22).
//
//   openQuizPrint(item): asks what to print (student copy, answer key or
//   both), the language, and whether each question gets a score box,
//   then prints on letter paper, always light.
//
// The answer key is the same pages with the answers filled in, so it can
// sit beside a scan. Mixed-up orders (matching answers, a word bank) are
// worked out from the question's id, not at random, so the key always
// agrees with the student copy and a reprint comes out the same.
// Multiple choice keeps the order it was written in ("All of the above"
// stays last).

import { h } from "../../ui/dom.js";
import { getSetting, setSetting, write } from "../../data/db.js";
import { questionsOf, pointsOf, mixedUp, hasBlankSpace, SPACE_INCHES } from "../../data/questions.js";
import { itemName } from "../../data/classwork.js";
import { itemRows, questionRows } from "../../data/translations.js";
import { cantDo } from "../../ui/toolbar.js";
import { languageField, rememberPrintLanguage, loadPrintLanguage, below, beside } from "./print-language.js";

const letter = (n) => String.fromCharCode(65 + n);
const pts = (n) => `${n} ${n === 1 ? "pt" : "pts"}`;

// ── One question, printed ──
function printQuestion(q, n, { key, boxes, tr, image }) {
  const said = (record, field = "text") => below(tr, tr.of(record, field));
  const filled = (on, ...kids) => h("span", { class: on ? "is-filled" : null }, ...kids);
  const text = () => h("p", { class: "quiz-q-text" }, q.text?.trim() ?? "", said(q));
  const kids = [];
  switch (q.kind) {
    case "choice": {
      const choices = (q.choices ?? []).filter((c) => c.text?.trim());
      kids.push(text());
      if (choices.filter((c) => c.right).length > 1) kids.push(h("p", { class: "quiz-hint" }, beside(tr, "Choose all that apply.")));
      if (image) kids.push(image);
      kids.push(
        h("ol", { class: "quiz-choices" }, choices.map((c, i) => {
          const on = key && c.right;
          return h("li", {}, h("span", { "aria-hidden": "true" }, on ? "●" : "○"), filled(on, `${letter(i)}.`), filled(on, c.text.trim(), said(c)));
        })),
      );
      break;
    }
    case "true-false":
      kids.push(text());
      if (image) kids.push(image);
      kids.push(
        h("ol", { class: "quiz-choices is-row" }, [["True", true], ["False", false]].map(([word, value]) => {
          const on = key && q.answer === value;
          return h("li", {}, h("span", { "aria-hidden": "true" }, on ? "●" : "○"), filled(on, beside(tr, word)));
        })),
      );
      break;
    case "matching": {
      const pairs = (q.pairs ?? []).filter((p) => p.text?.trim() || p.match?.trim());
      const answers = [...pairs.map((p) => ({ id: p.id, text: p.match ?? "", record: p, field: "match" })), ...(q.extras ?? []).filter((x) => x.text?.trim()).map((x) => ({ id: x.id, text: x.text, record: x, field: "text" }))];
      const shown = mixedUp(answers, q.id);
      kids.push(text());
      if (image) kids.push(image);
      kids.push(
        h(
          "div",
          { class: "quiz-match" },
          h("ol", { class: "quiz-match-left" }, pairs.map((p, i) =>
            h("li", {}, h("span", { class: "quiz-answer-line" }, key ? filled(true, letter(shown.findIndex((a) => a.id === p.id))) : ""), h("span", {}, `${i + 1}.`), h("span", {}, p.text?.trim() ?? "", said(p))))),
          h("ol", { class: "quiz-match-right" }, shown.map((a, i) => h("li", {}, h("span", {}, `${letter(i)}.`), h("span", {}, a.text.trim(), said(a.record, a.field))))),
        ),
      );
      break;
    }
    case "blank": {
      const parts = (q.text ?? "").split(/(\[[^\]]*\])/);
      kids.push(
        h("p", { class: "quiz-q-text quiz-fill" }, parts.map((part) =>
          part.startsWith("[") && part.endsWith("]") ? h("span", { class: "quiz-blank" }, key ? filled(true, part.slice(1, -1).trim()) : "\u00a0") : part)),
      );
      const other = tr.of(q, "text");
      if (other) kids.push(below(tr, other.replace(/\[[^\]]*\]/g, "____")));
      if (image) kids.push(image);
      break;
    }
    case "label": {
      const labels = q.labels ?? [];
      const answers = h("ol", { class: "quiz-label-answers" }, labels.map((l, i) =>
        h("li", {}, h("span", {}, `${i + 1}.`), h("span", { class: "quiz-answer-line" }, key ? filled(true, l.text?.trim() ?? "") : ""))));
      const words = labels.filter((l) => l.text?.trim());
      const bank = q.wordBank && !key && words.length
        ? h("div", { class: "quiz-word-bank" }, h("span", { class: "quiz-word-bank-title" }, beside(tr, "Word bank")),
            mixedUp(words, `${q.id}:bank`).map((l) => { const other = tr.of(l, "text"); return h("span", {}, l.text.trim(), other ? [" (", h("span", { class: "tr-beside" }, other), ")"] : null); }))
        : null;
      kids.push(text());
      if (image) {
        image.append(...labels.map((l, i) => h("span", { class: "quiz-spot", style: `left: ${l.x * 100}%; top: ${l.y * 100}%`, "aria-hidden": "true" }, String(i + 1))));
        // Full width: the answer lines go under the picture; otherwise beside it.
        kids.push(h("div", { class: `quiz-label-row is-${q.image.size}` }, image, h("div", {}, answers, bank)));
      } else kids.push(answers, bank);
      break;
    }
    default: {
      // Short answer, extended response and sketch: writing lines or blank space, or on the key the sample answer.
      kids.push(text());
      if (image) kids.push(image);
      const sample = q.sample?.trim();
      kids.push(
        key && sample
          ? h("p", { class: "quiz-sample" }, h("span", { class: "quiz-small-label" }, "Sample answer: "), sample)
          : hasBlankSpace(q)
            ? h("div", { class: "quiz-space", style: `height: ${q.spaceInches || SPACE_INCHES}in` })
            : h("div", { class: "quiz-lines" }, Array.from({ length: Math.max(1, q.lines ?? 3) }, () => h("div", { class: "quiz-line" }))),
      );
    }
  }
  const points = Number(q.points) || 0;
  return h(
    "div",
    { class: "quiz-q", "data-question": q.id },
    h("span", { class: "quiz-q-num num" }, `${n}.`),
    h("div", { class: "quiz-q-body" }, kids),
    h("span", { class: "quiz-q-points num" }, boxes && !key ? scoreBox(points) : pts(points)),
  );
}
const scoreBox = (out) => h("span", { class: "quiz-score-box" }, h("span", { class: "quiz-score-line" }), ` / ${out}`);

// The picture at the width it prints, or null. urls: freed after printing.
function printImage(q, urls) {
  const image = q.image;
  if (!image?.bytes) return null;
  const url = URL.createObjectURL(new Blob([image.bytes], { type: image.type }));
  urls.push(url);
  return h("div", { class: `quiz-image is-${image.size ?? "half"}` }, h("img", { src: url, alt: image.alt ?? "" }));
}

// One copy: the student's, or the answer key.
function quizCopy(item, questions, { key, boxes, tr, urls }) {
  const total = pointsOf(questions);
  const title = itemName(item);
  return h(
    "div",
    { class: "quiz-copy" },
    h(
      "div",
      { class: "quiz-head" },
      h("h1", { class: "quiz-title" }, title, below(tr, tr.of(item, "title"))),
      h("p", { class: "quiz-total num" }, boxes && !key ? scoreBox(total) : `${total} `, " ", beside(tr, "points")),
      key
        ? h("p", { class: "quiz-key-banner" }, "Answer key · don’t hand out")
        : h("div", { class: "quiz-blanks" }, ["Name", "Date", "Class"].map((word) => h("span", { class: `quiz-blank-field is-${word.toLowerCase()}` }, h("span", {}, beside(tr, word)), h("span", { class: "quiz-blank-line" })))),
    ),
    questions.map((q, i) => printQuestion(q, i + 1, { key, boxes, tr, image: printImage(q, urls) })),
    h("div", { class: "quiz-foot" }, h("span", {}, `${title}${key ? " · Answer key" : ""}`), h("span", { class: "num" }, `${questions.length} ${questions.length === 1 ? "question" : "questions"} · ${total} points`)),
  );
}

// ── Where each question lands on paper ──
// Grades shows a marker beside the question being graded, on the scanned
// pages. The browser decides the page breaks when it prints, so this lays
// the student copy out the same way off screen (7.3in wide: letter paper
// less the 0.6in margins) and works out the breaks itself: a question that
// doesn't fit moves to the next page whole, as when printing. Returns
// { ids, spots: { [questionId]: { page, y } } }: page counts from 0, y is
// how far down the paper the question's number is (0 top, 1 bottom).
const INCH = 96; // CSS pixels in an inch
const MARGIN = 0.6 * INCH;
const PAPER = 11 * INCH;
async function measureLayout(item, { boxes, tr }) {
  const urls = [];
  const box = h(
    "div",
    { class: `quiz-print${tr.code ? " is-bilingual" : ""}`, "aria-hidden": "true", style: `position: absolute; left: -10000px; top: 0; width: ${8.5 * INCH - 2 * MARGIN}px; visibility: hidden; color: #000; background: #fff; font-family: var(--font-body);` },
    quizCopy(item, questionsOf(item), { key: false, boxes, tr, urls }),
  );
  document.body.append(box);
  try {
    await Promise.all([...box.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
    const top = box.getBoundingClientRect().top;
    const room = PAPER - 2 * MARGIN;
    let pageStart = 0;
    let page = 0;
    let push = 0; // how far page breaks have pushed what follows
    const spots = {};
    for (const el of box.querySelectorAll(".quiz-q")) {
      const r = el.getBoundingClientRect();
      let start = r.top - top + push;
      const end = r.bottom - top + push;
      if (end > pageStart + room && start > pageStart) {
        // Doesn't fit: the whole question starts the next page.
        push += pageStart + room - start;
        pageStart += room;
        page += 1;
        start = pageStart;
      }
      const num = el.querySelector(".quiz-q-num").getBoundingClientRect();
      const numMiddle = start + (num.top - r.top) + num.height / 2;
      spots[el.dataset.question] = { page, y: Math.round(((MARGIN + numMiddle - pageStart) / PAPER) * 10000) / 10000 };
    }
    return { ids: questionsOf(item).map((q) => q.id), spots, printedAt: new Date().toISOString() };
  } finally {
    box.remove();
    for (const url of urls) URL.revokeObjectURL(url);
  }
}

// Keep the layout on the assessment (item.printLayout), not as an Undo
// step: printing isn't an edit. The item object passed in (perhaps an open
// editor's) gets it too, so a later save doesn't drop it.
async function keepLayout(item, layout) {
  item.printLayout = layout;
  await write(["assignments"], async (tx) => {
    const store = tx.objectStore("assignments");
    const saved = await store.get(item.id);
    if (saved) await store.put({ ...saved, printLayout: layout });
  }, { undoable: false });
}

// Print now. what: "student", "key" or "both" (the key last).
export async function printQuiz(item, { what = "student", boxes = true, tr }) {
  const questions = questionsOf(item);
  if (what !== "key") {
    try {
      await keepLayout(item, await measureLayout(item, { boxes, tr }));
    } catch (error) {
      console.warn("Couldn’t work out where the questions print:", error); // the marker in Grades just won't show
    }
  }
  const urls = [];
  const copies = [];
  if (what !== "key") copies.push(quizCopy(item, questions, { key: false, boxes, tr, urls }));
  if (what !== "student") copies.push(quizCopy(item, questions, { key: true, boxes, tr, urls }));
  const sheet = h("div", { class: `print-area quiz-print${tr.code ? " is-bilingual" : ""}` }, copies);
  const pageSize = h("style", {}, "@page { size: letter portrait; margin: 0.6in; }");
  document.head.append(pageSize);
  document.body.append(sheet);
  // Pictures must be ready before the print box takes its picture of the page.
  await Promise.all([...sheet.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  document.body.classList.add("printing");
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    document.body.classList.remove("printing");
    sheet.remove();
    pageSize.remove();
    for (const url of urls) URL.revokeObjectURL(url);
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000); // in case afterprint doesn't fire
}

// The print window, then printing. Choices are remembered (setting "quizPrint").
export async function openQuizPrint(item) {
  const questions = questionsOf(item);
  if (!questions.length) return cantDo("This assessment has no questions yet. Press {key:classwork-questions} to write them.");
  const saved = { what: "student", boxes: true, ...(await getSetting("quizPrint", {})) };
  const rows = [...itemRows(item, []).filter((r) => r.field === "title"), ...questionRows(item)];
  const language = await languageField(rows, "quiz-print-language");
  const whatMenu = h(
    "select",
    { id: "quiz-print-what" },
    [["student", "Student copy"], ["key", "Answer key"], ["both", "Both (the key last)"]].map(([value, label]) => h("option", { value, selected: value === saved.what }, label)),
  );
  const boxesBox = h("input", { type: "checkbox", id: "quiz-print-boxes", checked: saved.boxes });
  const answer = await new Promise((resolve) => {
    let chosen = null;
    const go = h("button", { type: "submit", class: "button-strong" }, "Print…");
    const form = h(
      "form",
      { method: "dialog" },
      h("h2", { id: "quiz-print-title" }, "Print · ", itemName(item)),
      h("p", { class: "muted small" }, "Your browser’s print box opens next (Save as PDF works there)."),
      h("div", { class: "form-row" }, h("label", { for: "quiz-print-what" }, "Print"), whatMenu),
      language?.element,
      h("div", { class: "form-row" }, h("label", {}, boxesBox, " Score box beside each question")),
      h("div", { class: "dialog-actions" }, h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"), go),
    );
    const dialog = h("dialog", { "aria-labelledby": "quiz-print-title" }, form);
    form.addEventListener("submit", () => (chosen = { what: whatMenu.value, boxes: boxesBox.checked, code: language?.value() ?? "" }));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(chosen);
    });
    document.body.append(dialog);
    dialog.showModal();
    go.focus();
  });
  if (!answer) return;
  await setSetting("quizPrint", { what: answer.what, boxes: answer.boxes });
  if (language) await rememberPrintLanguage(answer.code);
  await printQuiz(item, { ...answer, tr: await loadPrintLanguage(answer.code) });
}

