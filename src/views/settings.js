// Settings: appearance, backups and storage, the school calendar,
// standards, and flags. Every section collapses to one line: symbol, name,
// and description (which are open is remembered on this computer).

import { donateButton } from "../ui/donate.js";
import { h, keyCaps, whileConnected, fill } from "../ui/dom.js";
import { words } from "../data/target-words.js";
import { keyFor } from "../ui/keyboard.js";
import { confirmAction } from "../ui/confirm.js";
import { formatDateTime, formatDate, daysAgo } from "../ui/format.js";
import { countAll, isStoragePersistent, setSetting, getAll } from "../data/db.js";
import { backupStatus, exportWorkspace, readBackupFile, importWorkspace, importSetup, eraseWorkspace } from "../data/backup.js";
import { announce } from "../ui/toolbar.js";
import { clearUndo } from "../data/undo.js";
import { guidesOn, setGuidesOn, pageKeysOn, setPageKeysOn } from "./parts/guides.js";
import { APPEARANCE, getAppearance, setAppearance, resetAppearance } from "../ui/appearance.js";
import { getThemeChoice, setThemeChoice } from "../ui/theme.js";
import { orderedTabs, moveTab, resetTabOrder } from "../ui/page-order.js";

// Appearance: changes show right away; saved for this computer.
function appearanceSection() {
  const body = h("div", { class: "appearance-grid" });
  function draw() {
    const values = getAppearance();
    const select = (id, label, options, value, onChange) => {
      const s = h("select", { id }, options.map(([v, text]) => h("option", { value: v, selected: v === value }, text)));
      s.addEventListener("change", () => onChange(s.value));
      return h("div", { class: "form-row" }, h("label", { for: id }, label), s);
    };
    fill(
      body,
      select("look-theme", "Theme", [["system", "Match this computer"], ["light", "Light"], ["dark", "Dark"]], getThemeChoice(), (v) => setThemeChoice(v)),
      APPEARANCE.map((a) => select(`look-${a.key}`, a.label, a.options, values[a.key], (v) => setAppearance(a.key, v))),
    );
  }
  draw();
  document.addEventListener("themechange", () => body.isConnected && draw());
  return h(
    "section",
    { class: "panel", id: "appearance", "aria-labelledby": "appearance-heading" },
    h("h2", { class: "label", id: "appearance-heading" }, "Appearance"),
    h("p", { class: "muted small" }, "Changes show right away and are saved for this computer. Every color combination keeps text readable."),
    body,
    pageOrderList(),
    h(
      "button",
      {
        type: "button",
        class: "small-button",
        onclick: () => {
          resetAppearance();
          setThemeChoice("system");
          resetTabOrder();
          draw();
        },
      },
      "Back to the defaults",
    ),
  );
}

