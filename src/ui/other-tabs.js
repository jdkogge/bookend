// Keep this tab up to date when another tab saves something
// (the messages come from data/tab-sync.js).
//
// - Undo is cleared at once: this tab's Undo steps hold copies from before
//   the other tab's change, and undoing one could wipe that change out.
// - The page is drawn again from the database: right away if this tab can
//   be seen but isn't being used (two windows side by side), otherwise when
//   you come back to it. If you come back with the cursor still in a box,
//   it waits for the next time, so nothing you're writing disappears.

import { onOtherTabChange } from "../data/tab-sync.js";
import { clearUndo } from "../data/undo.js";
import { announce } from "./toolbar.js";

const WAIT = 400; // ms: several quick saves (autosave while typing) redraw once

function typingHere() {
  const el = document.activeElement;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

export function initTabSync(redraw) {
  let behind = false;
  let timer = null;

  async function catchUp() {
    clearTimeout(timer);
    if (!behind || document.visibilityState !== "visible") return;
    // Back mid-typing: leave it for the next time you come back.
    if (document.hasFocus() && typingHere()) return;
    behind = false;
    await redraw();
    announce("Updated with changes from another tab (Undo starts fresh here).");
  }

  onOtherTabChange((kind) => {
    if (kind === "erased") {
      location.reload(); // everything is gone: open fresh, as that tab did
      return;
    }
    behind = true;
    clearUndo();
    // Seen but not used (side by side): catch up now, unless a box here
    // still has the cursor.
    if (document.visibilityState === "visible" && !document.hasFocus() && !typingHere()) {
      clearTimeout(timer);
      timer = setTimeout(catchUp, WAIT);
    }
  });

  document.addEventListener("visibilitychange", catchUp);
  window.addEventListener("focus", catchUp);
}
