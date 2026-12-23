// The Manage storage window: the biggest things kept in the app, largest
// first, so they're easy to clear out. Opened from Setup → Storage, from
// Grades when new scans would pass the limit, or with its shortcut on any
// page.
//
// Removing scans keeps grades, notes and flags; each removal is one Undo
// step. The window redraws itself after every change (Undo included).

import { h, fill, keyCaps, keyed, whileConnected } from "../../ui/dom.js";
import { keyFor, keyName } from "../../ui/keyboard.js";
import { undoNow, redoNow } from "../../ui/undo-buttons.js";
import { confirmAction } from "../../ui/confirm.js";
import { getAll, setSetting } from "../../data/db.js";
import { scanUsage, scanLimitBytes, otherDataBytes, browserEstimate } from "../../data/storage-use.js";
import { removeScan, removeScans, formatSize } from "../../data/scans.js";
import { taskKey } from "../../data/scores.js";
import { itemName } from "../../data/classwork.js";
import { classLabel } from "../../data/classes.js";
import { goTo } from "../../ui/navigate.js";

let openNow = null; // only one at a time

// The bar for scans kept in the app against the limit, and a line of text
// under it. Also used by Setup → Storage.
export function spaceBar(usage, limit) {
  const share = Math.min(1, usage.total / limit);
  const over = usage.total > limit;
  return [
    h(
      "div",
      {
        class: ["space-bar", over ? "is-over" : ""].join(" ").trim(),
        role: "meter",
        "aria-label": "Scans kept in the app",
        "aria-valuemin": "0",
        "aria-valuemax": String(limit),
        "aria-valuenow": String(Math.min(usage.total, limit)),
        "aria-valuetext": `${formatSize(usage.total)} of ${formatSize(limit)}`,
      },
      h("span", { class: "space-bar-fill", style: `width: ${(share * 100).toFixed(1)}%` }),
    ),
    h(
      "p",
      { class: "small space-text" },
      h("span", { class: "num" }, usage.total ? formatSize(usage.total) : "0 MB"),
      " of ",
      h("span", { class: "num" }, formatSize(limit)),
      over ? h("strong", {}, " · over the limit: new scans are added without a copy") : ` · ${formatSize(Math.max(0, limit - usage.total))} free`,
      usage.trashed ? ` · ${formatSize(usage.trashed)} is in Plans → Recently deleted` : null,
    ),
  ];
}

