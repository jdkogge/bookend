// The Questions window of a quiz or test (data: data/questions.js): the
// questions listed on the left, the chosen one on the right. Under the
// list, what the blueprint still asks for. Approved as a mockup
// (mockups/quiz-questions.html, Jesse, 2026-12-22). Kept plain like the
// Blueprint window: boxes only show their outline when used.
//
//   await openQuestions({ item, name, autosave, saveStep });
//     saveStep(label): saves the item now, as its own Undo step
//
// Typing saves as you go (quick edits are one Undo step). Adding, deleting
// and moving a question are each their own step. Done or Esc closes it.
// In the list: ↑/↓ the next question, Alt+↑/↓ moves it.

import { h, fill, autoGrow, keyCaps } from "../../ui/dom.js";
import { THINKING, blueprintAreas } from "../../data/blueprint.js";
import { KINDS, asKind, isWritten, newQuestion, newChoice, newPair, newExtra, questionsOf, questionLine, blankAnswers, describeQuestions, stillToWrite } from "../../data/questions.js";

const letter = (n) => String.fromCharCode(65 + n);

// A number typed in a box, kept between 0 and max; null when empty.
function typed(text, { max, whole = false }) {
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n)) return null;
  const kept = Math.min(max, Math.max(0, n));
  return whole ? Math.floor(kept) : Math.round(kept * 100) / 100;
}

