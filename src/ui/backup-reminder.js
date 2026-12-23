// The backup reminder: a one-line notice under the toolbar that appears
// when changes haven't been backed up for a while (1 day by default,
// adjustable in Setup). It can't be dismissed: only a backup clears it.

import { h, keyCaps, fill } from "./dom.js";
import { keyFor } from "./keyboard.js";
import { backupStatus, reminderDue, exportWorkspace } from "../data/backup.js";
import { formatDate, daysAgo } from "./format.js";

export function createBackupReminder() {
  const slot = h("div", { class: "notice-slot", role: "status" });

  async function refresh() {
    let status;
    try {
      status = await backupStatus();
    } catch {
      return; // storage unavailable; a separate notice explains that
    }
    if (!reminderDue(status)) {
      fill(slot);
      return;
    }
    const since = status.changesSinceBackupAt;
    fill(slot,
      h(
        "div",
        { class: "notice" },
        h(
          "p",
          {},
          h("span", { class: "notice-mark", "aria-hidden": "true" }, "● "),
          `Changes since ${formatDate(since)} (${daysAgo(since)}) aren’t in a backup yet. Browsers can clear saved data, so keep a recent backup in your cloud folder (like Google Drive).`,
        ),
        h("div", { class: "notice-actions" },
          h("button", { type: "button", onclick: exportWorkspace }, "Back up now ", keyCaps(keyFor("backup"))),
        ),
      ),
    );
  }

  document.addEventListener("datachange", refresh);
  document.addEventListener("settingschange", refresh);
  // Re-check when coming back to the app, e.g. the next morning.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
  refresh();

  return slot;
}
