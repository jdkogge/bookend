// Setting up new classwork: three quick questions in the right panel of an
// open folder, one at a time, instead of every field at once.
//   type     What type of classwork is it?
//   covers   What does it cover? (can be skipped; left out while the folder
//            has no standards or targets)
//   scoring  How is it graded?
// (A routine, like a movement break, is done after the first.)
// Then the panel shows everything else (rubric, dates, notes, jobs...).
//
// item.setupStep says which question is next, so classwork left halfway
// carries on there. Classwork without one is set up (all older classwork).

import { h, fill, keyCaps } from "../../ui/dom.js";
import { ITEM_TYPES, isQuick } from "../../data/classwork.js";
import { QUICK_PRESETS, chooseScoring, scoringMode } from "../../data/rubrics.js";
import { hasBlueprint } from "../../data/blueprint.js";

// item: changed in place. standards, targets: the folder's.
// onChange(): save it. onDone(): the last question was answered (saved too).
// Returns { element, focus() }.
export function classworkSetup({ item, standards, targets, onChange, onDone }) {
  const element = h("div", { class: "setup", role: "group", "aria-labelledby": "setup-question" });
  const steps = ["type", ...(standards.length || targets.length ? ["covers"] : []), "scoring"];
  const answered = new Set(); // questions answered just now, so Back shows the answer
  const step = () => (steps.includes(item.setupStep) ? item.setupStep : "scoring");
  const focusables = () => [...element.querySelectorAll(".setup-options button, .setup-options input")];
  const focus = () => focusables()[0]?.focus();

  function goTo(next) {
    item.setupStep = next;
    onChange();
    draw();
    focus();
  }
  const nextStep = () => steps[steps.indexOf(step()) + 1];

  // One button per answer; picking one goes straight on.
  function choices(options, current, pick) {
    return h(
      "div",
      { class: "setup-options" },
      options.map((o, i) =>
        h(
          "button",
          { type: "button", class: "setup-choice", "aria-pressed": String(o.id === current), onclick: () => pick(o.id) },
          h("span", {}, o.label, o.note ? h("span", { class: "muted small" }, ` ${o.note}`) : null),
          h("span", { class: "setup-key", "aria-hidden": "true" }, keyCaps(String(i + 1))),
        ),
      ),
    );
  }

  const questions = {
    type: {
      ask: "What type of classwork is it?",
      body: () =>
        choices(ITEM_TYPES, answered.has("type") ? item.type : null, (id) => {
          answered.add("type");
          item.type = id;
          if (isQuick(id)) item.days = 1; // quick classwork is always one day
          if (id === "routine") {
            // Nothing else to ask: it covers nothing and isn't graded.
            item.scoring = { kind: "none" };
            delete item.setupStep;
            return onDone();
          }
          goTo(nextStep());
        }),
    },
    covers: {
      ask: "What does it cover?",
      body() {
        const next = h("button", { type: "button", onclick: () => goTo(nextStep()) });
        const nextLabel = () => fill(next, item.standardIds.length || item.targetIds.length ? "Next " : "Skip ", keyCaps("Enter"));
        const boxes = (prop, options) =>
          options.map((o) => {
            const id = `setup-${prop}-${o.id}`;
            const box = h("input", { type: "checkbox", id, checked: item[prop].includes(o.id) });
            box.addEventListener("change", () => {
              item[prop] = box.checked ? [...item[prop], o.id] : item[prop].filter((x) => x !== o.id);
              nextLabel();
              onChange();
            });
            return h("div", { class: "pick-item" }, box, h("label", { for: id }, o.label));
          });
        nextLabel();
        return [
          h(
            "div",
            { class: "setup-options subset-list" },
            boxes("standardIds", standards.map((s) => ({ id: s.id, label: `${s.code} ${s.text}` }))),
            boxes("targetIds", targets.map((t) => ({ id: t.id, label: t.text }))),
          ),
          next,
        ];
      },
    },
    scoring: {
      ask: "How is it graded?",
      body: () =>
        choices(
          [
            { id: "none", label: "Not graded" },
            ...QUICK_PRESETS.map((p) => ({ id: `quick:${p.id}`, label: p.label, note: p.id === "range" ? "0 to 4 to start" : null })),
            { id: "rubric", label: "Rubric" },
            ...(hasBlueprint(item) ? [{ id: "questions", label: "By question", note: "each one’s points" }] : []),
          ],
          item.scoring ? scoringMode(item.scoring) : null,
          (mode) => {
            item.scoring = chooseScoring(item, mode, targets.filter((t) => item.targetIds.includes(t.id)));
            delete item.setupStep;
            onDone();
          },
        ),
    },
  };

  function draw() {
    const at = steps.indexOf(step());
    const q = questions[step()];
    fill(
      element,
      h("p", { class: "muted small num" }, `${at + 1} of ${steps.length}`),
      h("h3", { id: "setup-question", class: "setup-question" }, q.ask),
      q.body(),
      at > 0 ? h("button", { type: "button", class: "link-button setup-back", onclick: () => goTo(steps[at - 1]) }, "‹ Back") : null,
    );
  }

  // Keys, while the keyboard is in here: a number picks that answer, ↑/↓
  // move between answers, and Enter on a tick box goes on (Space ticks it).
  element.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.key === "Enter" && event.target.type === "checkbox") {
      event.preventDefault();
      if (!event.repeat) goTo(nextStep());
    } else if (/^[1-9]$/.test(event.key)) {
      const choice = element.querySelectorAll(".setup-choice")[Number(event.key) - 1];
      if (!choice) return;
      event.preventDefault();
      if (!event.repeat) choice.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const all = focusables();
      const from = all.indexOf(event.target);
      if (from === -1) return;
      event.preventDefault(); // not the timeline's ↑/↓
      all[from + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
    }
  });

  draw();
  return { element, focus };
}