// The order of the page tabs, with ↑/↓ buttons (the same as dragging a
// tab in the header, but from the keyboard).
function pageOrderList() {
  const list = h("ol", { class: "plain-list page-order", "aria-labelledby": "page-order-heading" });
  function draw(focusId) {
    const tabs = orderedTabs();
    fill(
      list,
      tabs.map((page, i) =>
        h(
          "li",
          { class: "page-order-row" },
          h("span", { class: "tab-glyph", "aria-hidden": "true" }, page.glyph + "\uFE0E"),
          h("span", { class: "page-order-name" }, page.title),
          h("button", { type: "button", class: "small-button", id: `page-up-${page.path}`, "aria-label": `Move ${page.title} up`, disabled: i === 0, onclick: () => move(page, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", id: `page-down-${page.path}`, "aria-label": `Move ${page.title} down`, disabled: i === tabs.length - 1, onclick: () => move(page, 1) }, "↓"),
        ),
      ),
    );
    // Keep the keyboard on the page that moved (on the other button when
    // this one just became disabled at the top or bottom).
    const button = focusId && document.getElementById(focusId);
    if (button) (button.disabled ? button.parentElement.querySelector("button:not([disabled])") : button)?.focus();
  }
  function move(page, direction) {
    moveTab(page.path, direction);
    draw(`page-${direction < 0 ? "up" : "down"}-${page.path}`);
  }
  draw();
  document.addEventListener("taborderchange", () => list.isConnected && draw());
  return h("div", { class: "page-order-box" }, h("h3", { class: "label", id: "page-order-heading" }, "Page order"), h("p", { class: "muted small" }, "The order of the tabs at the top. You can also drag a tab to move it."), list);
}
import { scheduleSections } from "./schedule-settings.js";
import { makeCollapsible } from "../ui/collapsible.js";
import { gradingSection } from "./grading-settings.js";
import { scanUsage, scanLimitBytes, setScanLimit, otherDataBytes, browserEstimate, SCAN_LIMIT_CHOICES } from "../data/storage-use.js";
import { removeScan, formatSize } from "../data/scans.js";
import { taskKey } from "../data/scores.js";
import { itemName } from "../data/classwork.js";
import { classLabel } from "../data/classes.js";
import { goTo } from "../ui/navigate.js";
import { cloudFolderTip } from "../ui/cloud-tip.js";
import { standardsSection } from "./standards-settings.js";
import { planMerge, applyMerge } from "../data/merge.js";
import { openMergeDialog } from "./parts/merge-dialog.js";
import { flagsSection } from "./flags-settings.js";
import { toursOn, setToursOn, startTour, resetToursSeen } from "../ui/tour.js";
import { labelsSection } from "./labels-settings.js";
import { noteTagsSection } from "./note-tags-settings.js";
import { categoriesSection } from "./categories-settings.js";
import { gradeBandsSection } from "./grade-bands-settings.js";
import { languagesSection } from "./languages-settings.js";
import { jobsSection, tableJobsSection } from "./jobs-settings.js";
import { materialsSection } from "./material-sets-settings.js";
import { seatingSection } from "./seating-settings.js";

const COUNT_LABELS = [
  ["classes", "class", "classes"],
  ["students", "student", "students"],
  ["units", "folder", "folders"],
  ["assignments", "classwork item", "classwork items"],
  ["submissions", "grade", "grades"],
  ["scans", "set of scans", "sets of scans"],
  ["scanFiles", "scanned file kept in the app", "scanned files kept in the app"],
  ["flags", "flag", "flags"],
  ["labels", "color label", "color labels"],
  ["studentNotes", "student note", "student notes"],
  ["noteTags", "note tag", "note tags"],
  ["jobs", "job", "jobs"],
  ["standardPacks", "standards pack", "standards packs"],
  ["standards", "standard", "standards"],
  ["targets", "learning target", "learning targets"],
  ["rubrics", "rubric", "rubrics"],
  ["periods", "period", "periods"],
  ["groups", "class schedule", "class schedules"],
  ["rotations", "rotation or semester", "rotations or semesters"],
  ["noSchoolDays", "no-school day", "no-school days"],
  ["terms", "grading period", "grading periods"],
];

// "12 classes · 4 periods ...". With skipZeros, kinds with none are left out.
function countsText(counts, { skipZeros = false } = {}) {
  return COUNT_LABELS.filter(([store]) => !skipZeros || counts[store])
    .map(([store, one, many]) => {
      if (store === "targets") [one, many] = [words().one, words().many]; // or "success criteria"
      const n = counts[store] ?? 0;
      return `${n} ${n === 1 ? one : many}`;
    })
    .join(" · ");
}

function backupSection() {
  const status = h("dl", { class: "summary" });
  const message = h("p", { class: "form-message", role: "alert" });
  const reminderSelect = h(
    "select",
    { id: "reminder-days" },
    [1, 3, 7, 14].map((days) => h("option", { value: String(days) }, days === 1 ? "1 day" : `${days} days`)),
  );
  reminderSelect.addEventListener("change", () => setSetting("backupReminderDays", Number(reminderSelect.value)));

  // One file box for both buttons; it remembers which was clicked.
  let merging = false;
  // .txt too: Windows hides file endings, so a file saved from Notepad as
  // "pack.json" may really be "pack.json.txt" and would be hidden otherwise.
  const fileInput = h("input", { type: "file", accept: ".json,application/json,.txt,text/plain", hidden: true });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = ""; // so choosing the same file again still works
    const merge = merging;
    merging = false;
    if (file) await (merge ? startMerge(file, message) : startImport(file, message));
  });

  const section = h(
    "section",
    { class: "panel", id: "backup", "aria-labelledby": "backup-heading" },
    h("h2", { class: "label", id: "backup-heading" }, "Backup"),
    status,
    h(
      "div",
      { class: "button-row" },
      h("button", { type: "button", onclick: exportWorkspace }, "Export backup ", keyCaps(keyFor("backup"))),
      h("button", { type: "button", onclick: () => { merging = false; fileInput.click(); } }, "Import backup or setup file…"),
      h("button", { type: "button", onclick: () => { merging = true; fileInput.click(); } }, "Merge a backup…"),
      fileInput,
    ),
    message,
    h(
      "p",
      { class: "muted small" },
      "Import replaces everything here with the backup. Merge combines them: use it when you’ve made changes on two computers. ",
      "Then export from this computer and import that file on the other, so both match.",
    ),
    h(
      "p",
      {},
      h("label", { for: "reminder-days" }, "Remind me to back up after "),
      reminderSelect,
      " of unsaved changes.",
    ),
    cloudFolderTip(),
    h(
      "p",
      { class: "muted small" },
      "A backup is one .json file with everything in the app, including student names. ",
      "Your browser may save it to Downloads: move it into your cloud folder, or set the browser to ask where to save downloads. ",
      "To move to another computer, import it there from the same folder.",
    ),
    h(
      "div",
      { class: "start-over" },
      h("h3", { class: "label" }, "Start over"),
      h("p", { class: "muted small" }, "Erase everything in the app on this computer (classes, plans, grades, scans, standards, settings) and begin again. Your look (theme, font, colors) stays."),
      h("button", { type: "button", onclick: startOver }, "Start over…"),
    ),
  );

  async function refresh() {
    const s = await backupStatus();
    reminderSelect.value = String(s.reminderDays);
    fill(status,
      h("dt", {}, "Last backup"),
      h("dd", {}, s.lastBackupAt ? formatDateTime(s.lastBackupAt) : "Never"),
      h("dt", {}, "Not backed up"),
      h(
        "dd",
        {},
        s.changesSinceBackupAt
          ? `Changes since ${formatDate(s.changesSinceBackupAt)} (${daysAgo(s.changesSinceBackupAt)})`
          : "Nothing. Everything is in your last backup.",
      ),
    );
  }
  whileConnected(section, "settingschange", refresh);
  whileConnected(section, "datachange", refresh);
  whileConnected(section, "visibilitychange", refresh); // "3 days ago" stays current
  refresh();
  return section;
}

// Erase everything, after a backup offer and typing ERASE.
async function startOver() {
  const current = await countAll();
  const box = h("input", { type: "text", class: "plain-search", id: "erase-confirm", autocomplete: "off", spellcheck: "false" });
  const cancel = h("button", { type: "button" }, "Cancel");
  const erase = h("button", { type: "button", class: "button-strong", disabled: true }, "Erase everything");
  const dialog = h(
    "dialog",
    { "aria-labelledby": "start-over-title" },
    h("h2", { id: "start-over-title" }, "Start over?"),
    h("p", {}, h("strong", {}, "In the app now: "), (countsText(current, { skipZeros: true }) || "nothing") + "."),
    h("p", {}, "All of it will be erased from this computer. This can’t be undone, except by importing a backup."),
    h("p", {}, h("button", { type: "button", onclick: exportWorkspace }, "Export a backup first")),
    h("p", {}, h("label", { for: "erase-confirm" }, "Type ERASE to confirm "), box),
    h("div", { class: "dialog-actions" }, cancel, erase),
  );
  box.addEventListener("input", () => (erase.disabled = box.value.trim().toUpperCase() !== "ERASE"));
  box.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !erase.disabled) erase.click();
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  erase.addEventListener("click", async () => {
    erase.disabled = true;
    try {
      await eraseWorkspace();
    } catch (error) {
      dialog.close();
      announce("Couldn’t erase: " + error.message);
      return;
    }
    clearUndo();
    // Reopen fresh: every page rebuilds and the welcome box appears.
    history.replaceState(null, "", location.pathname);
    location.reload();
  });
  document.body.append(dialog);
  dialog.showModal();
  cancel.focus();
}

