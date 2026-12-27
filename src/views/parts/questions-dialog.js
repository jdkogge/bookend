// The Questions window of a quiz or test (data: data/questions.js): the
// questions listed on the left, the chosen one on the right. Under the
// list, what the blueprint still asks for. Approved as a mockup
// (mockups/quiz-questions.html, Jesse, 2026-12-22). Kept plain like the
// Blueprint window: boxes only show their outline when used.
//
//   await openQuestions({ item, name, autosave, saveStep, print });
//     saveStep(label): saves the item now, as its own Undo step
//     print(): opens the print window (views/parts/quiz-print.js)
//     vocabulary(): the folder's words, for "Add from vocabulary…"; null
//       when the assessment isn't in a folder
//
// Typing saves as you go (quick edits are one Undo step). Adding, deleting
// and moving a question are each their own step. Done or Esc closes it.
// In the list: ↑/↓ the next question, Alt+↑/↓ moves it.
//
// Any question can have one image (added, pasted or dropped; adding,
// replacing and removing are each their own step). For "Label the image",
// clicking the image places a numbered spot; drag it or use the arrow
// keys to move it.

import { h, fill, autoGrow, keyCaps } from "../../ui/dom.js";
import { THINKING, blueprintAreas } from "../../data/blueprint.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { KINDS, SIZES, asKind, matchingFrom, isWritten, hasBlankSpace, SPACE_INCHES, MAX_SPACE_INCHES, newQuestion, newChoice, newPair, newExtra, newLabel, setLabels, readImage, questionsOf, questionLine, blankAnswers, describeQuestions, stillToWrite } from "../../data/questions.js";

const letter = (n) => String.fromCharCode(65 + n);
const MAX_MATCH = 15; // words in one matching question made from vocabulary

// A number typed in a box, kept between 0 and max; null when empty.
function typed(text, { max, whole = false }) {
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n)) return null;
  const kept = Math.min(max, Math.max(0, n));
  return whole ? Math.floor(kept) : Math.round(kept * 100) / 100;
}