export function openManageStorage() {
  if (openNow) {
    openNow.focus();
    return;
  }
  const ticked = new Set(); // scan ids
  const totals = h("div", {});
  const scansPart = h("div", {});
  const done = h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done");
  const dialog = h(
    "dialog",
    { class: "storage-dialog", "aria-labelledby": "storage-dialog-title" },
    h("h2", { id: "storage-dialog-title" }, "Manage storage"),
    h(
      "p",
      { class: "muted small" },
      keyed("What takes the most space in the app, largest first. Removing scans keeps grades, notes, and flags, and doesn’t touch your own files. Undo ({key:undo}) brings them back."),
    ),
    totals,
    h("section", { "aria-labelledby": "storage-scans-heading" }, h("h3", { class: "label", id: "storage-scans-heading" }, "Scans kept in the app"), scansPart),
    h("div", { class: "dialog-actions" }, done),
  );
  openNow = dialog;

  async function refresh() {
    const [usage, limit, other, estimate, items, classes] = await Promise.all([
      scanUsage(),
      scanLimitBytes(),
      otherDataBytes(),
      browserEstimate(),
      getAll("assignments"),
      getAll("classes"),
    ]);
    if (!dialog.isConnected) return;
    const nameOf = (scan) => {
      const item = items.find((i) => i.id === scan.itemId);
      const klass = classes.find((k) => k.id === scan.classId);
      return `${item ? itemName(item) : "Deleted classwork"} · ${klass ? classLabel(klass) : "deleted class"}`;
    };
    const present = new Set(usage.byScan.map((x) => x.scan.id));
    for (const id of [...ticked]) if (!present.has(id)) ticked.delete(id);

    fill(
      totals,
      spaceBar(usage, limit),
      h(
        "p",
        { class: "muted small" },
        `Everything else (classes, rosters, plans, grades, settings): ${formatSize(other)}`,
        estimate ? ` · This browser: using ${formatSize(estimate.usage)} of up to ${formatSize(estimate.quota)}` : null,
      ),
    );

    if (!usage.byScan.length) {
      fill(scansPart, h("p", { class: "muted small" }, "No scans are kept in the app."));
      return;
    }

    const removeTicked = h("button", { type: "button", class: "small-button" });
    const showTicked = () => {
      const n = ticked.size;
      const bytes = usage.byScan.filter((x) => ticked.has(x.scan.id)).reduce((t, x) => t + x.bytes, 0);
      removeTicked.textContent = n ? `Remove ${n} ticked (${formatSize(bytes)})…` : "Remove ticked…";
      removeTicked.disabled = !n;
      all.checked = n === usage.byScan.length;
      all.indeterminate = n > 0 && !all.checked;
    };
    const all = h("input", { type: "checkbox", "aria-label": "Tick all scans" });
    const boxes = usage.byScan.map(({ scan }) => {
      const box = h("input", { type: "checkbox", checked: ticked.has(scan.id), "aria-label": `Tick ${nameOf(scan)}` });
      box.addEventListener("change", () => {
        if (box.checked) ticked.add(scan.id);
        else ticked.delete(scan.id);
        showTicked();
      });
      return box;
    });
    all.addEventListener("change", () => {
      usage.byScan.forEach(({ scan }, i) => {
        boxes[i].checked = all.checked;
        if (all.checked) ticked.add(scan.id);
        else ticked.delete(scan.id);
      });
      showTicked();
    });
    removeTicked.addEventListener("click", async () => {
      const list = usage.byScan.filter((x) => ticked.has(x.scan.id));
      const bytes = list.reduce((t, x) => t + x.bytes, 0);
      const ok = await confirmAction({
        title: `Remove ${list.length === 1 ? "these scans" : `${list.length} sets of scans`}?`,
        message: [
          `${formatSize(bytes)} of scans are removed from the app. Grades, notes, and flags stay.`,
          "Your own files (like the ones in your cloud folder) aren’t touched. Undo brings the scans back.",
        ],
        confirmLabel: "Remove scans",
      });
      if (ok) await removeScans(list.map((x) => x.scan));
    });

    fill(
      scansPart,
      h(
        "table",
        { class: "data-table storage-table", "aria-label": "Scans kept in the app, largest first" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col", class: "tick-cell" }, all),
            h("th", { scope: "col" }, "Classwork · class"),
            h("th", { scope: "col", class: "num" }, "Size"),
            h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, "Actions")),
          ),
        ),
        h(
          "tbody",
          {},
          usage.byScan.map(({ scan, bytes }, i) =>
            h(
              "tr",
              {},
              h("td", { class: "tick-cell" }, boxes[i]),
              h("td", {}, nameOf(scan), h("span", { class: "muted small" }, ` · ${scan.pages.length} ${scan.pages.length === 1 ? "page" : "pages"}`)),
              h("td", { class: "num" }, formatSize(bytes)),
              h(
                "td",
                { class: "storage-actions" },
                h(
                  "button",
                  {
                    type: "button",
                    class: "small-button private", // Grades is hidden in student view
                    "aria-label": `Open ${nameOf(scan)} in Grades`,
                    onclick: async () => {
                      await setSetting("gradesTask", taskKey(scan.itemId, scan.classId));
                      dialog.close();
                      goTo("grades");
                    },
                  },
                  "Open",
                ),
                h(
                  "button",
                  {
                    type: "button",
                    class: "small-button",
                    "aria-label": `Remove scans for ${nameOf(scan)}`,
                    onclick: async () => {
                      const ok = await confirmAction({
                        title: "Remove these scans?",
                        message: [
                          `${nameOf(scan)}: ${scan.pages.length} pages (${formatSize(bytes)}) are removed from the app. Grades, notes, and flags stay.`,
                          "Your own files (like the ones in your cloud folder) aren’t touched. Undo brings the scans back.",
                        ],
                        confirmLabel: "Remove scans",
                      });
                      if (ok) await removeScan(scan);
                    },
                  },
                  "Remove…",
                ),
              ),
            ),
          ),
        ),
      ),
      h("div", { class: "button-row" }, removeTicked),
    );
    showTicked();
  }

  whileConnected(dialog, "datachange", refresh);
  // Shortcuts are off while a window is open; Undo and Redo work in this
  // one when it's on top (focus may have been left outside it by a
  // confirmation box that just closed).
  const onKey = (event) => {
    const open = [...document.querySelectorAll("dialog[open]:not(.tour-box)")];
    if (open[open.length - 1] !== dialog) return;
    const key = keyName(event);
    if (key === keyFor("undo")) undoNow();
    else if (key === keyFor("redo") || key === keyFor("redo-2")) redoNow();
    else return;
    event.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  dialog.addEventListener("close", () => {
    document.removeEventListener("keydown", onKey);
    dialog.remove();
    openNow = null;
  });
  document.body.append(dialog);
  dialog.showModal();
  done.focus();
  refresh();
}

// "Manage storage…" with its shortcut, for Setup and Grades.
export const manageStorageButton = (attributes = {}) =>
  h("button", { type: "button", onclick: openManageStorage, ...attributes }, "Manage storage… ", keyCaps(keyFor("manage-storage")));