async function startImport(file, message) {
  message.textContent = "";
  let result;
  try {
    result = await readBackupFile(file);
  } catch (error) {
    message.textContent = error.message;
    return;
  }
  if (result.setup) return startSetupImport(result, message);
  const { backup, counts } = result;
  const current = await countAll();

  const ok = await confirmAction({
    title: "Replace everything with this backup?",
    message: [
      h("p", {}, h("strong", {}, "Backup from " + formatDateTime(backup.exportedAt) + ": "), countsText(counts) + "."),
      h("p", {}, h("strong", {}, "In the app now: "), countsText(current) + "."),
      h("p", {}, "Everything currently in the app will be replaced. This can’t be undone."),
    ],
    extra: h(
      "p",
      {},
      h("button", { type: "button", onclick: exportWorkspace }, "Export current data first"),
    ),
    confirmLabel: "Replace everything",
  });
  if (!ok) return;

  try {
    await importWorkspace(backup);
    clearUndo(); // everything underneath changed
    message.textContent = "Backup imported.";
  } catch (error) {
    message.textContent = "The backup couldn’t be imported, and nothing was changed. " + error.message;
  }
}

// Merge a backup from another computer: review, then combine.
async function startMerge(file, message) {
  message.textContent = "";
  let result;
  try {
    result = await readBackupFile(file);
  } catch (error) {
    message.textContent = error.message;
    return;
  }
  if (result.setup) {
    message.textContent = "That’s a setup file. Use “Import backup or setup file…” to add it.";
    return;
  }
  message.textContent = "Comparing…";
  let plan;
  try {
    plan = await planMerge(result.backup);
  } catch (error) {
    message.textContent = "The backup couldn’t be read for merging. " + error.message;
    return;
  }
  message.textContent = "";
  const choices = await openMergeDialog(plan, result.backup, { exportFirst: exportWorkspace });
  if (!choices) return;
  try {
    const r = await applyMerge(plan, choices);
    message.textContent = `Merged: ${r.added} added, ${r.updated} updated, ${r.removed} removed. Export a backup now and import it on your other computer so both match.`;
  } catch (error) {
    message.textContent = "The merge couldn’t be saved, and nothing was changed. " + error.message;
  }
}