export function openQuestions({ item, name: quizName, autosave, saveStep }) {
  item.questions = questionsOf(item);
  const list = () => item.questions;
  let current = 0;

  const totals = h("span", { class: "muted small num questions-totals" });
  const listBox = h("div", { class: "questions-left" });
  const editor = h("div", { class: "questions-right" });

  // ── Adding, deleting and moving: each its own Undo step ──
  // change(list) answers the new list and where to be in it; focus()
  // runs once it's drawn, before saving, so typing can start at once.
  async function setQuestions(change, label, focus) {
    await autosave.flush();
    const { questions, at } = change(list());
    item.questions = questions;
    current = Math.max(0, Math.min(at, questions.length - 1));
    draw();
    focus();
    return saveStep(label);
  }
  const focusList = () => (listBox.querySelector("[aria-current='true']") ?? listBox.querySelector("button"))?.focus();
  const addQuestion = (preset = {}) =>
    setQuestions((qs) => ({ questions: [...qs, newQuestion(preset)], at: qs.length }), "Add question", () => editor.querySelector(".question-text")?.focus());
  const removeQuestion = (q) => setQuestions((qs) => ({ questions: qs.filter((x) => x !== q), at: current }), "Delete question", focusList);
  function moveQuestion(step) {
    const to = current + step;
    if (to < 0 || to >= list().length) return;
    return setQuestions(
      (qs) => {
        const out = [...qs];
        [out[current], out[to]] = [out[to], out[current]];
        return { questions: out, at: to };
      },
      "Move question",
      focusList,
    );
  }
  function pick(i) {
    current = i;
    draw();
  }
  // A small edit: saved soon, merged with the next ones into one step.
  let refreshNote = () => {};
  function edited({ left = true, body = false } = {}) {
    autosave.changed();
    refreshNote();
    if (left) drawLeft();
    if (body) drawEditor();
  }

  // ── Left: the list and what's still to write ──
  function drawLeft() {
    totals.textContent = list().length ? describeQuestions(item) : "";
    const rows = list().map((q, i) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: "question-pick", "aria-current": String(i === current), "data-index": i, onclick: () => pick(i) },
          h("span", { class: "num muted" }, `${i + 1}`),
          h("span", { class: questionLine(q) ? "question-pick-text" : "question-pick-text muted" }, questionLine(q) || "New question"),
          h("span", { class: "num muted", "aria-label": `${q.points ?? 0} points` }, q.points == null ? "–" : String(q.points)),
        ),
      ),
    );
    const todo = stillToWrite(item);
    fill(
      listBox,
      rows.length ? h("ol", { class: "plain questions-list", "aria-label": "Questions" }, rows) : null,
      h("button", { type: "button", class: "questions-add", onclick: () => addQuestion() }, "+ Add question"),
      todo.length
        ? h(
            "div",
            { class: "questions-todo" },
            h("h3", { class: "label" }, "Still to write"),
            h(
              "ul",
              { class: "plain small" },
              todo.map(({ area, level, want, have }) => {
                const what = `${area.name.trim() || "Unnamed area"} · ${level.short}`;
                const done = have >= want;
                return h(
                  "li",
                  { class: done ? "done" : null },
                  h(
                    "button",
                    { type: "button", disabled: done, title: done ? null : "Start a question for this", onclick: () => addQuestion({ areaId: area.id, level: level.id }) },
                    h("span", {}, what),
                    h("span", { class: "num muted" }, done ? "✓ " : "", `${have} of ${want}`),
                  ),
                );
              }),
            ),
          )
        : null,
    );
  }

  listBox.addEventListener("keydown", (event) => {
    const index = event.target.dataset?.index;
    if (index === undefined || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    if (event.altKey) return void moveQuestion(step);
    const to = Number(index) + step;
    if (to < 0 || to >= list().length) return;
    pick(to);
    listBox.querySelector("[aria-current='true']")?.focus();
  });

  // ── Right: the chosen question ──
  const textBox = (value, attributes, onInput) => {
    const box = h("input", { type: "text", class: "plain-box", autocomplete: "off", ...attributes });
    box.value = value ?? "";
    box.addEventListener("input", () => onInput(box.value));
    box.addEventListener("change", () => autosave.flush());
    return box;
  };
  const numberBox = (value, limits, attributes, onInput) => {
    const box = h("input", { type: "number", class: "plain-box question-number num", min: "0", max: String(limits.max), step: limits.whole ? "1" : "any", placeholder: "–", ...attributes });
    box.value = value ?? "";
    box.addEventListener("input", () => onInput(typed(box.value, limits)));
    box.addEventListener("change", () => {
      box.value = typed(box.value, limits) ?? ""; // show what was kept
      autosave.flush();
    });
    return box;
  };
  const deleteButton = (label, onclick) => h("button", { type: "button", class: "note-delete", title: "Delete", "aria-label": label, onclick }, h("span", { "aria-hidden": "true" }, "×"));
  const addButton = (text, onclick) => h("button", { type: "button", class: "questions-add", onclick }, text);
  // Enter in a list of answers goes to the next box; in the last one it
  // adds another, unless that one is still blank.
  function enterGoesDown(box, boxes, add) {
    box.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const all = boxes();
      const next = all[all.indexOf(box) + 1];
      if (next) next.focus();
      else if (box.value.trim()) add();
    });
  }

  function answersFor(q) {
    const right = (pressed, label, onclick) =>
      h("button", { type: "button", class: "question-mark", "aria-pressed": String(pressed), "aria-label": label, title: pressed ? "A right answer" : "Mark as right", onclick }, h("span", { "aria-hidden": "true" }, pressed ? "●" : "○"));
    const focusLast = (selector) => [...editor.querySelectorAll(selector)].pop()?.focus();

    if (q.kind === "choice") {
      const add = () => {
        q.choices.push(newChoice());
        edited({ body: true });
        focusLast(".choice-text");
      };
      const boxes = () => [...editor.querySelectorAll(".choice-text")];
      return [
        h(
          "ul",
          { class: "plain question-answers" },
          q.choices.map((c, n) => {
            const box = textBox(c.text, { class: "plain-box choice-text", "aria-label": `Choice ${letter(n)}`, placeholder: `Choice ${letter(n)}` }, (v) => {
              c.text = v;
              edited({ left: false });
            });
            enterGoesDown(box, boxes, add);
            return h(
              "li",
              {},
              right(c.right, `Choice ${letter(n)} is right`, () => {
                c.right = !c.right;
                edited({ left: false, body: true });
                editor.querySelectorAll(".question-mark")[n]?.focus();
              }),
              box,
              deleteButton(`Delete choice ${letter(n)}`, () => {
                q.choices.splice(n, 1);
                edited({ left: false, body: true });
                (boxes()[Math.min(n, q.choices.length - 1)] ?? editor.querySelector(".questions-add"))?.focus();
              }),
            );
          }),
        ),
        addButton("+ Add choice", add),
      ];
    }
    if (q.kind === "true-false") {
      return h(
        "ul",
        { class: "plain question-answers" },
        [true, false].map((value) =>
          h(
            "li",
            {},
            right(q.answer === value, `${value ? "True" : "False"} is right`, () => {
              q.answer = q.answer === value ? null : value;
              edited({ left: false, body: true });
              editor.querySelector(`.question-mark[aria-label^="${value ? "True" : "False"}"]`)?.focus();
            }),
            h("span", {}, value ? "True" : "False"),
          ),
        ),
      );
    }
    if (q.kind === "matching") {
      const addPair = () => {
        q.pairs.push(newPair());
        edited({ left: false, body: true });
        focusLast(".pair-text");
      };
      const addExtra = () => {
        q.extras.push(newExtra());
        edited({ left: false, body: true });
        focusLast(".extra-text");
      };
      const pairBoxes = () => [...editor.querySelectorAll(".pair-text, .pair-match")];
      const pairs = q.pairs.map((p, n) => {
        const term = textBox(p.text, { class: "plain-box pair-text", "aria-label": `Pair ${n + 1}`, placeholder: "Term" }, (v) => {
          p.text = v;
          edited({ left: false });
        });
        const match = textBox(p.match, { class: "plain-box pair-match", "aria-label": `Pair ${n + 1}, its match`, placeholder: "Its match" }, (v) => {
          p.match = v;
          edited({ left: false });
        });
        // Enter goes term, its match, the next term... and adds a pair
        // after the last match.
        enterGoesDown(term, pairBoxes, addPair);
        enterGoesDown(match, pairBoxes, addPair);
        return h(
          "li",
          {},
          term,
          h("span", { class: "muted", "aria-hidden": "true" }, "─"),
          match,
          deleteButton(`Delete pair ${n + 1}`, () => {
            q.pairs.splice(n, 1);
            edited({ left: false, body: true });
            editor.querySelector(".questions-add")?.focus();
          }),
        );
      });
      const extras = q.extras.map((x, n) => {
        const box = textBox(x.text, { class: "plain-box extra-text", "aria-label": `Extra wrong answer ${n + 1}`, placeholder: "A wrong answer" }, (v) => {
          x.text = v;
          edited({ left: false });
        });
        enterGoesDown(box, () => [...editor.querySelectorAll(".extra-text")], addExtra);
        return h(
          "li",
          {},
          h("span", { class: "muted small" }, "extra"),
          h("span", {}),
          box,
          deleteButton(`Delete extra wrong answer ${n + 1}`, () => {
            q.extras.splice(n, 1);
            edited({ left: false, body: true });
            editor.querySelector(".questions-add")?.focus();
          }),
        );
      });
      return [h("ul", { class: "plain question-pairs" }, pairs, extras), h("div", { class: "button-row" }, addButton("+ Add pair", addPair), addButton("+ Extra wrong answer", addExtra))];
    }
    if (q.kind === "blank") return h("p", { class: "small muted question-key" }, blankKey(q));
    if (isWritten(q.kind)) {
      const sample = autoGrow(h("textarea", { id: "question-sample", rows: 2, class: "plain-box", placeholder: "What a good answer says" }));
      sample.value = q.sample ?? "";
      sample.addEventListener("input", () => {
        q.sample = sample.value;
        edited({ left: false });
      });
      sample.addEventListener("change", () => autosave.flush());
      return [
        h("label", { class: "label", for: "question-sample" }, "Sample answer, for the answer key"),
        sample,
        h(
          "p",
          { class: "small question-lines" },
          h("label", { class: "muted", for: "question-lines" }, "Writing lines "),
          numberBox(q.lines, { max: 40, whole: true }, { id: "question-lines" }, (n) => {
            q.lines = n ?? 1;
            edited({ left: false });
          }),
        ),
      ];
    }
    return null;
  }

  // "Answers: dries, fired", or "" when none are in [brackets] yet.
  function blankKey(q) {
    const answers = blankAnswers(q.text).filter(Boolean);
    return answers.length ? `Answer${answers.length === 1 ? "" : "s"}: ${answers.join(", ")}` : "";
  }

  // Only said when something needs fixing for the answer key.
  function noteFor(q) {
    if (q.kind === "choice" && q.choices.some((c) => c.text.trim()) && !q.choices.some((c) => c.right)) return "No right answer marked yet: click its ○.";
    if (q.kind === "true-false" && q.text.trim() && q.answer == null) return "Mark True or False as the right answer.";
    if (q.kind === "blank" && q.text.trim() && !blankAnswers(q.text).some(Boolean)) return "Put each answer in [brackets], where students fill it in.";
    return "";
  }

  function drawEditor() {
    const q = list()[current];
    if (!q) {
      fill(editor, h("p", { class: "muted" }, "No questions yet."), h("p", {}, h("button", { type: "button", onclick: () => addQuestion() }, "+ Add question")));
      return;
    }
    const n = current + 1;
    const kind = h("select", { class: "plain-box", "aria-label": `Question ${n}: kind` }, KINDS.map((k) => h("option", { value: k.id, selected: k.id === q.kind }, k.label)));
    kind.addEventListener("change", () => {
      item.questions[current] = asKind(q, kind.value);
      edited({ body: true });
      editor.querySelector("select")?.focus();
    });
    const points = numberBox(q.points, { max: 1000 }, { "aria-label": `Question ${n}: points` }, (v) => {
      q.points = v;
      edited();
    });
    const text = autoGrow(h("textarea", { rows: 2, class: "plain-box question-text", "aria-label": `Question ${n}`, placeholder: q.kind === "blank" ? "Clay shrinks as it [dries]." : "Type the question" }));
    text.value = q.text ?? "";
    const note = h("p", { class: "small muted question-note", role: "status" }, noteFor(q));
    refreshNote = () => {
      const text = noteFor(list()[current] ?? {});
      if (note.textContent !== text) note.textContent = text;
    };
    const answers = answersFor(q);
    text.addEventListener("input", () => {
      q.text = text.value;
      edited();
      if (q.kind === "blank") answers.textContent = blankKey(q);
    });
    text.addEventListener("change", () => autosave.flush());

    const areas = blueprintAreas(item);
    const menu = (label, options, value, set) => {
      const box = h(
        "select",
        { class: "plain-box", "aria-label": `Question ${n}: ${label.toLowerCase()}` },
        h("option", { value: "" }, `${label}…`),
        options.map((o) => h("option", { value: o.value, selected: o.value === value }, o.label)),
      );
      box.addEventListener("change", () => {
        set(box.value || null);
        edited();
      });
      return box;
    };
    const known = areas.some((a) => a.id === q.areaId);

    fill(
      editor,
      h(
        "div",
        { class: "question-top" },
        h("span", { class: "label num" }, `Question ${n}`),
        kind,
        h("span", { class: "question-points" }, points, h("span", { class: "muted small" }, " points")),
        deleteButton(`Delete question ${n}`, () => removeQuestion(q)),
      ),
      text,
      answers,
      note,
      h(
        "div",
        { class: "question-tags small" },
        areas.length || q.areaId
          ? menu(
              "Content area",
              [...areas.map((a, i) => ({ value: a.id, label: a.name.trim() || `Content area ${i + 1}` })), ...(q.areaId && !known ? [{ value: q.areaId, label: "An area no longer in the blueprint" }] : [])],
              q.areaId,
              (v) => (q.areaId = v),
            )
          : null,
        menu("Level", THINKING.map((t) => ({ value: t.id, label: t.label })), q.level, (v) => (q.level = v)),
      ),
    );
  }

  function draw() {
    drawLeft();
    drawEditor();
  }

  return new Promise((resolve) => {
    const dialog = h(
      "dialog",
      { class: "questions-dialog", "aria-labelledby": "questions-title" },
      h("div", { class: "questions-head" }, h("h2", { id: "questions-title" }, "Questions ", h("span", { class: "muted" }, quizName)), totals),
      h("div", { class: "questions-cols" }, listBox, editor),
      h(
        "div",
        { class: "dialog-actions" },
        h("span", { class: "muted small questions-keys" }, "In the list: ", keyCaps("ArrowUp"), " ", keyCaps("ArrowDown"), " next · ", keyCaps("Alt+ArrowUp"), " ", keyCaps("Alt+ArrowDown"), " move it"),
        h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done"),
      ),
    );
    dialog.addEventListener("close", async () => {
      dialog.remove();
      await autosave.flush();
      resolve();
    });
    document.body.append(dialog);
    dialog.showModal();
    draw();
    (listBox.querySelector("[aria-current='true']") ?? listBox.querySelector("button")).focus();
  });
}