export function openQuestions({ item, name: quizName, autosave, saveStep, print, vocabulary = null }) {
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
  // A matching question made from the folder's words.
  async function addFromVocabulary() {
    const all = vocabulary();
    const words = all.filter((w) => w.meaning.trim());
    const without = all.length - words.length;
    const picked = await openPickDialog({
      title: "Add from vocabulary",
      intro: `Makes a matching question: each word and its meaning, 1 point each.${words.length && without ? ` Not listed: ${without} ${without === 1 ? "word" : "words"} with no meaning yet.` : ""}`,
      items: words.map((w) => ({ id: w.id, label: w.word.trim(), detail: w.meaning.trim() })),
      emptyText: words.length ? "Nothing matches." : "The folder’s vocabulary has no words with meanings yet. Add them there first.",
      check: (ids) => (words.length && ids.length < 2 ? "Tick at least two words to match." : ids.length > MAX_MATCH ? `Pick ${MAX_MATCH} at most, so the question fits on a page.` : ""),
    });
    if (!picked?.length) return void listBox.querySelector(".questions-from-vocabulary")?.focus();
    const question = matchingFrom(words.filter((w) => picked.includes(w.id)));
    return setQuestions((qs) => ({ questions: [...qs, question], at: qs.length }), "Add from vocabulary", () => editor.querySelector(".question-text")?.focus());
  }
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
    problem = "";
    draw();
  }

  // ── The image: adding, replacing and removing are each one step ──
  let problem = ""; // why the last picture couldn't be added
  const urls = new Map(); // image id → a local address to show it (freed on close)
  const urlOf = (image) => {
    if (!urls.has(image.id)) urls.set(image.id, URL.createObjectURL(new Blob([image.bytes], { type: image.type })));
    return urls.get(image.id);
  };
  async function setImage(q, image, label) {
    await autosave.flush();
    q.image = image;
    problem = "";
    draw();
    editor.querySelector(image ? ".question-alt" : ".question-image-add")?.focus();
    return saveStep(label);
  }
  async function addImage(file) {
    const q = list()[current];
    if (!q || !file) return;
    try {
      const image = await readImage(file);
      if (q.image) image.size = q.image.size; // a new picture in the same place
      await setImage(q, image, q.image ? "Replace image" : "Add image");
    } catch (error) {
      problem = error.message;
      drawEditor();
    }
  }
  const picker = h("input", { type: "file", accept: "image/*", hidden: true });
  picker.addEventListener("change", () => {
    addImage(picker.files[0]);
    picker.value = "";
  });
  const pictureIn = (data) => [...(data?.files ?? [])].find((f) => f.type.startsWith("image/") || /\.(hei[cf]|png|jpe?g|gif|webp)$/i.test(f.name));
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
      vocabulary ? h("button", { type: "button", class: "questions-add questions-from-vocabulary", onclick: addFromVocabulary }, "+ Add from vocabulary…") : null,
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
    if (q.kind === "label") {
      const boxes = () => [...editor.querySelectorAll(".label-text")];
      const bank = h("input", { type: "checkbox", checked: Boolean(q.wordBank) });
      bank.addEventListener("change", () => {
        q.wordBank = bank.checked;
        edited({ left: false });
      });
      return [
        q.labels.length
          ? h(
              "ol",
              { class: "plain question-answers question-labels" },
              q.labels.map((l, n) => {
                const box = textBox(l.text, { class: "plain-box label-text", "aria-label": `Label ${n + 1}`, placeholder: "What goes here" }, (v) => {
                  l.text = v;
                  edited({ left: false });
                });
                enterGoesDown(box, boxes, () => {});
                return h(
                  "li",
                  {},
                  h("span", { class: "label-number num", "aria-hidden": "true" }, String(n + 1)),
                  box,
                  deleteButton(`Delete label ${n + 1}`, () => {
                    setLabels(q, q.labels.filter((x) => x !== l));
                    edited({ body: true });
                    (boxes()[Math.min(n, q.labels.length - 1)] ?? editor.querySelector(".label-stage img"))?.focus();
                  }),
                );
              }),
            )
          : null,
        h("label", { class: "small question-bank" }, bank, " Print a word bank (the answers, mixed up)"),
      ];
    }
    if (isWritten(q.kind)) {
      const sketch = q.kind === "sketch";
      const sample = autoGrow(h("textarea", { id: "question-sample", rows: 2, class: "plain-box", placeholder: sketch ? "What a good sketch shows" : "What a good answer says" }));
      sample.value = q.sample ?? "";
      sample.addEventListener("input", () => {
        q.sample = sample.value;
        edited({ left: false });
      });
      sample.addEventListener("change", () => autosave.flush());
      const blank = hasBlankSpace(q);
      const space = h(
        "select",
        { id: "question-space", class: "plain-box" },
        [["lines", "Writing lines"], ["blank", "Blank space"]].map(([value, label]) => h("option", { value, selected: (value === "blank") === blank }, label)),
      );
      space.addEventListener("change", () => {
        q.space = space.value;
        if (q.space === "blank") q.spaceInches ??= SPACE_INCHES;
        edited({ left: false, body: true });
        editor.querySelector("#question-space")?.focus();
      });
      return [
        h("label", { class: "label", for: "question-sample" }, "Sample answer, for the answer key"),
        sample,
        h(
          "p",
          { class: "small question-lines" },
          sketch
            ? h("label", { class: "muted", for: "question-inches" }, "Space to draw ")
            : [h("label", { class: "muted", for: "question-space" }, "Room to answer "), space, " "],
          blank
            ? numberBox(q.spaceInches, { max: MAX_SPACE_INCHES }, { id: "question-inches", "aria-label": "Blank space, inches tall" }, (n) => {
                q.spaceInches = n || 1;
                edited({ left: false });
              })
            : numberBox(q.lines, { max: 40, whole: true }, { id: "question-lines", "aria-label": "Writing lines" }, (n) => {
                q.lines = n ?? 1;
                edited({ left: false });
              }),
          h("span", { class: "muted" }, blank ? " inches tall" : " lines"),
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
    if (q.kind === "label" && !q.image) return "Add an image, then click it to place each label.";
    if (q.kind === "label" && !q.labels.length) return "Click the image where each label goes.";
    if (q.kind === "label" && q.labels.some((l) => !l.text.trim())) return "Type the answer for each numbered spot.";
    return "";
  }

  // The image with its description, size, Replace and ×; or a way to add one.
  function imageFor(q) {
    const said = problem ? h("p", { class: "small question-problem", role: "alert" }, problem) : null;
    if (!q.image)
      return h(
        "div",
        { class: "question-image" },
        h(
          "p",
          { class: "small" },
          h("button", { type: "button", class: "questions-add question-image-add", onclick: () => picker.click() }, "+ Add image…"),
          h("span", { class: "muted" }, " or paste or drop one here"),
        ),
        said,
      );
    const image = q.image;
    const alt = textBox(image.alt, { class: "plain-box question-alt", "aria-label": "Describe the image", placeholder: "Describe it (for screen readers)" }, (v) => {
      image.alt = v;
      picture.alt = v;
      edited({ left: false });
    });
    const size = h("select", { class: "plain-box", "aria-label": "Image size when printed" }, SIZES.map((z) => h("option", { value: z.id, selected: z.id === image.size }, z.label)));
    size.addEventListener("change", () => {
      image.size = size.value;
      edited({ left: false, body: true });
      editor.querySelector("[aria-label='Image size when printed']")?.focus();
    });
    const picture = h("img", { src: urlOf(image), alt: image.alt, draggable: "false" });
    return h(
      "div",
      { class: "question-image" },
      q.kind === "label" ? stageFor(q, picture) : h("div", { class: `question-picture size-${image.size}` }, picture),
      h(
        "div",
        { class: "question-image-tools small" },
        alt,
        size,
        h("button", { type: "button", class: "questions-add", onclick: () => picker.click() }, "Replace…"),
        deleteButton("Delete image", () => setImage(q, null, "Delete image")),
      ),
      said,
    );
  }

  // Label the image: click to place a numbered spot; drag or use the arrow
  // keys to move one. Where it is is kept as a share of the width and height.
  function stageFor(q, picture) {
    const stage = h("div", { class: "label-stage" }, picture);
    const at = (event) => {
      const box = picture.getBoundingClientRect();
      const share = (n) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
      return { x: share((event.clientX - box.left) / box.width), y: share((event.clientY - box.top) / box.height) };
    };
    picture.title = "Click where a label goes";
    picture.addEventListener("click", (event) => {
      const { x, y } = at(event);
      setLabels(q, [...q.labels, newLabel(x, y)]);
      edited({ body: true });
      [...editor.querySelectorAll(".label-text")].pop()?.focus();
    });
    q.labels.forEach((l, n) => {
      const spot = h("button", { type: "button", class: "label-spot num", title: "Drag to move", "aria-label": `Label ${n + 1}: where it points. Arrow keys move it.` }, String(n + 1));
      const place = () => {
        spot.style.left = `${l.x * 100}%`;
        spot.style.top = `${l.y * 100}%`;
      };
      place();
      let dragged = false;
      spot.addEventListener("pointerdown", (event) => {
        spot.setPointerCapture(event.pointerId);
        dragged = false;
      });
      spot.addEventListener("pointermove", (event) => {
        if (!spot.hasPointerCapture(event.pointerId)) return;
        Object.assign(l, at(event));
        dragged = true;
        place();
      });
      spot.addEventListener("pointerup", () => {
        if (dragged) edited({ left: false });
      });
      spot.addEventListener("click", () => {
        if (!dragged) editor.querySelectorAll(".label-text")[n]?.focus();
      });
      spot.addEventListener("keydown", (event) => {
        const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!move) return;
        event.preventDefault();
        event.stopPropagation();
        const step = event.shiftKey ? 0.05 : 0.01;
        l.x = Math.round(Math.min(1, Math.max(0, l.x + move[0] * step)) * 1000) / 1000;
        l.y = Math.round(Math.min(1, Math.max(0, l.y + move[1] * step)) * 1000) / 1000;
        place();
        edited({ left: false });
      });
      stage.append(spot);
    });
    return stage;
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
      imageFor(q),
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
        print ? h("button", { type: "button", onclick: async () => (await autosave.flush(), print()) }, "Print…") : null,
        h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done"),
      ),
    );
    // A picture pasted or dropped onto the window goes on the chosen question.
    dialog.addEventListener("paste", (event) => {
      const file = pictureIn(event.clipboardData);
      if (!file) return; // text: pasted as usual
      event.preventDefault();
      addImage(file);
    });
    editor.addEventListener("dragover", (event) => {
      if (![...(event.dataTransfer?.types ?? [])].includes("Files") || !list()[current]) return;
      event.preventDefault();
      editor.classList.add("drop-target");
    });
    editor.addEventListener("dragleave", () => editor.classList.remove("drop-target"));
    editor.addEventListener("drop", (event) => {
      editor.classList.remove("drop-target");
      const file = pictureIn(event.dataTransfer);
      if (!file) return;
      event.preventDefault();
      addImage(file);
    });
    dialog.append(picker);
    dialog.addEventListener("close", async () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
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