// A setup file adds to what's there; nothing is replaced.
async function startSetupImport({ setup, counts }, message) {
  const ok = await confirmAction({
    title: "Add this setup to the app?",
    message: [
      h("p", {}, h("strong", {}, (setup.title ?? "Setup file") + ": "), countsText(counts, { skipZeros: true }) + "."),
      h("p", {}, "These are added to what’s already in the app. Anything already there with the same name, rotation number, or date is skipped. Nothing is deleted."),
    ],
    confirmLabel: "Add setup",
  });
  if (!ok) return;
  try {
    const { added, skipped } = await importSetup(setup);
    const skippedText = countsText(skipped, { skipZeros: true });
    message.textContent =
      `Added ${countsText(added, { skipZeros: true }) || "nothing new"}.` + (skippedText ? ` Skipped (already there): ${skippedText}.` : "");
  } catch (error) {
    message.textContent = "The setup file couldn’t be imported, and nothing was changed. " + error.message;
  }
}

function storageSection() {
  const scansPart = h("div", { class: "storage-scans" });
  const scanList = h("div", {});
  const otherLine = h("dd", {});
  const browserLine = h("dd", {});
  const protection = h("dd", {});
  const contents = h("dd", { class: "num" });
  const limitSelect = h(
    "select",
    { id: "scan-limit" },
    SCAN_LIMIT_CHOICES.map((mb) => h("option", { value: String(mb) }, `${mb} MB`)),
  );
  limitSelect.addEventListener("change", async () => {
    await setScanLimit(Number(limitSelect.value));
    refresh();
  });

  const section = h(
    "section",
    { class: "panel", id: "storage", "aria-labelledby": "storage-heading" },
    h("h2", { class: "label", id: "storage-heading" }, "Storage"),
    h("h3", { class: "label" }, "Scans kept in the app"),
    scansPart,
    h(
      "p",
      { class: "small" },
      h("label", { for: "scan-limit" }, "Limit "),
      limitSelect,
    ),
    h(
      "p",
      { class: "muted small" },
      "The limit keeps backups working: a backup holds every scan kept in the app, and above about 400 MB of scans, browsers can’t make one. ",
      "Keep what you’re grading now in the app, and the rest in your cloud folder.",
    ),
    scanList,
    h(
      "dl",
      { class: "summary" },
      h("dt", {}, "Everything else"),
      otherLine,
      h("dt", {}, "In the app"),
      contents,
      h("dt", {}, "This browser"),
      browserLine,
      h("dt", {}, "Protection"),
      protection,
    ),
  );

  async function refresh() {
    const [usage, limit, other, estimate, counts, persistent, items, classes] = await Promise.all([
      scanUsage(),
      scanLimitBytes(),
      otherDataBytes(),
      browserEstimate(),
      countAll(),
      isStoragePersistent(),
      getAll("assignments"),
      getAll("classes"),
    ]);
    limitSelect.value = String(Math.round(limit / 1e6));
    const share = Math.min(1, usage.total / limit);
    const over = usage.total > limit;
    const nameOf = (scan) => {
      const item = items.find((i) => i.id === scan.itemId);
      const klass = classes.find((k) => k.id === scan.classId);
      return `${item ? itemName(item) : "Deleted classwork"} · ${klass ? classLabel(klass) : "deleted class"}`;
    };
    fill(
      scansPart,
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
    );
    fill(
      scanList,
      usage.byScan.length
        ? h(
            "table",
            { class: "data-table storage-table", "aria-label": "Scans kept in the app, largest first" },
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Classwork · class"), h("th", { scope: "col", class: "num" }, "Size"), h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, "Actions")))),
            h(
              "tbody",
              {},
              usage.byScan.map(({ scan, bytes }) =>
                h(
                  "tr",
                  {},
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
          )
        : h("p", { class: "muted small" }, "No scans are kept in the app."),
    );
    otherLine.textContent = `${formatSize(other)} (classes, rosters, plans, grades, settings)`;
    browserLine.textContent = estimate
      ? `Using ${formatSize(estimate.usage)} · allows up to ${formatSize(estimate.quota)}`
      : "This browser doesn’t say how much it allows.";
    contents.textContent = countsText(counts, { skipZeros: true }) || "Nothing yet";
    protection.textContent = persistent
      ? "Protected from automatic clearing. Still keep backups."
      : "Data may be cleared if the computer is low on space, or (in Safari) if the app isn’t opened for a while. Keep backups.";
  }
  whileConnected(section, "datachange", refresh);
  whileConnected(section, "settingschange", refresh);
  refresh();
  return section;
}

function guidesSection() {
  const box = h("input", { type: "checkbox", id: "guides-on", checked: guidesOn() });
  box.addEventListener("change", () => setGuidesOn(box.checked));
  const keys = h("input", { type: "checkbox", id: "page-keys-on", checked: pageKeysOn() });
  keys.addEventListener("change", () => setPageKeysOn(keys.checked));
  const tours = h("input", { type: "checkbox", id: "tours-on", checked: toursOn() });
  tours.addEventListener("change", () => setToursOn(tours.checked));
  return h(
    "section",
    { class: "panel", id: "guides", "aria-labelledby": "guides-heading" },
    h("h2", { class: "label", id: "guides-heading" }, "Guides"),
    h("label", { for: "guides-on", class: "check-label" }, box, " Show a step-by-step guide when making a new folder or classwork"),
    h("label", { for: "page-keys-on", class: "check-label" }, keys, " Show page keys (rotate, hide, zoom) beside the page in Grades"),
    h("label", { for: "tours-on", class: "check-label" }, tours, " Show a short tour the first time each page opens"),
    h(
      "div",
      { class: "button-row" },
      h("button", { type: "button", class: "small-button", onclick: () => startTour("App") }, "Take the tour"),
      h("button", { type: "button", class: "small-button", onclick: () => { resetToursSeen(); setToursOn(true); tours.checked = true; announce("Each page shows its tour again the next time it opens."); } }, "Show page tours again"),
    ),
    h("p", { class: "muted small" }, "Each guide and tour can be skipped. These settings are for this computer. The tour’s words are in tour.md, in the app’s folder."),
  );
}

// Every section, in groups: [id, glyph, title, one-line description].
// The title is for reading here; the section's own heading is shown.
const GROUPS = [
  {
    title: "This computer",
    sections: [
      ["appearance", "◐", "Appearance", "Theme, font, colors, and page order"],
      ["guides", "→", "Guides", "Step-by-step help for new plans"],
    ],
  },
  {
    title: "Your data",
    sections: [
      ["backup", "⇅", "Backup", "Save or restore everything as one file"],
      ["storage", "▣", "Storage", "Space used, and a limit for scans"],
    ],
  },
  {
    title: "School calendar",
    sections: [
      ["school-year", "▦", "School year", "First and last day, kind of schedule"],
      ["bell-schedule", "◷", "Bell schedule", "Periods and their times"],
      ["rotation-groups", "☷", "Class schedule", "Which classes meet when"],
      ["rotations", "↻", "Rotations or semesters", "When your classes change"],
      ["no-school", "⊘", "No-school days", "Holidays, breaks, PD days"],
      ["grading-periods", "▤", "Grading periods", "Quarters, trimesters, semesters"],
      ["sub-days", "⇄", "Sub days", "Days a sub covers your classes"],
    ],
  },
  {
    title: "Teaching",
    sections: [
      ["standards", "§", "Standards", "The standards you plan with"],
      ["grading", "%", "Grading", "Optional: missing work, a minimum score"],
      ["categories", "∑", "Gradebook categories", "Optional: one score per category, like Do-nows"],
      ["flags", "⚑", "Flags", "Your markers for student work"],
      ["labels", "●", "Color labels", "Marks on classwork, like rigor or focus"],
      ["grade-bands", "≡", "Grade bands", "Optional: names for groups of grades"],
      ["languages", "Aa", "Languages", "Optional: translate what students see"],
    ],
  },
  {
    title: "Classroom",
    sections: [
      ["jobs", "☐", "Jobs", "Classroom jobs that rotate each week"],
      ["table-jobs", "▣", "Table jobs", "One seat at every table, like “Reds get clay”"],
      ["seating", "⊞", "Seating charts", "Optional: who sits where"],
      ["note-tags", "#", "Note tags", "Labels for students’ daily notes, like Off task"],
      ["materials", "◫", "Materials", "Sets for clay, drawing…, remembered materials, and what can’t mix"],
    ],
  },
];

export const settingsPage = {
  path: "settings",
  title: "Setup",
  shortcut: ",",
  actions: [],
  // Settings is a single page with no side panels: every section in
  // groups, each one line (symbol, name, description) until opened.
  render: () => {
    const built = [appearanceSection(), guidesSection(), backupSection(), storageSection(), ...scheduleSections(), standardsSection(), gradingSection(), categoriesSection(), flagsSection(), labelsSection(), gradeBandsSection(), languagesSection(), jobsSection(), tableJobsSection(), seatingSection(), noteTagsSection(), materialsSection()];
    const byId = new Map(built.map((el) => [el.id, el]));
    const all = [];

    return {
      main: h(
        "div",
        {},
        donateButton(),
        h(
          "div",
          { class: "settings-page" },
        h("h1", { class: "visually-hidden" }, "Setup"), // the tab already says it
        h(
          "p",
          { class: "settings-actions small" },
          h("button", { type: "button", class: "small-button", onclick: () => all.forEach((el) => el.open()) }, "Expand all"),
          h("button", { type: "button", class: "small-button", onclick: () => all.forEach((el) => el.close()) }, "Collapse all"),
          h("a", { href: "#/welcome" }, "Getting started checklist"),
        ),
        GROUPS.map((group) =>
          h(
            "div",
            { class: "settings-group" },
            h("p", { class: "label settings-group-title", "aria-hidden": "true" }, group.title),
            group.sections.map(([id, glyph, , description]) => {
              const el = byId.get(id);
              if (!el) return null;
              all.push(makeCollapsible(el, { glyph, description }));
              return el;
            }),
          ),
        ),
        ),
      ),
    };
  },
};
