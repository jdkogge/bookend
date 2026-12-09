// An in-page confirmation box, styled like the rest of the app.
//
//   if (await confirmAction({ title, message, confirmLabel })) { ... }
//
// Esc or "Cancel" says no. Focus starts on Cancel, so a stray Enter
// never confirms something that can't be undone.
//
// A third choice: pass alternative: { label }. Choosing it answers
// "alternative" (confirming still answers true, cancelling false).

import { h, keyed } from "./dom.js";

export function confirmAction({ title, message, confirmLabel = "Continue", cancelLabel = "Cancel", extra = null, alternative = null }) {
  return new Promise((resolve) => {
    const cancel = h("button", { type: "button" }, cancelLabel);
    const confirm = h("button", { type: "button", class: "button-strong" }, confirmLabel);
    const other = alternative ? h("button", { type: "button" }, alternative.label) : null;
    const dialog = h(
      "dialog",
      { "aria-labelledby": "confirm-title" },
      h("h2", { id: "confirm-title" }, title),
      [message].flat().map((line) => (line instanceof Node ? line : h("p", {}, keyed(line)))),
      extra,
      h("div", { class: "dialog-actions" }, cancel, confirm, other),
    );

    let answer = false;
    cancel.addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", () => {
      answer = true;
      resolve(true); // answer right away; the browser reports "close" a moment later
      dialog.close();
    });
    other?.addEventListener("click", () => {
      answer = "alternative";
      resolve(answer);
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });

    // Keys: ←/→ move between the buttons, Enter presses the one with focus.
    // For a delete or remove, ⌫/Delete confirms (so ⌫ then ⌫ is a quick
    // delete). Held-down repeats are ignored so a long press can't confirm.
    const buttons = [cancel, confirm, other].filter(Boolean);
    const destructive = /^(Delete|Remove)\b/.test(confirmLabel);
    dialog.addEventListener("keydown", (event) => {
      if (event.target instanceof HTMLButtonElement && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        const at = buttons.indexOf(document.activeElement);
        buttons[(at + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length].focus();
        event.preventDefault();
      } else if (destructive && (event.key === "Backspace" || event.key === "Delete") && !event.repeat) {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        event.preventDefault();
        event.stopPropagation(); // this key press is used up; it mustn't reach the page
        confirm.click();
      }
    });

    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
