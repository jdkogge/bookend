// A step-by-step guide in a dialog.
//
//   await openWizard({
//     title: "New unit",
//     steps: [{ title: "Name and grade", hint, render(box), leave() }, ...],
//   });
//
// render(box) draws a step into box. leave() runs when moving on (Next,
// Back, Skip, or closing) and can return a message to stay on the step
// (only for Next/Finish). Work is saved by the steps as they go, so
// "Skip the guide" and Esc keep everything entered so far.
//
// offerTurnOff: false hides "Don’t show guides" (for a guide that isn't
// optional help, like starting a new school year).
//
// Keys: ⌘Enter (Ctrl+Enter) = Next / Finish. Esc closes.

import { h, fill, keyCaps } from "./dom.js";
import { isMac } from "./selection.js";

let count = 0;

export function openWizard({ title, steps, finishLabel = "Finish", offerTurnOff = true }) {
  return new Promise((resolve) => {
    const n = ++count;
    let at = 0;
    let finished = false;

    const progress = h("ol", { class: "wizard-steps", "aria-label": "Steps" });
    const heading = h("h3", { class: "wizard-step-title", id: `wiz-step-${n}` });
    const hint = h("p", { class: "muted small" });
    const box = h("div", { class: "wizard-body" });
    const error = h("p", { class: "form-message form-error", role: "alert" });
    const back = h("button", { type: "button" }, "‹ Back");
    const skipStep = h("button", { type: "button" }, "Skip this step");
    const next = h("button", { type: "button", class: "button-strong" });
    const quit = h("button", { type: "button", class: "button-left" }, "Skip the guide");
    const turnOff = h("button", { type: "button", class: "link-button small" }, "Don’t show guides");

    function draw() {
      const step = steps[at];
      fill(
        progress,
        steps.map((s, i) =>
          h("li", { class: i === at ? "current" : i < at ? "done" : "", "aria-current": i === at ? "step" : null }, i < at ? "✓ " : "", s.title),
        ),
      );
      heading.textContent = `Step ${at + 1} of ${steps.length} · ${step.title}`;
      hint.textContent = step.hint ?? "";
      hint.hidden = !step.hint;
      error.textContent = "";
      fill(box);
      step.render(box);
      back.disabled = at === 0;
      skipStep.hidden = at === steps.length - 1 || step.required;
      fill(next, at === steps.length - 1 ? finishLabel : "Next ›", " ", keyCaps(isMac ? "Meta+Enter" : "Ctrl+Enter"));
      queueMicrotask(() => box.querySelector("input:not([type=checkbox]):not([type=radio]), textarea, select, button")?.focus());
    }

    // Moves run one after another, so quick presses each count (a second
    // ⌘Enter while the first step is still saving moves one more step).
    let moving = Promise.resolve();
    function move(by, options) {
      moving = moving.then(() => (finished || !dialog.open ? null : go(at + by, options)));
      return moving;
    }

    async function go(to, { check }) {
      const problem = await steps[at].leave?.({ check });
      if (check && problem) {
        error.textContent = problem;
        return;
      }
      if (to >= steps.length) {
        finished = true;
        dialog.close();
        return;
      }
      at = Math.max(0, to);
      draw();
    }

    back.addEventListener("click", () => move(-1, { check: false }));
    skipStep.addEventListener("click", () => move(1, { check: false }));
    next.addEventListener("click", () => move(1, { check: true }));
    quit.addEventListener("click", async () => {
      await steps[at].leave?.({ check: false });
      dialog.close();
    });
    turnOff.addEventListener("click", async () => {
      try {
        localStorage.setItem("guidesOff", "1"); // turn back on in Settings
      } catch {
        // can't remember; fine
      }
      await steps[at].leave?.({ check: false });
      dialog.close();
    });

    const dialog = h(
      "dialog",
      { class: "wizard", "aria-labelledby": `wiz-title-${n}` },
      h("div", { class: "wizard-head" }, h("h2", { id: `wiz-title-${n}` }, title), offerTurnOff ? turnOff : null),
      progress,
      h("section", { "aria-labelledby": `wiz-step-${n}` }, heading, hint, box),
      error,
      h("div", { class: "dialog-actions" }, quit, back, skipStep, next),
    );

    // ⌘Enter works whenever this guide is the window on top, even if the
    // cursor isn't inside it (e.g. after a smaller box inside it closed).
    const onKey = (event) => {
      if (event.key !== "Enter" || !(isMac ? event.metaKey : event.ctrlKey)) return;
      const open = [...document.querySelectorAll("dialog[open]")];
      if (open[open.length - 1] !== dialog) return;
      event.preventDefault();
      next.click();
    };
    document.addEventListener("keydown", onKey, true);
    // Esc: keep what's been entered (the step saves on leaving).
    dialog.addEventListener("cancel", async (event) => {
      event.preventDefault();
      await steps[at].leave?.({ check: false });
      dialog.close();
    });
    // Going to another page (e.g. "Go to the standards library") closes the
    // guide, keeping what's been entered, so it doesn't cover that page.
    const onLeavePage = async () => {
      if (!dialog.open) return;
      await steps[at].leave?.({ check: false });
      dialog.close();
    };
    window.addEventListener("hashchange", onLeavePage);
    dialog.addEventListener("close", () => {
      window.removeEventListener("hashchange", onLeavePage);
      document.removeEventListener("keydown", onKey, true);
      dialog.remove();
      resolve(finished);
    });

    draw();
    document.body.append(dialog);
    dialog.showModal();
  });
}

// Every step of a guide on one page, for editing something that already
// exists in a bigger view (e.g. double-clicking classwork on a timeline).
// Steps save when the page closes (Done, Esc, or going to another page).
export function openAllSteps({ title, steps }) {
  return new Promise((resolve) => {
    const n = ++count;
    const done = h("button", { type: "button", class: "button-strong" }, "Done ", keyCaps(isMac ? "Meta+Enter" : "Ctrl+Enter"));
    const sections = steps.map((step, i) => {
      const box = h("div", { class: "all-steps-body" });
      step.render(box);
      return h(
        "section",
        { class: "all-steps-section", "aria-labelledby": `all-step-${n}-${i}` },
        h("h3", { class: "label", id: `all-step-${n}-${i}` }, step.title),
        step.hint ? h("p", { class: "muted small" }, step.hint) : null,
        box,
      );
    });
    const dialog = h(
      "dialog",
      { class: "wizard all-steps", "aria-labelledby": `all-title-${n}` },
      h("div", { class: "wizard-head" }, h("h2", { id: `all-title-${n}` }, title)),
      h("div", { class: "all-steps-grid" }, sections),
      h("div", { class: "dialog-actions" }, done),
    );

    let closing = null;
    const close = () => {
      closing ??= (async () => {
        for (const step of steps) await step.leave?.({ check: false });
        dialog.close();
      })();
      return closing;
    };
    done.addEventListener("click", close);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close();
    });
    const onKey = (event) => {
      if (event.key !== "Enter" || !(isMac ? event.metaKey : event.ctrlKey)) return;
      const open = [...document.querySelectorAll("dialog[open]")];
      if (open[open.length - 1] !== dialog) return;
      event.preventDefault();
      close();
    };
    const onLeavePage = () => dialog.open && close();
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("hashchange", onLeavePage);
    dialog.addEventListener("close", () => {
      window.removeEventListener("hashchange", onLeavePage);
      document.removeEventListener("keydown", onKey, true);
      dialog.remove();
      resolve(true);
    });

    document.body.append(dialog);
    dialog.showModal();
    queueMicrotask(() => dialog.querySelector("input:not([type=checkbox]):not([type=radio]), textarea, select")?.focus());
  });
}
