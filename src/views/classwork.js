// Plans: folders of classwork, kept on shelves (2026-12-08).
//
// On screen a unit is a "folder" and the old sorting folders are
// "shelves"; in the code and the stored data they keep their old names
// (unit, folder), so backups keep working.
//
// The page zooms in and out, like picking up a folder from a shelf:
//   shelf  a grid of folder outlines; the left panel picks the shelf
//   cover  one folder's cover (its info written on it), with its
//          classwork sticking out to the right: click it to open
//   open   the open folder: its timeline, classwork sheets and materials
//          (the right panel edits the selected classwork)
//   page   one classwork full page, with every field
// Esc (Back in the toolbar) steps back out one level. A path
// line at the top (shelf ▸ folder ▸ classwork) shows where you are.
// Classwork not in a folder opens on its own, one level in from the shelf.
//
// Everything saves as you type. Keys on this page:
//   N new folder · Shift+N new classwork not in a folder · I new classwork
//   in the open folder · Shift+I add existing classwork · Enter full page
//   ↑/↓ previous/next item · ←/→ move item a day · Shift+←/→ shorter/longer
//   Delete remove the selected item · Esc back out

import { workJobsField } from "./parts/work-jobs.js";
import { h, keyCaps, keyed, whileConnected, fill, autoGrow, nameBox, numberedChoices } from "../ui/dom.js";
import { words } from "../data/target-words.js";
import { keyFor } from "../ui/keyboard.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { confirmAction } from "../ui/confirm.js";
import { createAutosave, bindText } from "../ui/autosave.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick, modKey } from "../ui/selection.js";
import { GRADES, gradeRangeLabel, coversGrade } from "../data/grades.js";
import { gradeRangeControl } from "./parts/grade-range.js";
import { getSetting, setSetting, newId } from "../data/db.js";
import { listClasses, currentClass } from "../data/classes.js";
import { listStandards, listPacks } from "../data/standards.js";
import {
  ITEM_TYPES,
  typeLabel,
  isQuick,
  asksQuestion,
  listUnits,
  saveUnit,
  createUnit,
  deleteUnit,
  duplicateUnit,
  reuseUnit,
  masterOf,
  copiesOf,
  unitName,
  unitLength,
  nextOpenDay,
  onTimeline,
  listItems,
  listAllItems,
  saveItem,
  createItem,
  deleteItems,
  deleteUnits,
  saveItems,
  duplicateItem,
  copyItems,
  itemName,
  repeatKey,
  groupRepeats,
  listTargets,
  saveTarget,
  timelineOrder,
  GRASPS,
} from "../data/classwork.js";
import { samePage, withContent, addRepeat, withStudentWork } from "../data/repeats.js";
import { renderStandardsField } from "./parts/standards-field.js";
import { renderTargetsField } from "./parts/targets-field.js";
import { goalsTree } from "./parts/goals-tree.js";
import { openGraspsWindow, openGoalsWindow } from "./parts/folder-windows.js";
import { goalsToRead, objectiveWords } from "./parts/product-strip.js";
import { openVocabularyWindow } from "./parts/vocabulary-window.js";
import { openFamilySlip } from "./parts/family-slip.js";
import { openFamilyReplies } from "./parts/family-replies.js";
import { openVocabularyPrint } from "./parts/vocabulary-print.js";
import { writtenWords, slipWords, MAX_SLIP_WORDS } from "../data/vocabulary.js";
import { renderFolderTimeline, timelineTarget, ghostDrag } from "./parts/folder-timeline.js";
import { renderChecklist } from "./parts/checklist.js";
import { classworkSetup } from "./parts/classwork-setup.js";
import { openRubricEditor } from "./parts/rubric-editor.js";
import { openBlueprint } from "./parts/blueprint-dialog.js";
import { openQuestions } from "./parts/questions-dialog.js";
import { openQuizPrint } from "./parts/quiz-print.js";
import { describeQuestions } from "../data/questions.js";
import { hasBlueprint, describeBlueprint } from "../data/blueprint.js";
import { openScheduleDialog } from "./parts/schedule-dialog.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { beforeUndo } from "../data/undo.js";
import { openPickDialog } from "../ui/pick-dialog.js";
import { SLIP_TYPES, slipFor, printSlips } from "./parts/slips.js";
import { goalsFor, hasGoals, printGoals } from "./parts/goals-print.js";
import { askPrintLanguage } from "./parts/print-language.js";
import { openTranslations } from "./parts/translations-dialog.js";
import { unitRows, itemRows, slipWordRows, questionRows, vocabularyRows } from "../data/translations.js";
import { listLanguages } from "../data/languages.js";
import { listTrash, restoreFromTrash, deleteForGood, daysLeft, TRASH_DAYS } from "../data/trash.js";
import { openSmartFolderDialog } from "./parts/smart-folder-dialog.js";
import { todayIso } from "../data/dates.js";
import { openItemGuide, guidesOn } from "./parts/guides.js";
import { listFolders, saveFolder, deleteFolder, addToFolder, removeFromFolder, moveFolder, sortFolders, ruleFields, matchesRules, contentsOf, LIBRARY, EVERYTHING, RECENTLY_DELETED } from "../data/folders.js";
import { classLabel } from "../data/classes.js";
import { listLabels, toggleLabel } from "../data/labels.js";
import { loadCategories, categoryName } from "../data/categories.js";
import { markShape } from "../data/flags.js";
import { listBands, gradeText, bandRangeText } from "../data/grade-bands.js";
import { labelMark, labelMarks, labelKeys, waitForDigit } from "../ui/label-mark.js";
import { loadSchedule } from "../data/schedule.js";
import { formatRange, formatWithWeekday, formatShort } from "../data/dates.js";
import { listClassChecks, checksForFolder, latestOnTarget, timelineChecks, checkDaysOf, folderTargetIds } from "../data/class-checks.js";
import { outlineOf, outlineLength, partEnd, partName, newPart, byStart, placePart } from "../data/outline.js";
import {
  listPlacements,
  savePlacement,
  removePlacement,
  scheduleUnit,
  scheduleItem,
  unitDates,
  defaultStart,
  shiftItem,
  resetShift,
  effectiveDate,
} from "../data/scheduling.js";
import { scoringMode, chooseScoring, QUICK_PRESETS, OLD_QUICK_PRESETS, RANGE_LIMIT, quickScoring, rangeScoring, rubricScoring, scoringFor, describeScoring, sortLevels } from "../data/rubrics.js";

let view = null; // the page on screen, for toolbar shortcuts
let focusWhenBuilt = null; // id of a field to focus once the editor is drawn

// Whether the last thing the teacher did was a key press (not a click), so a
// cover opened with the mouse can keep its sheets tucked in (see openCover).
let lastInputWasKey = false;
document.addEventListener("keydown", () => (lastInputWasKey = true), true);
document.addEventListener("pointerdown", () => (lastInputWasKey = false), true);

// Remembered selection: { unitId, itemId, level } or { itemId, level } for
// classwork not in a folder. level: "shelf", "cover", "open" or "page"; without
// one (older saves, and new work) what's named is open.
const SELECTION = "classworkSelection";
const KEPT = `It stays on the Recently deleted shelf for ${TRASH_DAYS} days, where you can restore it.`;

async function defaultGrade() {
  return (await currentClass(await listClasses()))?.grade ?? "";
}

// New folder: a small box asks for its name, grade level and shelf, then
// its cover shows. shelfId: the shelf being looked at, chosen to start with.
async function startNewUnit(shelfId = null) {
  const [grade, bands, all] = await Promise.all([defaultGrade(), listBands(), listFolders()]);
  const shelves = all.filter((f) => f.kind === "folder"); // smart shelves fill themselves
  const values = await openFormDialog({
    title: "New folder",
    fields: [
      { name: "title", label: "Folder name", required: true },
      {
        name: "grade",
        label: "Grade level",
        type: "select",
        value: grade,
        options: [
          { value: "", label: "Choose a grade level" },
          ...bands.map((b) => ({ value: `band:${b.id}`, label: b.name ? `${b.name} (${bandRangeText(b)})` : bandRangeText(b) })),
          ...GRADES.map((g) => ({ value: g.id, label: g.label })),
        ],
      },
      ...(shelves.length
        ? [{ name: "shelfId", label: "Shelf", type: "select", value: shelfId ?? "", options: [{ value: "", label: "No shelf" }, ...shelves.map((f) => ({ value: f.id, label: f.name }))] }]
        : []),
    ],
    submitLabel: "Make folder",
    validate: (v) => (v.title.trim() ? null : "Give the folder a name."),
  });
  if (!values) return;
  const band = bands.find((b) => `band:${b.id}` === values.grade);
  const unit = await createUnit({
    title: values.title.trim(),
    grade: band ? band.from : values.grade,
    gradeTo: band && band.to !== band.from ? band.to : "",
    shelfId: values.shelfId,
  });
  await setSetting(SELECTION, { unitId: unit.id, itemId: null, level: "cover" });
}

async function startNewStandalone() {
  const item = await createItem({ type: "do-now", grade: await defaultGrade() });
  const guide = guidesOn();
  if (!guide) focusWhenBuilt = "i-title";
  await setSetting(SELECTION, { unitId: null, itemId: item.id });
  if (guide) openItemGuide(item.id);
}

const field = (id, label, control, hint) =>
  h("div", { class: "form-row" }, h("label", { for: id }, label, hint ? h("span", { class: "muted small" }, ` (${hint})`) : null), control);

// Checkboxes for picking some of the unit's standards or targets.
function subsetChecklist(idPrefix, options, chosenIds, onToggle) {
  if (!options.length) return h("p", { class: "muted small" }, "None in the folder yet.");
  return h(
    "div",
    { class: "subset-list" },
    options.map((o) => {
      const box = h("input", { type: "checkbox", id: `${idPrefix}-${o.id}`, checked: chosenIds.includes(o.id) });
      box.addEventListener("change", () => onToggle(o.id, box.checked));
      return h("div", { class: "pick-item" }, box, h("label", { for: `${idPrefix}-${o.id}` }, o.label));
    }),
  );
}

function createView(showDetail, setPanels) {
  const leftBox = h("div", { class: "plans-left" });
  // Inside a folder the left panel holds its overview instead (renderSide).
  const sideBox = h("div", { class: "plans-side", hidden: true });
  const leftPanel = h("div", {}, leftBox, sideBox);
  const main = h("div", { class: "builder" });

  // Data
  let units = [];
  let standalone = [];
  let unitItems = []; // items of the open unit
  let standards = [];
  let packs = [];
  let targets = [];
  let languages = []; // translated into (Setup → Languages)
  let labels = []; // color labels (Setup → Color labels)
  let categories = { list: [], byType: {} }; // gradebook categories (Setup → Gradebook categories)
  let bands = []; // grade bands (Setup → Grade bands)
  let classChecks = []; // class checks (Teach), for Got it % beside the folder's targets
  let classes = [];
  let schedule = null; // bell schedule, rotations, no-school days...
  let placements = []; // where units and classwork are scheduled

  // What's open
  let unit = null; // the open unit (edited in place)
  let item = null; // the selected item (in the unit, or standalone)
  let builtUnitId; // which unit/standalone item the main view was built for
  let builtItemId;
  let unitSave = null;
  let folderWindow = null; // the Overview, Learning goals or Vocabulary window, while open (see inFolderWindow)
  let goalsTreeNow = null; // the learning goals tree on screen (in the Learning goals window)
  let itemSave = null;
  let timelineBox = null;
  let itemEditor = null; // { element, syncPosition() }
  // How far in: "shelf", "cover", "open" or "page" (see the top of this file).
  let level = "shelf";
  let builtLevel = null;
  let cameFrom = null; // the folder just left, to put the keyboard back on it on the shelf
  let pathBox = null; // the path line at the top of the middle

  // Multi-select on the timeline and in the left list. One selected
  // timeline item opens its editor; several show a group panel.
  const itemSel = createSelection({ order: () => unitItems.map((i) => i.id), onChange: onTimelineSelection });
  let checkSel = null; // the class day of the selected class check on the timeline (never with classwork selected)
  let partSel = null; // the id of the selected part of the outline (never with classwork or a class check selected)
  let partPanel = null; // the selected part in the right panel: { part, element }
  let naming = null; // the part of the outline being named: { id, box, part }; the timeline isn't redrawn meanwhile
  let outlineSave = null; // the outline's last save, while it may still be going
  let selectAfterLoad = null; // an item just added or copied, to open once it's loaded
  let leftOrder = []; // ids shown in the left list, in order
  const kindOf = new Map(); // id -> "unit" | "item" (for the left list)
  const listSel = createSelection({ order: () => leftOrder, onChange: onListSelection });

  const flushAll = () => Promise.all([unitSave?.flush(), itemSave?.flush(), folderWindow?.autosave.flush(), goalsTreeNow?.flush(), outlineSave]);
  const remember = () => setSetting(SELECTION, { unitId: unit?.id ?? null, itemId: item?.id ?? null, level });

  // ── Left panel: search and filters, Folders, then the lists ──
  // Like Lightroom: pick a source on the left (a built-in view, a
  // folder, or a smart folder), narrow it with the filter
  // bar, and the units and classwork it holds are listed below.
  let folders = [];
  let trash = []; // Recently deleted, newest first (data/trash.js)
  let allItems = []; // every classwork item, for looking inside units
  // The selected view or folder; null = nothing selected (everything shows).
  let sourceId = null;
  let sourceRestored = false;
  // After clicking empty space in the left panel (or working in the
  // middle), the lists don't highlight the open unit or classwork.
  let listQuiet = false;
  // An open folder stays open while you work in the middle, but isn't
  // selected then (not highlighted; ⌫ doesn't delete it).
  let folderActive = true;
  const filters = { grade: "", bandId: "", type: "", labelId: "", classId: "" };

  // The left panel, as in mockups/plans-folders.html: search, filter
  // chips, the shelves, then what the chosen shelf holds (folders, with
  // copies for other grades under their master, and on All folders the
  // classwork not in a folder).
  const search = h("input", { type: "search", id: "classwork-search", placeholder: "Search", "aria-label": "Search folders and classwork" });
  const filterRow = h("div", { class: "plans-filters", role: "group", "aria-label": "Filters" });
  const tree = h("nav", { class: "plans-shelves", "aria-label": "Shelves" });
  const shelfHead = h("div", { class: "plans-left-head" });
  const lists = h("div", {});
  search.addEventListener("input", renderLeft);
  leftBox.append(search, filterRow, tree, shelfHead, lists);

  // The left panel and the middle take turns:
  //   empty space in the left panel: let go of the folder and the list
  //     selection (the open folder folds up);
  //   anywhere in the middle: the folder stays open but isn't selected,
  //     and the list selection lets go, so keys like F act on the timeline.
  const CONTROLS = "button, input, select, textarea, a, label, [draggable='true']";
  leftBox.addEventListener("pointerdown", (e) => {
    if (e.target.closest(CONTROLS)) return;
    const hadFolder = isUserFolder(currentSource());
    if (!hadFolder && !listSel.size && listQuiet) return;
    if (hadFolder) leaveFolder();
    letGoOfList();
    renderLeft();
    renderRight();
  });
  main.addEventListener("pointerdown", () => {
    if (level === "shelf") return; // the shelf grid selects like the list
    const hadFolder = isUserFolder(currentSource()) && folderActive;
    if (!hadFolder && listSel.size <= 1) return;
    folderActive = false; // still open, just not selected
    listSel.only(null, { silent: true });
    renderLeft();
  });

  const ruleCtx = () => ({ standards, targets, classes, placements, schedule, labels, bands, today: todayIso() });

  // Every unit (with its classwork) and standalone item, using the open
  // one's unsaved edits.
  const inFolders = { has: (id) => folders.some((f) => f.kind === "folder" && f.members?.includes(id)) };
  function things() {
    const byUnit = new Map();
    for (const i of allItems) if (i.unitId) byUnit.set(i.unitId, [...(byUnit.get(i.unitId) ?? []), i]);
    return [
      ...units.map((u) => ({ kind: "unit", record: u.id === unit?.id ? unit : u, items: u.id === unit?.id ? itemsNow() : byUnit.get(u.id) ?? [] })),
      ...standalone.map((i) => ({ kind: "item", record: !unit && item?.id === i.id ? item : i })),
      // Classwork inside a unit that was added to a folder (from the timeline).
      ...allItems.filter((i) => i.unitId && inFolders.has(i.id)).map((i) => ({ kind: "unit-item", record: i, unit: units.find((u) => u.id === i.unitId) })),
    ];
  }

  const sources = () => [...LIBRARY, ...folders, RECENTLY_DELETED];
  const currentSource = () => sources().find((x) => x.id === sourceId) ?? EVERYTHING;
  const isUserFolder = (x) => Boolean(x?.kind);

  function selectSource(id) {
    sourceId = id;
    folderActive = true;
    setSetting("classworkFolder", id);
    listSel.only(null, { silent: true });
    listQuiet = false;
    // The left panel is in use now: let go of the timeline selection.
    if (itemSel.size) itemSel.only(null); // (redraws the panels itself)
    renderLeft();
    renderRight();
  }

  // Not in a folder any more: nothing selected (everything shows). The
  // caller redraws; then the middle takes over (see focusCenter).
  function leaveFolder() {
    sourceId = null;
    setSetting("classworkFolder", sourceId);
    listSel.only(null, { silent: true });
    queueMicrotask(focusCenter);
  }

  // Hand the selection to the middle: the open unit's timeline, with its
  // top classwork selected (unless something there is already), and the
  // keyboard on it, so arrows, F and the rest act there.
  function focusCenter() {
    if (!unit || !unitItems.length || !main.isConnected) return;
    if (!itemSel.size) itemSel.only(unitItems[0].id);
    const id = itemSel.list()[0];
    timelineBox?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }

  // Nothing in the lists selected or highlighted (the open unit stays open
  // in the middle). The caller redraws.
  function letGoOfList() {
    listSel.only(null, { silent: true });
    listQuiet = true;
  }

  // Each filter is a small chip (a dropdown): "All grades", "Any type"...
  // A chip in use shows its choice in the accent color.
  function renderFilters() {
    const focused = filterRow.contains(document.activeElement) ? document.activeElement.id : null;
    const chip = (id, anyLabel, name, options, key) => {
      const select = h(
        "select",
        { id, class: `filter-chip${filters[key] ? " is-on" : ""}`, "aria-label": `Filter by ${name}` },
        h("option", { value: "" }, anyLabel),
        options.map(([v, text]) => h("option", { value: v, selected: v === filters[key] }, text)),
      );
      select.addEventListener("change", () => {
        filters[key] = select.value;
        renderLeft();
      });
      return select;
    };
    const active = Object.values(filters).some(Boolean);
    fill(
      filterRow,
      chip("filter-grade", "All grades", "grade", GRADES.map((g) => [g.id, g.label]), "grade"),
      bands.length ? chip("filter-band", "Any band", "grade band", bands.map((b) => [b.id, b.name || bandRangeText(b)]), "bandId") : null,
      chip("filter-type", "Any type", "type", ITEM_TYPES.map((t) => [t.id, t.label]), "type"),
      labels.length ? chip("filter-label", "Any label", "color label", labels.map((l) => [l.id, `${markShape(l)} ${l.name}`]), "labelId") : null,
      chip("filter-class", "Any class", "class", classes.map((c) => [c.id, classLabel(c)]), "classId"),
      active
        ? h("button", { type: "button", class: "filter-clear", onclick: () => { filters.grade = filters.bandId = filters.type = filters.labelId = filters.classId = ""; renderLeft(); search.focus(); } }, "× Clear")
        : null,
    );
    if (focused) document.getElementById(focused)?.focus();
  }

  // Built-in shelves can't be edited. A smart shelf (and the built-in
  // ones that fill themselves) has a ◇; a hand-made shelf has no mark.
  const isBuiltIn = (x) => String(x.id).startsWith("lib:");
  function sourceMark(x) {
    if (x.kind !== "smart" && !x.rules) return null;
    return [h("span", { class: "smart-mark", "aria-hidden": "true", title: "Smart shelf: fills itself" }, "◇ "), h("span", { class: "visually-hidden" }, "Smart shelf: ")];
  }

  // While dragging a folder, which one (dataTransfer can't be read
  // during dragover, only on drop).
  let draggingFolder = null;
  const FOLDER_TYPE = "application/x-folder";
  const CLASSWORK_TYPE = "application/x-classwork";
  const dragKind = (e) => (e.dataTransfer.types.includes(FOLDER_TYPE) ? "folder" : e.dataTransfer.types.includes(CLASSWORK_TYPE) ? "classwork" : null);

  // Make an element a drop target. accept(kind, event) says whether this
  // drop would do something; drop(kind, event) does it.
  function dropZone(el, { accept, drop }) {
    // Both dragenter and dragover must say yes, or some browsers (Safari) won't drop.
    for (const type of ["dragenter", "dragover"]) {
      el.addEventListener(type, (e) => {
        const kind = dragKind(e);
        if (!kind || !accept(kind)) return;
        e.preventDefault();
        el.classList.add("drop-target");
      });
    }
    el.addEventListener("dragleave", () => el.classList.remove("drop-target"));
    el.addEventListener("drop", (e) => {
      const kind = dragKind(e);
      el.classList.remove("drop-target");
      if (!kind || !accept(kind)) return;
      e.preventDefault();
      drop(kind, e);
    });
  }

  // ── Dragging out of the left panel onto the middle ──
  // Picking up a folder or classwork (in a hand-made folder) turns the
  // middle into a drop zone: drop a folder to delete it, or classwork to
  // take it out of the folder. Undo brings either back.
  let centerDrop = null;
  // strip: only a band along the bottom of the middle, leaving the open
  // unit's timeline free to drop classwork onto (to copy it there).
  function showCenterDrop(what, { strip = false } = {}) {
    hideCenterDrop();
    const r = main.getBoundingClientRect();
    // Always down to the bottom of the window, so the zone fills the
    // middle even when it's nearly empty (no unit open yet).
    const bottom = window.innerHeight;
    const top = strip ? Math.max(r.top, bottom - 96) : Math.max(r.top, 0);
    const zone = h(
      "div",
      { class: `center-drop${strip ? " is-strip" : ""}`, style: `left: ${r.left}px; top: ${top}px; width: ${r.width}px; height: ${Math.max(0, bottom - top)}px;` },
      h("p", {}, what.title, h("span", { class: "muted" }, what.detail)),
    );
    for (const type of ["dragenter", "dragover"]) {
      zone.addEventListener(type, (e) => {
        e.preventDefault();
        zone.classList.add("is-over");
      });
    }
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      hideCenterDrop();
      what.drop();
    });
    document.body.append(zone);
    centerDrop = zone;
  }
  function hideCenterDrop() {
    centerDrop?.remove();
    centerDrop = null;
  }
  // However the drag ends (even if the list redrew under it), the zone goes.
  whileConnected(main, "dragend", hideCenterDrop);

  // ── Copying classwork by dragging ──
  // What's being dragged (dataTransfer can't be read during dragover):
  // { ids, from: "list" | "timeline", unitId (the timeline's unit) }.
  let dragging = null;
  whileConnected(main, "dragend", () => endDrag());
  function startDrag(drag) {
    dragging = drag;
  }
  function endDrag() {
    dragging = null;
  }
  const classworkIds = (ids) => ids.filter((id) => allItems.some((i) => i.id === id));
  // Onto a unit in the left list: classwork from anywhere but that unit's own timeline.
  const canDropOnUnit = (unitId) => Boolean(dragging) && classworkIds(dragging.ids).length > 0 && !(dragging.from === "timeline" && dragging.unitId === unitId);

  const copiedWords = (ids) => {
    const first = allItems.find((i) => i.id === ids[0]);
    return ids.length === 1 && first ? `“${itemName(first)}”` : `${ids.length} classwork items`;
  };
  const addedWords = ({ addedStandards: s, addedTargets: t }) => {
    const parts = [s ? `${s} ${s === 1 ? "standard" : "standards"}` : "", t ? words().count(t) : ""].filter(Boolean);
    return parts.length ? ` The folder now also lists ${parts.join(" and ")} the copy covers.` : "";
  };
  // The open unit is edited in place: give it what copyItems added, so its
  // next save doesn't drop them.
  function patchOpenUnit(unitId, copies) {
    if (!unit || unit.id !== unitId) return;
    unit.standardIds = [...new Set([...unit.standardIds, ...copies.flatMap((c) => c.standardIds)])];
    unit.targetIds = [...new Set([...unit.targetIds, ...copies.flatMap((c) => c.targetIds)])];
  }

  // Standards and targets the copies cover that the folder doesn't list
  // yet. Asks once: put them on the cover, or leave them off the copies.
  // Answers "add", "drop", or null (cancelled).
  async function standardsChoice(ids, target) {
    const sources = classworkIds(ids).map((id) => allItems.find((i) => i.id === id)).filter(Boolean);
    const now = target.id === unit?.id ? unit : target;
    const newStd = [...new Set(sources.flatMap((i) => i.standardIds ?? []))].filter((id) => !(now.standardIds ?? []).includes(id));
    const newTgt = [...new Set(sources.flatMap((i) => i.targetIds ?? []))].filter((id) => !(now.targetIds ?? []).includes(id));
    if (!newStd.length && !newTgt.length) return "add";
    const what = [
      newStd.length ? `${newStd.length} ${newStd.length === 1 ? "standard" : "standards"}` : "",
      newTgt.length ? words().count(newTgt.length) : "",
    ].filter(Boolean).join(" and ");
    const named = [
      ...newStd.map((id) => standards.find((x) => x.id === id)).filter(Boolean).map((x) => `${x.code} ${x.text}`),
      ...newTgt.map((id) => targets.find((t) => t.id === id)).filter(Boolean).map((t) => t.text),
    ];
    const answer = await confirmAction({
      title: `${copiedWords(ids)} ${sources.length === 1 ? "covers" : "cover"} ${what} that ${newStd.length + newTgt.length === 1 ? "isn’t" : "aren’t"} on the ${unitName(target)} cover`,
      message: [h("ul", { class: "small muted" }, named.slice(0, 6).map((t) => h("li", {}, t)), named.length > 6 ? h("li", {}, `and ${named.length - 6} more`) : null)],
      confirmLabel: "Add it to the cover",
      alternative: { label: sources.length === 1 ? "Leave it off this classwork" : "Leave it off these classwork" },
    });
    return answer === true ? "add" : answer === "alternative" ? "drop" : null;
  }

  async function copyOntoTimeline(ids, day) {
    ids = classworkIds(ids);
    if (!unit || !ids.length) return;
    await flushAll();
    const choice = await standardsChoice(ids, unit);
    if (!choice) return;
    const result = await copyItems(ids, unit.id, { startDay: day, standards: choice });
    patchOpenUnit(unit.id, result.copies);
    selectAfterLoad = result.copies[0]?.id ?? null;
    announce(`Copied ${copiedWords(ids)} onto day ${day}. The copy is separate: changing it leaves the original alone.${addedWords(result)}`);
  }

  async function copyIntoUnit(target, drag) {
    const ids = classworkIds(drag.ids);
    if (!ids.length) return;
    await flushAll();
    const choice = await standardsChoice(ids, target);
    if (!choice) return;
    // From a timeline: the same days. From the left panel: after the unit's last day.
    const theirs = allItems.filter((i) => i.unitId === target.id);
    const startDay = drag.from === "timeline" ? null : unitLength(theirs) + (theirs.length ? 1 : 0);
    const result = await copyItems(ids, target.id, { startDay, standards: choice });
    patchOpenUnit(target.id, result.copies);
    const days = result.copies.map((c) => c.startDay);
    announce(`Copied ${copiedWords(ids)} into ${unitName(target)} (from day ${Math.min(...days)}).${addedWords(result)}`);
  }

  whileConnected(main, "drop", () => queueMicrotask(hideCenterDrop));

  async function dropFolderToDelete(x) {
    await deleteFolder(x);
    if (sourceId === x.id) leaveFolder();
    announce(`Deleted the shelf ${x.name}. Its folders and classwork stay in Plans. Undo brings the shelf back.`);
  }
  async function dropOutOfFolder(ids) {
    const x = currentSource();
    await removeFromFolder(x, ids);
    announce(`Took ${ids.length} off ${x.name}. ${ids.length === 1 ? "It stays" : "They stay"} in Plans.`);
  }

  // In front of a folder of the same kind, or (on the Folders heading) to
  // the end of its kind.
  async function dropFolderOn(target) {
    const moving = folders.find((f) => f.id === draggingFolder);
    draggingFolder = null;
    if (!moving || moving.id === target?.id) return;
    await moveFolder(moving.id, { beforeId: target?.id ?? null });
    announce(`Moved “${moving.name}”.`);
  }

  // What a shelf lists: its folders, and classwork (on All folders, the
  // classwork not in a folder). While searching, classwork inside the
  // listed folders shows too, so it can be found.
  function listed(source, all, fields, searching = false) {
    const shown = contentsOf(source, all, fields);
    if (!searching || source?.kind === "folder") return shown;
    const have = new Set(shown.map((t) => t.record.id));
    const listedUnits = new Set(shown.filter((t) => t.kind === "unit").map((t) => t.record.id));
    const now = itemsNow();
    return [
      ...shown,
      ...allItems
        .filter((i) => i.unitId && !have.has(i.id) && listedUnits.has(i.unitId))
        .map((i) => ({ kind: "unit-item", record: now.find((x) => x.id === i.id) ?? i, unit: i.unitId === unit?.id ? unit : units.find((u) => u.id === i.unitId) })),
    ];
  }

  // A shelf's count: its folders (a copy listed with its master isn't
  // counted again) and its classwork, but not All folders' loose classwork.
  function countOf(x, all, fields) {
    if (x.id === RECENTLY_DELETED.id) return trash.length;
    const shown = listed(x, all, fields);
    const ids = new Set(shown.map((t) => t.record.id));
    return shown.filter((t) => {
      if (t.kind === "unit") return !ids.has(masterOf(t.record, units)?.id);
      return !(x.id === EVERYTHING.id && t.kind === "item");
    }).length;
  }

  function renderTree(all, fields) {
    const count = (x) => countOf(x, all, fields);
    const row = (x) => {
      const button = h(
        "button",
        {
          type: "button",
          class: `shelf-row${x.id === sourceId && !folderActive && isUserFolder(x) ? " is-open-quiet" : ""}`,
          "data-source": x.id,
          "aria-pressed": String(x.id === (sourceId ?? EVERYTHING.id) && (folderActive || !isUserFolder(x))),
          // A click chooses the shelf. The chosen one again (after working
          // in the middle) selects it again, so its keys act on it.
          onclick: () => {
            if (x.id !== (sourceId ?? EVERYTHING.id)) return selectSource(x.id === EVERYTHING.id ? null : x.id);
            if (isUserFolder(x) && !folderActive) {
              folderActive = true;
              if (itemSel.size) itemSel.only(null);
              renderLeft();
              renderRight();
            }
          },
          // Double-click: edit (rename, rules). All folders can't change.
          ondblclick: () => (isUserFolder(x) ? editFolder(x) : x.id === RECENTLY_DELETED.id ? cantDo("Recently deleted is built in, so it can’t be edited.") : cantDo("All folders is built in, so it can’t be edited. + Smart shelf makes a shelf that fills itself the way you choose.")),
        },
        h("span", { class: "folder-name" }, sourceMark(x), x.name),
        h("span", { class: "muted num" }, String(count(x))),
      );
      if (isUserFolder(x)) {
        // Drag a shelf to move it among its own kind, or onto the middle to delete it.
        button.setAttribute("draggable", "true");
        button.addEventListener("dragstart", (e) => {
          draggingFolder = x.id;
          e.dataTransfer.setData(FOLDER_TYPE, x.id);
          e.dataTransfer.effectAllowed = "move";
          showCenterDrop({ title: `Delete shelf “${x.name}”`, detail: "Its folders and classwork stay in Plans.", drop: () => dropFolderToDelete(x) });
        });
        button.addEventListener("dragend", () => {
          draggingFolder = null;
          hideCenterDrop();
        });
        dropZone(button, {
          // Folders and classwork go on hand-made shelves; a shelf moves in front of one of its own kind.
          accept: (kind) => (kind === "classwork" ? x.kind === "folder" : Boolean(draggingFolder) && draggingFolder !== x.id && folders.find((f) => f.id === draggingFolder)?.kind === x.kind),
          drop: async (kind, e) => {
            if (kind === "folder") return dropFolderOn(x);
            const ids = JSON.parse(e.dataTransfer.getData(CLASSWORK_TYPE) || "[]").filter((id) => !x.members?.includes(id));
            if (!ids.length) return announce(`Already on ${x.name}.`);
            await addToFolder(x, ids);
            announce(`Put ${ids.length === 1 ? `“${nameOf(ids[0])}”` : `${ids.length}`} on the shelf ${x.name}.`);
          },
        });
      }
      return h("li", {}, button);
    };
    // Dropping a shelf on the heading moves it to the end of its kind.
    const heading = h("h2", { class: "label" }, "Shelves");
    dropZone(heading, { accept: (kind) => kind === "folder" && Boolean(draggingFolder), drop: () => dropFolderOn(null) });

    // All folders first, then the teacher's own shelves, then smart
    // shelves, then the add buttons.
    fill(
      tree,
      heading,
      h(
        "ul",
        { class: "plain-list shelf-list" },
        LIBRARY.map((x) => row(x)),
        sortFolders(folders).map((f) => row(f)),
        h("li", { class: "shelf-add" }, h("button", { type: "button", class: "add-line", onclick: () => newFolder("folder") }, "+ New shelf"), h("button", { type: "button", class: "add-line", onclick: () => newFolder("smart") }, "+ Smart shelf")),
        // Only when there's something in it (or it's open).
        trash.length || sourceId === RECENTLY_DELETED.id ? row(RECENTLY_DELETED) : null,
      ),
      folders.length ? null : h("p", { class: "muted small plans-left-hint" }, "Drag folders onto a shelf to sort them (a folder can sit on several). A ◇ smart shelf fills itself, by grade, standard and more."),
    );
  }

  // Over the list: the chosen shelf's name, and Edit… for the teacher's own.
  function renderShelfHead() {
    const x = currentSource();
    fill(
      shelfHead,
      h("h2", { class: "label" }, h("span", { class: "visually-hidden" }, "Showing: "), x.name),
      isUserFolder(x) ? h("button", { type: "button", class: "small-button", onclick: () => editFolder(x) }, "Edit…") : null,
    );
  }

  // What the chosen shelf shows, worked out by renderLeft for the shelf
  // grid too: { units (masters, each followed by its copies), work }.
  let shelfShown = { units: [], work: [] };
  let nestedUnder = () => null; // a listed copy's master's id, if that's listed too

  // Folders and classwork in the left list, and folders on the shelf
  // grid, can be picked up: drop them on a shelf (left panel) to put them
  // on it, or classwork on a folder to copy it there. On a hand-made
  // shelf, the middle offers to take them off the shelf while dragging
  // (a strip along the bottom when the shelf grid's folders are still
  // drop targets, or when the drag started in the middle).
  function makeDraggable(el, id, { fromGrid = false } = {}) {
    el.setAttribute("draggable", "true");
    el.addEventListener("dragstart", (e) => {
      const ids = listSel.has(id) && listSel.size > 1 ? listSel.list() : [id];
      e.dataTransfer.setData(CLASSWORK_TYPE, JSON.stringify(ids));
      e.dataTransfer.effectAllowed = "copyMove";
      startDrag({ ids, from: "list" });
      const x = currentSource();
      if (x.kind !== "folder") return;
      const zone = { title: `Take off “${x.name}”`, detail: `${ids.length === 1 ? "It stays" : `All ${ids.length} stay`} in Plans.`, drop: () => dropOutOfFolder(ids) };
      // After the drag has begun: a zone appearing under the pointer at
      // dragstart can cancel the drag in Chrome.
      setTimeout(() => dragging && showCenterDrop(zone, { strip: fromGrid || classworkIds(ids).length > 0 }), 0);
    });
    el.addEventListener("dragend", () => {
      hideCenterDrop();
      endDrag();
    });
    return el;
  }

  function renderLeft() {
    const hadFocus = lists.contains(document.activeElement);
    const fields = ruleFields(ruleCtx());
    const all = things();
    renderFilters();
    renderTree(all, fields);
    renderShelfHead();

    const words = search.value.trim().toLowerCase();
    const name = (t) => (t.kind === "unit" ? unitName(t.record) : itemName(t.record));
    let shown = listed(currentSource(), all, fields, Boolean(words));
    if (filters.grade) shown = shown.filter((t) => fields.grade.test(t, filters.grade));
    if (filters.type) shown = shown.filter((t) => fields.type.test(t, filters.type));
    if (filters.classId) shown = shown.filter((t) => fields.class.test(t, filters.classId));
    if (filters.bandId) shown = fields.band ? shown.filter((t) => fields.band.test(t, filters.bandId)) : shown;
    if (filters.labelId) shown = fields.label ? shown.filter((t) => fields.label.test(t, filters.labelId)) : shown;
    if (words) shown = shown.filter((t) => name(t).toLowerCase().includes(words));

    const pressed = (id) => String(listSel.has(id));
    // A click goes in (a folder's cover, or the classwork); Shift- or
    // ⌘-click (Ctrl-click) selects several instead.
    const clickOrGo = (id, go) => (event) => {
      if (event.shiftKey || event.metaKey || event.ctrlKey) return selectOnClick(listSel, id)(event);
      listSel.only(id, { silent: true });
      cameFrom = id;
      go(id);
    };
    // A folder: its name, and how many classwork it holds. A copy for
    // another grade is listed under its master ("└ 3rd grade copy").
    const unitButton = (t) => {
      const master = masterOf(t.record, units);
      const nested = Boolean(nestedUnder(t));
      const n = (t.items ?? []).length;
      const button = makeDraggable(
        h(
          "button",
          {
            type: "button",
            class: `list-item list-row${nested ? " unit-copy" : ""}`,
            "data-id": t.record.id,
            "aria-pressed": pressed(t.record.id),
            title: `${gradeText(t.record, bands)}${master ? ` · copy of ${unitName(master)}` : ""} · ${n ? countText(t.items) : "no classwork yet"}`,
            onclick: clickOrGo(t.record.id, goCover),
          },
          nested
            ? h("span", {}, h("span", { "aria-hidden": "true" }, "└ "), h("span", { class: "visually-hidden" }, `${unitName(t.record)}: `), `${gradeText(t.record, bands)} copy`)
            : h("span", {}, unitName(t.record), master ? h("span", { class: "muted" }, ` · ${gradeText(t.record, bands)}`) : null),
          h("span", { class: "muted num", "aria-label": `${n} classwork` }, String(n)),
        ),
        t.record.id,
      );
      // Drop classwork on a folder to copy it onto that folder's timeline.
      dropZone(button, { accept: (kind) => kind === "classwork" && canDropOnUnit(t.record.id), drop: () => copyIntoUnit(t.record, dragging) });
      return h("li", {}, button);
    };
    const unitOf = (id) => units.find((u) => u.id === id);
    // Classwork: its name and type; classwork inside a folder (found by
    // searching or filtering) says which folder.
    const workButton = (t) =>
      h(
        "li",
        {},
        makeDraggable(
          h(
            "button",
            {
              type: "button",
              class: "list-item list-row",
              "data-id": t.record.id,
              "aria-pressed": pressed(t.record.id),
              onclick: clickOrGo(t.record.id, (id) => (t.kind === "item" ? openStandalone(id) : openUnitAt(t.record.unitId, id))),
            },
            h(
              "span",
              {},
              itemName(t.record),
              labelMarks(t.record, labels),
              t.kind === "item" ? null : h("span", { class: "muted small list-detail" }, `in ${unitOf(t.record.unitId) ? unitName(unitOf(t.record.unitId)) : "a folder"}`),
            ),
            h("span", { class: "muted small" }, typeLabel(t.record.type).split(" /")[0]),
          ),
          t.record.id,
        ),
      );
    // Folders: masters, each followed by its copies for other grades
    // (a copy whose master isn't listed stands on its own).
    const unitsShown = shown.filter((t) => t.kind === "unit");
    const listedIds = new Set(unitsShown.map((t) => t.record.id));
    nestedUnder = (t) => {
      const master = masterOf(t.record, units);
      return master && listedIds.has(master.id) ? master.id : null;
    };
    const shownUnits = unitsShown
      .filter((t) => !nestedUnder(t))
      .flatMap((t) => [t, ...unitsShown.filter((c) => nestedUnder(c) === t.record.id).sort((a, b) => (a.record.createdAt ?? "").localeCompare(b.record.createdAt ?? ""))]);
    // Classwork: not in a folder first (newest first), then each folder's
    // in the order of the Folders list and its timeline.
    const unitRank = new Map(units.map((u, i) => [u.id, i]));
    const shownWork = [
      ...shown.filter((t) => t.kind === "item"),
      ...shown
        .filter((t) => t.kind === "unit-item")
        .sort((a, b) => (unitRank.get(a.record.unitId) ?? 0) - (unitRank.get(b.record.unitId) ?? 0) || timelineOrder(a.record, b.record)),
    ];
    shelfShown = { units: shownUnits, work: shownWork };
    leftOrder = [...shownUnits, ...shownWork].map((t) => t.record.id);
    shownUnits.forEach((t) => kindOf.set(t.record.id, "unit"));
    shownWork.forEach((t) => kindOf.set(t.record.id, t.kind));
    listSel.prune();
    const filtered = words || Object.values(filters).some(Boolean);
    const looseOnly = currentSource().id === EVERYTHING.id && !words;
    // A list shows only when it has something; if both are empty, one
    // line says so.
    const section = (title, cls, list, button) =>
      list.length ? [title ? h("h2", { class: "label" }, title) : null, h("ul", { class: `plain-list shelf-list ${cls}` }, list.map(button))] : null;
    fill(
      lists,
      section(null, "units-list", shownUnits, unitButton),
      section(looseOnly ? "Not in a folder" : "Classwork", "classwork-list", shownWork, workButton),
      shownUnits.length || shownWork.length
        ? null
        : h("p", { class: "muted small" }, currentSource().id === RECENTLY_DELETED.id ? "Listed in the middle, to restore." : filtered ? "Nothing matches." : currentSource().kind === "folder" ? keyed("This shelf is empty. Drag folders onto it, or select them and press {key:classwork-add-to-folder}.") : "Nothing here yet."),
    );
    if (hadFocus) restoreFocus(lists, listSel);
    if (level === "shelf") renderShelf();
  }
  attachListKeys(lists, listSel, { onDelete: (ids) => removeListThings(ids) });

  // Selecting in the list (arrow keys, Shift- or ⌘-click) only highlights;
  // a plain click or Enter goes in.
  function onListSelection() {
    const ids = listSel.list();
    if (ids.length) listQuiet = false;
    if (ids.length <= 1) cameFrom = ids[0] ?? null; // cleared: nothing to come back to
    renderLeft();
    renderRight();
  }

  // ── Shelves (stored as folders) ─────────
  async function newFolder(kind) {
    if (kind === "smart") return editSmart(null);
    const selected = listSel.size > 1 ? listSel.list() : [];
    const values = await openFormDialog({
      title: "New shelf",
      intro: selected.length ? `The ${selected.length} selected will be put on it.` : "Put folders on it by dragging them onto the shelf, or with {key:classwork-add-to-folder}.",
      fields: [{ name: "name", label: "Name", required: true }],
      submitLabel: "Make shelf",
    });
    if (!values) return;
    const saved = await saveFolder({ kind, name: values.name, members: selected, createdAt: new Date().toISOString() });
    // An empty shelf isn't chosen, so the folders stay in view to drag onto it.
    if (selected.length) selectSource(saved.id);
    else announce(`Made the shelf “${saved.name}”. Drag folders onto it, or select them and press {key:classwork-add-to-folder}.`);
  }

  async function editSmart(existing) {
    const fields = ruleFields(ruleCtx());
    const all = things();
    const result = await openSmartFolderDialog({
      existing,
      fields,
      countFor: (rules) => all.filter((t) => matchesRules(t, rules, fields)).length,
    });
    if (!result) return;
    if (result.action === "delete") return removeFolder(existing, { confirmed: false });
    const saved = await saveFolder({ ...result, createdAt: existing?.createdAt ?? new Date().toISOString() });
    selectSource(saved.id);
  }

  async function editFolder(x) {
    if (x.kind === "smart") return editSmart(x);
    const values = await openFormDialog({
      title: "Edit shelf",
      fields: [{ name: "name", label: "Name", value: x.name, required: true }],
      extraButton: { id: "delete", label: "Delete shelf…" },
    });
    if (!values) return;
    if (values.action === "delete") return removeFolder(x);
    await saveFolder({ ...x, name: values.name });
  }

  async function removeFolder(x) {
    const ok = await confirmAction({
      title: `Delete the shelf ${x.name}?`,
      message: ["Only the shelf is deleted. The folders and classwork on it stay in Plans."],
      confirmLabel: "Delete shelf",
    });
    if (!ok) return;
    await deleteFolder(x);
    if (sourceId === x.id) selectSource(null);
    announce(`Deleted the shelf ${x.name}.`);
  }

  // Put the selected (or open) folders or classwork on shelves, chosen
  // from a list. F acts on what's selected: on the shelf, what's selected
  // in the list; in a folder, its selected classwork, or else the folder.
  const nameOf = (id) => {
    const u = units.find((x) => x.id === id);
    if (u) return unitName(u);
    const i = allItems.find((x) => x.id === id) ?? (item?.id === id ? item : null);
    return i ? itemName(i) : "it";
  };

  const pickedIds = () => (level === "shelf" ? listSel.list() : unit && itemSel.size ? itemSel.list() : [unit?.id ?? item?.id].filter(Boolean));

  async function addToFolderFlow(ids = pickedIds()) {
    if (!ids.length) {
      cantDo(level === "shelf" ? "Select a folder first: click its name in the list with ⌘ (Ctrl) held, or open its cover." : "Select classwork first, or go to the folder’s cover.");
      return;
    }
    const manual = folders.filter((f) => f.kind === "folder");
    if (!manual.length) {
      cantDo("Make a shelf first (+ Shelf in the left panel, on the shelf view), then put things on it.");
      return;
    }
    const picked = await openPickDialog({
      title: `Put ${ids.length === 1 ? `“${nameOf(ids[0])}”` : `these ${ids.length}`} on shelves`,
      intro: "Tick each shelf to put it on. Shelves only gather things for finding later: nothing moves, and taking it off a shelf never deletes it.",
      items: manual.map((f) => ({ id: f.id, label: f.name })),
      selected: manual.filter((f) => ids.every((id) => f.members?.includes(id))).map((f) => f.id),
    });
    if (!picked) return;
    for (const f of manual) {
      if (picked.includes(f.id)) await addToFolder(f, ids);
    }
    announce(`On ${picked.length} ${picked.length === 1 ? "shelf" : "shelves"}.`);
  }

  async function removeListThings(ids) {
    // On a hand-made shelf, Delete takes things off the shelf (like a
    // Lightroom collection); they stay in Plans.
    const source = currentSource();
    if (source.kind === "folder") {
      const ok = await confirmAction({
        title: `Take ${ids.length === 1 ? "it" : ids.length} off ${source.name}?`,
        message: ["They stay in Plans; only this shelf changes."],
        confirmLabel: "Take off the shelf",
      });
      if (!ok) return;
      await removeFromFolder(source, ids);
      listSel.only(null, { silent: true });
      announce(`Taken off ${source.name}.`);
      return;
    }
    const unitIds = ids.filter((id) => kindOf.get(id) === "unit");
    const itemIds = ids.filter((id) => kindOf.get(id) === "item");
    const parts = [];
    if (unitIds.length) parts.push(`${unitIds.length} ${unitIds.length === 1 ? "folder" : "folders"}`);
    if (itemIds.length) parts.push(`${itemIds.length} classwork`);
    const ok = await confirmAction({
      title: `Delete ${parts.join(" and ")}?`,
      message: [unitIds.length ? `A folder’s classwork is deleted with it. ${words().Many} stay in your library.` : null, KEPT].filter(Boolean),
      confirmLabel: "Delete",
    });
    if (!ok) return;
    const openGone = (unit && unitIds.includes(unit.id)) || (!unit && item && itemIds.includes(item.id));
    if (openGone) {
      unit = null;
      item = null;
      unitSave = null;
      itemSave = null;
    }
    if (unitIds.length) await deleteUnits(unitIds);
    if (itemIds.length) await deleteItems(itemIds);
    listSel.only(null, { silent: true });
    if (openGone) await setSetting(SELECTION, null);
    announce(`Deleted ${parts.join(" and ")}.`);
  }

  // ── Right panel ────────────────────────
  // ── Scheduling ─────────────────────────
  const classOf = (id) => classes.find((c) => c.id === id);
  const classText = (id) => (classOf(id) ? classLabel(classOf(id)) : "A deleted class");
  // The folder's classwork as it is on screen, unsaved typing included (on
  // every day of the open page).
  const itemsNow = () => {
    const mates = matesOf(item);
    return unitItems.map((i) => (i.id === item?.id ? item : mates.has(i.id) ? withContent(i, item) : i));
  };

  // ── Repeats: identical days are one page (data/repeats.js) ──
  // The other days of the page being edited, by its record. Set when the
  // page or a field is entered, not while typing: a half-typed title that
  // happens to match other classwork mustn't join it.
  const pageMates = new WeakMap();
  const NONE = new Set();
  const matesOf = (record) => (record && pageMates.get(record)) || NONE;
  // (The days being edited stay together while their title is empty.)
  const viewRepeatKey = (i) => repeatKey(item && matesOf(item).has(i.id) ? item : i);
  const pageKey = (i) => samePage(item && matesOf(item).has(i.id) ? item : i);
  function findMates() {
    if (!item?.unitId) return;
    const key = samePage(item);
    pageMates.set(item, new Set(itemsNow().filter((i) => i.id !== item.id && samePage(i) === key).map((i) => i.id)));
  }
  // Every day of the page this classwork is on, in timeline order.
  function pageOf(id) {
    const all = itemsNow();
    const one = all.find((i) => i.id === id);
    if (!one) return [];
    const key = pageKey(one);
    return all.filter((i) => pageKey(i) === key).sort(timelineOrder);
  }
  // Chosen by its sheet (every day of it), not by one day on the timeline.
  let wholePages = new Set();
  const isWhole = (id) => wholePages.has(id);
  const allDays = (ids) => [...new Set(ids.flatMap((id) => pageOf(id).map((i) => i.id)))];
  const selectedDays = () => [...new Set(itemSel.list().flatMap((id) => (isWhole(id) ? allDays([id]) : [id])))];
  let groupSel = null; // repeatKey of the unfolding sheet last clicked
  const groupDays = () => itemsNow().filter((i) => viewRepeatKey(i) === groupSel);
  const unitPlacements = () => placements.filter((p) => p.kind === "unit" && p.unitId === unit?.id);
  const itemPlacements = (id) => placements.filter((p) => p.kind === "item" && p.itemId === id);
  const days = (n) => `${n} class ${n === 1 ? "day" : "days"}`;

  // "Nov 30 – Dec 9 · 8 class days", for a class starting on a date.
  function previewUnit(classId, date) {
    const d = unitDates({ classId, startDate: date, shifts: {} }, itemsNow(), schedule);
    const base = d.start ? `${formatRange(d.start, d.end)} · ${days(d.days.length)}` : "No meeting days found";
    const note = d.warnings.find((w) => w.startsWith("Runs past"));
    return note ? `${base} · ${note.split(";")[0]}` : base;
  }

  // " Note: …" when a chosen class's grade is outside the work's grades
  // (it's still scheduled; teachers sometimes reuse work across grades).
  function gradeNote(record, entries) {
    if (!record.grade || record.grade === "other") return "";
    const outside = [...new Set(entries.map((e) => e.classId))]
      .map((id) => classes.find((c) => c.id === id))
      .filter((c) => c?.grade && c.grade !== "other" && !coversGrade(record, c.grade));
    if (!outside.length) return "";
    return ` Note: ${outside.map((c) => classText(c.id)).join(", ")} ${outside.length === 1 ? "isn’t" : "aren’t"} in ${gradeRangeLabel(record)}.`;
  }

  async function scheduleUnitFlow() {
    if (!unit) return;
    await unitSave?.flush();
    if (!classes.length) {
      cantDo("Add a class first (Students tab).");
      return;
    }
    const entries = await openScheduleDialog({
      title: `Schedule ${unitName(unit)}`,
      intro: "Click classes to choose them (Shift-click for a range). Day 1 is each class’s first meeting on or after its start date.",
      classes,
      already: new Set(unitPlacements().map((p) => p.classId)),
      defaultDate: (classId) => defaultStart(classId, schedule),
      preview: previewUnit,
      span: (classId, date) => unitDates({ classId, startDate: date, shifts: {} }, itemsNow(), schedule).days,
      exclude: { unitId: unit.id },
    });
    if (!entries) return;
    await scheduleUnit(unit.id, entries);
    announce(`Scheduled ${unitName(unit)} for ${entries.length} ${entries.length === 1 ? "class" : "classes"}.${gradeNote(unit, entries)}`);
  }

  async function scheduleStandaloneFlow() {
    if (unit || !item) return;
    await itemSave?.flush();
    if (!classes.length) return cantDo("Add a class first (Students tab).");
    const entries = await openScheduleDialog({
      title: `Schedule ${itemName(item)}`,
      intro: "Click classes to choose them (Shift-click for a range), then check each date.",
      classes,
      already: new Set(itemPlacements(item.id).map((p) => p.classId)),
      defaultDate: (classId) => defaultStart(classId, schedule),
      exclude: { itemId: item.id },
      dateLabel: "Date",
    });
    if (!entries) return;
    await scheduleItem(item.id, entries);
    announce(`Scheduled for ${entries.length} ${entries.length === 1 ? "class" : "classes"}.${gradeNote(item, entries)}`);
  }

  async function changeDate(p, label) {
    const values = await openFormDialog({
      title: `Change ${label.toLowerCase()} for ${classText(p.classId)}`,
      fields: [{ name: "date", label, type: "date", value: p.startDate ?? p.date, required: true }],
    });
    if (!values) return;
    await savePlacement(p.kind === "unit" ? { ...p, startDate: values.date } : { ...p, date: values.date });
  }

  async function unschedule(p, what) {
    const ok = await confirmAction({
      title: `Unschedule for ${classText(p.classId)}?`,
      message: [`${what} comes off ${classText(p.classId)}’s calendar. The plan itself stays.`],
      confirmLabel: "Remove from calendar",
    });
    if (ok) await removePlacement(p.id);
  }

  // The "Scheduled for" list in a unit's summary.
  function unitScheduleSection() {
    const rows = unitPlacements()
      .map((p) => ({ p, d: unitDates(p, itemsNow(), schedule) }))
      .sort((a, b) => (a.d.start ?? "").localeCompare(b.d.start ?? ""));
    return h(
      "div",
      { class: "scheduled-list" },
      h("h4", { class: "label" }, "Scheduled for"),
      rows.length
        ? h(
            "ul",
            { class: "plain-list" },
            rows.map(({ p, d }) =>
              h(
                "li",
                { class: "scheduled-row" },
                h("p", {}, h("strong", {}, classText(p.classId))),
                h("p", { class: "small num" }, d.start ? `${formatRange(d.start, d.end)} · ${days(d.days.length)}` : "No meeting days found"),
                d.warnings.map((w) => h("p", { class: "small warning" }, "● ", w)),
                h(
                  "div",
                  { class: "button-row" },
                  h("button", { type: "button", class: "small-button", onclick: () => changeDate(p, "Start date") }, "Change start…"),
                  h("button", { type: "button", class: "small-button", onclick: () => unschedule(p, unitName(unit)) }, "Unschedule…"),
                ),
              ),
            ),
          )
        : h("p", { class: "muted small" }, "Not scheduled for any class yet."),
      h("button", { type: "button", onclick: scheduleUnitFlow }, "Schedule for classes… ", keyCaps(keyFor("classwork-schedule"))),
    );
  }

  // Shown when several are selected.
  function groupPanel(title, buttons) {
    return h(
      "div",
      {},
      h("h3", { class: "summary-title" }, title),
      h("p", { class: "muted small" }, "Shift-click selects a range; ⌘-click (Ctrl-click) adds or removes one."),
      h("div", { class: "button-row group-actions" }, buttons),
    );
  }

  // Toolbar buttons that only make sense for some selections:
  // Print slips (do-nows, exit tickets, Feedback) and Edit rubric (classwork that
  // has a rubric; never a unit). Their shortcuts still say why they can't act.
  // New classwork still being set up, in the right panel of its folder
  // (its full page shows every field anyway).
  const inSetup = (i) => Boolean(i?.setupStep) && level === "open" && Boolean(unit);

  function syncToolbar() {
    const latest = (id) => (item?.id === id ? item : unitItems.find((i) => i.id === id));
    const picked = unit && itemSel.size ? itemSel.list().map(latest).filter(Boolean) : item ? [item] : [];
    const show = (id, on) => document.querySelector(`.toolbar [data-action="${id}"]`)?.toggleAttribute("hidden", !on);
    // Each level shows its own buttons (their keys work everywhere and say
    // what to do when they can't act).
    const open = Boolean(unit) && level === "open";
    show("classwork-new-unit", level === "shelf");
    show("classwork-new-standalone", level === "shelf");
    show("classwork-add-item", open);
    show("classwork-add-existing", open);
    show("classwork-add-to-folder", level === "shelf" || level === "cover" || (!unit && Boolean(item)));
    show("classwork-schedule", level === "cover" || (!unit && Boolean(item)));
    show("classwork-zoom-out", level !== "shelf");
    // On a folder's cover the same key prints its learning goals instead.
    const onCover = Boolean(unit) && level === "cover";
    const slipsPicked = picked.some((i) => SLIP_TYPES.includes(i.type));
    show("classwork-print-slips", onCover || (level !== "shelf" && (slipsPicked || picked.some(hasBlueprint))));
    const printButton = document.querySelector('.toolbar [data-action="classwork-print-slips"]');
    if (printButton?.firstChild?.nodeType === Node.TEXT_NODE) printButton.firstChild.textContent = onCover ? "Print learning goals…" : slipsPicked ? "Print slips…" : "Print assessment…";
    show("classwork-edit-scoring", Boolean(item) && level !== "cover" && !inSetup(item) && scoringFor(item).kind === "rubric");
  }

  function renderRight() {
    syncToolbar();
    applyPanels();
    renderPath();
    if (listSel.size > 1) {
      showDetail(
        groupPanel(`${listSel.size} selected`, [
          h("button", { type: "button", onclick: () => addToFolderFlow(listSel.list()) }, "Shelves… ", keyCaps(keyFor("classwork-add-to-folder"))),
          currentSource().kind === "folder"
            ? h("button", { type: "button", onclick: () => removeListThings(listSel.list()) }, `Take off ${currentSource().name}… `, keyCaps("Backspace"))
            : h("button", { type: "button", onclick: () => removeListThings(listSel.list()) }, `Delete ${listSel.size}… `, keyCaps("Backspace")),
          h("button", { type: "button", onclick: () => listSel.clear() }, "Clear selection ", keyCaps("Escape")),
        ]),
      );
      return;
    }
    if (unit && itemSel.size > 1) {
      const n = itemSel.size;
      showDetail(
        groupPanel(`${n} items selected`, [
          h("button", { type: "button", onclick: () => nudge({ start: -1 }) }, "Earlier ", keyCaps(keyFor("classwork-earlier"))),
          h("button", { type: "button", onclick: () => nudge({ start: 1 }) }, "Later ", keyCaps(keyFor("classwork-later"))),
          h("button", { type: "button", onclick: () => nudge({ length: -1 }) }, "Shorter ", keyCaps(keyFor("classwork-shorter"))),
          h("button", { type: "button", onclick: () => nudge({ length: 1 }) }, "Longer ", keyCaps(keyFor("classwork-longer"))),
          labels.length ? h("button", { type: "button", onclick: () => armLabel() }, "Color label… ", keyCaps(keyFor("classwork-label"))) : null,
          h("button", { type: "button", onclick: () => takeOff(selectedDays()) }, "Off the timeline ", keyCaps(keyFor("classwork-delete-item"))),
          h("button", { type: "button", onclick: () => removeItems(selectedDays()) }, `Delete ${n}…`),
          h("button", { type: "button", onclick: () => itemSel.clear() }, "Clear selection ", keyCaps("Escape")),
        ]),
      );
      return;
    }
    // An unfolding sheet: classwork with one title in several versions.
    if (unit && level === "open" && groupSel) {
      const group = groupDays();
      if (group.length) {
        showDetail(
          h(
            "div",
            {},
            h("p", { class: "label" }, "Same title, not identical"),
            h("h3", { class: "summary-title" }, itemName(group[0])),
            h("p", { class: "small num" }, `${group.length} times, ${groupRepeats(group, pageKey).length} versions`),
            h("p", { class: "muted small" }, "Click a version to see it. Versions with the same notes, scoring and everything else become one page."),
            h("div", { class: "button-row group-actions" }, h("button", { type: "button", onclick: () => removeItems(group.map((i) => i.id)) }, `Delete all ${group.length}… `, keyCaps(keyFor("classwork-delete-item")))),
          ),
        );
        return;
      }
    }
    if (unit && level === "open" && checkSel) {
      const mark = checkOn(checkSel);
      const teachLink = () => h("a", { class: "page-link", href: "#/teach" }, "Teach");
      const list = (label, ids) => (ids.length ? [h("dt", {}, label), h("dd", {}, classNames(ids))] : null);
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, `Class check · day ${checkSel}`),
          h("dl", { class: "summary" }, list("Taken in", mark.taken), mark.planned ? list("Not yet in", mark.waiting) : null),
          h("p", { class: "muted small" }, mark.planned ? [teachLink(), " shows it that day, with its button."] : ["Not planned; taken in ", teachLink(), "."]),
          mark.planned
            ? h(
                "div",
                { class: "button-row group-actions" },
                mark.taken.length
                  ? null
                  : [
                      h("button", { type: "button", onclick: () => nudge({ start: -1 }) }, "Earlier ", keyCaps(keyFor("classwork-earlier"))),
                      h("button", { type: "button", onclick: () => nudge({ start: 1 }) }, "Later ", keyCaps(keyFor("classwork-later"))),
                    ],
                h("button", { type: "button", onclick: () => removeCheck(checkSel) }, "Take off ", keyCaps(keyFor("classwork-delete-item"))),
              )
            : null,
        ),
      );
      return;
    }
    const part = unit && level === "open" ? selectedPart() : null;
    if (part) {
      // Already showing it: left alone, so saving doesn't interrupt typing.
      // (Any other change to a part makes a new object.)
      if (partPanel?.part === part && partPanel.element.isConnected) return;
      const act = (text, key, run) => h("button", { type: "button", onclick: run }, text, " ", keyCaps(key));
      const description = bindText(autoGrow(h("textarea", { id: "outline-description", rows: 3 })), part, "description", { autosave: unitSave });
      const title = bindText(nameBox({ id: "outline-title", class: "plans-panel-title", "aria-label": "Title", placeholder: "Untitled" }), part, "name", { onEdit: drawTimeline, autosave: unitSave });
      title.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        unitSave.flush();
        focusPart();
      });
      partPanel = {
        part,
        element: h(
          "div",
          {},
          h("p", { class: "label" }, "Outline"),
          title,
          h("p", { class: "small num" }, part.days > 1 ? `Days ${part.start}–${partEnd(part)} · ${part.days} days` : `Day ${part.start} · 1 day`),
          h("p", { class: "muted small" }, "A rough draft of the days. Classwork and the schedule don’t follow it."),
          field("outline-description", "Description", description),
          h(
            "div",
            { class: "button-row group-actions" },
            act("+ Make classwork", keyFor("classwork-add-item"), () => classworkFromPart()),
            act("Earlier", keyFor("classwork-earlier"), () => nudge({ start: -1 })),
            act("Later", keyFor("classwork-later"), () => nudge({ start: 1 })),
            act("Shorter", keyFor("classwork-shorter"), () => nudge({ length: -1 })),
            act("Longer", keyFor("classwork-longer"), () => nudge({ length: 1 })),
            act("Rename", "Enter", () => namePart(part)),
            act("Delete", keyFor("classwork-delete-item"), () => removePart()),
          ),
        ),
      };
      showDetail(partPanel.element);
      return;
    }
    // The full page has the classwork itself (the right panel is off).
    if (unit && level === "page") {
      showDetail(h("p", { class: "muted" }, "The classwork is open full page."));
      return;
    }
    if (unit && item && itemEditor) {
      showDetail(itemEditor.element);
      return;
    }
    if (unit) {
      const items = itemsNow();
      const chosen = standards.filter((x) => unit.standardIds.includes(x.id));
      const uncovered = chosen.filter((x) => !items.some((i) => i.standardIds?.includes(x.id)));
      showDetail(
        h(
          "div",
          {},
          h("p", { class: "label" }, "This folder"),
          h("h3", { class: "summary-title" }, unitName(unit)),
          h("p", { class: "small num" }, `${days(unitLength(items))} · ${items.length ? countText(items) : "no classwork yet"}`),
          h(
            "div",
            { class: "scheduled-list" },
            h("h4", { class: "label" }, "Standards"),
            h(
              "p",
              { class: "small" },
              !chosen.length
                ? h("span", { class: "muted" }, "None on the cover yet.")
                : uncovered.length
                ? `Not covered by any classwork yet: ${uncovered.map((x) => x.code).join(", ")}.`
                : "Every standard is covered.",
            ),
          ),
          unitScheduleSection(),
          h("p", { class: "muted small" }, "Click a classwork sheet or a timeline bar to see its details here."),
        ),
      );
      return;
    }
    if (item) {
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, itemName(item)),
          h("dl", { class: "summary" }, h("dt", {}, "Type"), h("dd", {}, typeLabel(item.type)), h("dt", {}, "Grade"), h("dd", {}, item.grade ? gradeText(item, bands) : "—")),
        ),
      );
      return;
    }
    showDetail(h("p", { class: "muted" }, "Select a folder or classwork."));
  }

  // ── Classwork editor ───────────────────
  // Three forms of the same fields (2026-12-08):
  //   "panel"       the right panel of an open folder: the everyday fields
  //   "page"        the classwork full page in its folder: every field
  //   "standalone"  classwork not in a folder (its own grade, standards
  //                 and targets, and its own schedule)
  function buildItemEditor(mode) {
    const inFolder = mode !== "standalone";
    const full = mode !== "panel";
    // Save this item specifically, even if another is selected by then.
    const record = item;
    if (inFolder && !pageMates.has(record)) findMates();
    const saveRecord = (label) => saveItem({ ...record }, { label, ...(inFolder ? { repeats: [...matesOf(record)] } : {}) });
    itemSave = createAutosave(() => saveRecord());
    const autosave = itemSave;
    const onEdit = (prop) => {
      if (prop === "title") {
        renderLeft();
        renderPath();
        if (unit) refreshTimeline();
      }
    };

    // ── Top: where it is, the title, then its type ──
    const back = () => (inFolder ? goTo({ unitId: unit.id, itemId: item.id, level: "open" }) : goShelf());
    const head =
      mode === "panel"
        ? h(
            "div",
            { class: "rp-head" },
            h("p", { class: "label" }, "Selected classwork"),
            h("button", { type: "button", class: "icon-button", title: "Open full page", "aria-label": "Open full page", onclick: () => openPage(item.id) }, h("span", { "aria-hidden": "true" }, "⤢")),
          )
        : h(
            "div",
            { class: "full-head" },
            h("span", { class: "muted small" }, inFolder ? `in ${unitName(unit)}` : "Not in a folder"),
            autosave.status,
            h("span", { class: "spacer" }),
            h(
              "button",
              { type: "button", class: "icon-button", title: inFolder ? "Back to the folder" : "Back to the shelf", "aria-label": inFolder ? "Back to the folder" : "Back to the shelf", onclick: back },
              h("span", { "aria-hidden": "true" }, "✕"),
            ),
          );
    const title = bindText(
      h("input", { type: "text", id: "i-title", class: full ? "plans-page-title-input" : "plans-panel-title", autocomplete: "off", "aria-label": "Title", placeholder: `Untitled ${typeLabel(item.type).split(" /")[0].toLowerCase()}` }),
      item,
      "title",
      { onEdit, autosave },
    );

    const typeSel = h("select", { id: "i-type", "aria-label": "Type" }, ITEM_TYPES.map((t) => h("option", { value: t.id, selected: t.id === item.type }, t.label)));
    const prompt = field("i-prompt", "Question", bindText(h("textarea", { id: "i-prompt", rows: 2 }), item, "prompt", { onEdit, autosave }), "what students answer");
    // Room to answer on the printed slip (views/parts/slips.js). Vocabulary
    // is for classwork in a folder: the words are its folder's.
    const space = h(
      "select",
      { id: "i-space" },
      [["lines", "Writing lines"], ["blank", "Blank space"], ...(inFolder ? [["vocabulary", "Vocabulary"]] : [])].map(([value, label]) => h("option", { value, selected: value === (item.space ?? "lines") }, label)),
    );
    const wordsRow = h("span", { class: "answer-words" });
    function renderSlipWords() {
      wordsRow.hidden = record.space !== "vocabulary" || !inFolder;
      if (wordsRow.hidden) return;
      const picked = slipWords(record, unit);
      fill(
        wordsRow,
        picked.length ? picked.map((w) => w.word.trim()).join(" · ") : h("span", { class: "muted" }, "No words chosen yet: prints writing lines."),
        " ",
        h("button", { type: "button", id: "i-words", class: "small-button", onclick: async () => (await chooseSlipWords()) && document.getElementById("i-words")?.focus() }, "Choose words…"),
      );
    }
    // Answers true once words are chosen; false when cancelled.
    async function chooseSlipWords() {
      const list = writtenWords(unit);
      if (!list.length) return cantDo("This folder has no vocabulary yet. Press {key:classwork-vocabulary} to add words, then choose them here.");
      const had = slipWords(record, unit).map((w) => w.id);
      const picked = await openPickDialog({
        title: "Words on the slip",
        intro: `Pick 3 to ${MAX_SLIP_WORDS}. Each prints with room to write beside it.`,
        items: list.map((w) => ({ id: w.id, label: w.word.trim(), detail: w.meaning.trim() })),
        selected: had.length ? had : list.length <= MAX_SLIP_WORDS ? list.map((w) => w.id) : [],
        check: (ids) => (!ids.length ? "Tick at least one word." : ids.length > MAX_SLIP_WORDS ? `Pick ${MAX_SLIP_WORDS} at most, so each has room to write.` : ""),
      });
      if (!picked) return false;
      record.space = "vocabulary";
      record.wordIds = picked;
      renderSlipWords();
      autosave.save();
      return true;
    }
    space.addEventListener("change", async () => {
      if (space.value === "vocabulary") {
        // Chosen once there are words; cancelling goes back to what it was.
        if (!(await chooseSlipWords())) space.value = record.space ?? "lines";
        return space.focus();
      }
      record.space = space.value;
      renderSlipWords();
      autosave.save();
    });
    renderSlipWords();
    const spaceRow = h("div", { class: "small answer-room" }, h("label", { class: "muted", for: "i-space" }, "Room to answer "), space, wordsRow);
    const showQuickFields = () => {
      prompt.hidden = !asksQuestion(item.type);
      spaceRow.hidden = !asksQuestion(item.type);
    };
    showQuickFields();
    const translateRow = languages.length ? h("div", { class: "translate-row" }, translateButton("i-translate")) : null;
    typeSel.addEventListener("change", () => {
      item.type = typeSel.value;
      delete item.setupStep; // set up by hand (on the full page)
      showQuickFields();
      if (isQuick(item.type)) item.days = 1; // quick classwork is always one day
      if (daysLine) daysLine.textContent = whenText();
      title.placeholder = `Untitled ${typeLabel(item.type).split(" /")[0].toLowerCase()}`;
      renderScoring(); // a type's default scoring may differ
      renderBlueprint();
      renderQuestions();
      renderFoot();
      if (unit) refreshTimeline();
      renderLeft();
      renderPath();
      autosave.save();
    });

    // In a folder: which class days it's on, shown but not typed here
    // (2026-12-11). It changes on the timeline (drag, or drag the right
    // edge) or with the keys there, and this line follows.
    const whenText = () => {
      if (item.startDay == null) return "No day yet";
      const n = isQuick(item.type) ? 1 : item.days ?? 1;
      if (isQuick(item.type)) return `Day ${item.startDay}`;
      return n > 1 ? `Days ${item.startDay}–${item.startDay + n - 1} · ${n} class days` : `Day ${item.startDay} · 1 class day`;
    };
    const daysLine = inFolder ? h("span", { class: "small days-fields num" }, whenText()) : null;
    const typeRow = h("div", { class: "type-row" }, typeSel, daysLine);

    // Done on several days: which ones, each with a × to remove just it.
    const repeatBox = h("div", { class: "repeat-box", hidden: true });
    let repeatsShown = "";
    function renderRepeats() {
      if (!inFolder) return;
      const pageDays = pageOf(record.id);
      const whole = isWhole(record.id);
      const many = pageDays.length > 1;
      daysLine.hidden = many && whole;
      const now = JSON.stringify([whole, many, record.separate ?? null, pageDays.map((i) => [i.id, i.startDay, i.days])]);
      if (now === repeatsShown) return;
      repeatsShown = now;
      repeatBox.hidden = !many && !record.separate;
      const button = (label, onclick, key) => h("button", { type: "button", class: "small-button", onclick }, label, key ? [" ", keyCaps(keyFor(key))] : null);
      fill(
        repeatBox,
        many
          ? [
              h("h4", { class: "label" }, `Repeats ${pageDays.length} times`),
              h(
                "ul",
                { class: "repeat-days", "aria-label": "Days" },
                pageDays.map((i) =>
                  h(
                    "li",
                    {},
                    h("button", { type: "button", class: "repeat-day num", "aria-pressed": String(!whole && i.id === record.id), title: "Show just this day", onclick: () => showDay(i.id) }, dayText(i)),
                    h("button", { type: "button", class: "note-delete", "aria-label": `Remove ${dayText(i)}`, title: "Remove this day", onclick: () => removeDays([i.id]) }, h("span", { "aria-hidden": "true" }, "×")),
                  ),
                ),
              ),
            ]
          : null,
        h(
          "div",
          { class: "button-row" },
          many ? button("+ Add a day", () => addDay(), "classwork-repeat") : null,
          many && !whole ? button(`Make ${onTimeline(record) ? dayText(record).toLowerCase() : "this one"} separate`, () => makeSeparate()) : null,
          many ? button(`Delete all ${pageDays.length}…`, () => removeItems(allDays([record.id]))) : null,
          !many && record.separate ? button("Join the other days again", () => joinAgain()) : null,
        ),
      );
      refreshDates();
    }

    // Color labels: one toggle button per label (L, then its number).
    const labelsBox = h("div", { class: "item-labels" });
    const renderLabels = () =>
      fill(
        labelsBox,
        labels.length
          ? [
              h("h4", { class: "label", id: "i-labels-heading" }, "Color labels"),
              h(
                "div",
                { class: "flag-buttons", role: "group", "aria-labelledby": "i-labels-heading" },
                labels.map((l, i) =>
                  h(
                    "button",
                    { type: "button", class: "small-button flag-button", "aria-pressed": String(Boolean(item.labels?.includes(l.id))), onclick: () => applyLabel(l, inFolder ? allDays([item.id]) : [item.id]) },
                    labelMark(l),
                    h("span", { class: "flag-name" }, ` ${l.name} `),
                    labelKeys(i),
                  ),
                ),
              ),
            ]
          : null,
      );
    renderLabels();

    const notes = field("i-notes", "Lesson notes", bindText(h("textarea", { id: "i-notes", rows: full ? 8 : 3 }), item, "notes", { onEdit, autosave }), full ? "what happens, for every class" : null);

    // Materials: classwork in a folder uses the folder's Main materials
    // (beside the sheets), the one list; classwork not in a folder has its own.
    const materialsBox = h("div", {});
    if (full && !inFolder) {
      renderChecklist(materialsBox, { id: "i-mat", record: item, prop: "materials", doneProp: "materialsDone", addLabel: "Add material", sets: true, onChange: () => autosave.save() });
    }

    // ── Scoring: not graded, a quick scale, or a rubric ──
    const scoringBox = h("div", { class: "scoring-box" });
    // Targets this work covers (for new rubric criteria) and that criteria can link to.
    const coveredTargets = () => item.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
    const linkableTargets = () => (unit ? unit.targetIds : item.targetIds).map((id) => targets.find((t) => t.id === id)).filter(Boolean);
    const modeOf = scoringMode;
    const editScoring = async () => {
      if (inSetup(item)) return cantDo("Finish setting up this classwork first: answer the questions in the right panel.");
      const sc = scoringFor(item, coveredTargets());
      if (sc.kind === "none") return cantDo("This classwork isn’t graded. Choose a rubric or quick scale under Scoring first.");
      if (sc.kind === "questions") return cantDo("This assessment is scored by question: each question’s points are set in its Questions window ({key:classwork-questions}).");
      // A simple range is edited right on the page: go to its first box.
      if (sc.preset === "range") return scoringBox.querySelector("#i-range-min")?.focus();
      const result = await openRubricEditor({
        title: `${sc.kind === "rubric" ? "Rubric" : "Scale"}: ${itemName(item)}`,
        scoring: sc,
        targetOptions: linkableTargets(),
        folder: { unit, standards, targets },
      });
      if (!result) return;
      item.scoring = result;
      delete item.setupStep;
      autosave.save();
      renderScoring();
      if (unit) refreshTimeline(); // a sheet shows "Rubric ✓"
    };
    function renderScoring() {
      const sc = scoringFor(item, coveredTargets());
      syncToolbar(); // the type or scoring may have just changed
      const select = h(
        "select",
        { id: "i-scoring" },
        [
          ["none", "Not graded"],
          ...QUICK_PRESETS.map((p) => [`quick:${p.id}`, p.label]),
          // An older scale shows only on classwork that still uses it.
          ...OLD_QUICK_PRESETS.filter((p) => modeOf(sc) === `quick:${p.id}`).map((p) => [`quick:${p.id}`, p.label]),
          ["rubric", "Rubric"],
          // An assessment can be scored by its questions' points.
          ...(hasBlueprint(item) || sc.kind === "questions" ? [["questions", "By question"]] : []),
        ].map(([value, label]) => h("option", { value, selected: value === modeOf(sc) }, label)),
      );
      // Simple range: "From [0] to [10]", whole numbers in between.
      const rangeBox = (key, label) => {
        const box = h("input", { type: "number", id: `i-range-${key}`, class: "range-input num", min: "0", max: String(RANGE_LIMIT), step: "1", value: String(sc[key] ?? (key === "min" ? 0 : 4)), "aria-label": label });
        box.addEventListener("change", () => {
          const min = key === "min" ? box.value : sc.min;
          const max = key === "max" ? box.value : sc.max;
          item.scoring = rangeScoring(min, max);
          delete item.setupStep;
          autosave.save();
          renderScoring();
          scoringBox.querySelector(`#i-range-${key}`)?.focus();
        });
        return box;
      };
      select.addEventListener("change", () => {
        const v = select.value;
        item.scoring = chooseScoring(item, v, coveredTargets());
        delete item.setupStep;
        autosave.save();
        renderScoring();
        if (unit) refreshTimeline();
      });
      fill(
        scoringBox,
        h("label", { for: "i-scoring", class: "label" }, "Scoring"),
        select,
        h("p", { class: "muted small scoring-summary" }, describeScoring(sc)),
        sc.preset === "range"
          ? h("p", { class: "range-row" }, "From ", rangeBox("min", "Lowest score"), " to ", rangeBox("max", "Highest score"))
          : sc.kind === "quick"
          ? h("p", { class: "small level-line num" }, sortLevels(sc.levels).map((l) => `${l.value} ${l.label}`).join(" · "))
          : null,
        sc.kind === "rubric" && full
          ? h("ul", { class: "small criteria-line" }, sc.criteria.map((c) => h("li", {}, c.name, Number(c.weight) !== 1 ? h("span", { class: "muted" }, ` ×${c.weight}`) : null)))
          : null,
        sc.kind !== "none" && sc.kind !== "questions" && sc.preset !== "range"
          ? h("button", { type: "button", class: "small-button", onclick: editScoring }, sc.kind === "rubric" ? "Edit rubric… " : "Edit scale… ", keyCaps(keyFor("classwork-edit-scoring")))
          : null,
        sc.kind !== "none" ? categoryField() : null,
      );
    }
    // Gradebook category (only once Setup has some): its type's, unless
    // this classwork picks another (item.category).
    function categoryField() {
      if (!categories.list.length) return null;
      const typeId = categories.byType[item.type];
      const fromType = `From type: ${typeId && categories.list.some((c) => c.id === typeId) ? categoryName(typeId, categories) : "no category"}`;
      const picked = item.category === "none" || categories.list.some((c) => c.id === item.category) ? item.category : "";
      const select = h(
        "select",
        { id: "i-category" },
        h("option", { value: "", selected: !picked }, fromType),
        categories.list.map((c) => h("option", { value: c.id, selected: picked === c.id }, c.name)),
        h("option", { value: "none", selected: picked === "none" }, "No category"),
      );
      select.addEventListener("change", () => {
        if (select.value) item.category = select.value;
        else delete item.category;
        autosave.save();
      });
      return h("p", { class: "category-field" }, h("label", { for: "i-category", class: "label" }, "Gradebook category"), select);
    }
    renderScoring();

    // ── Blueprint: quizzes and tests only, in its own window ──
    const blueprintBox = h("div", { class: "blueprint-box" });
    function renderBlueprint() {
      blueprintBox.hidden = !hasBlueprint(item);
      fill(
        blueprintBox,
        h("h4", { class: "label" }, "Blueprint"),
        h("p", { class: "muted small" }, describeBlueprint(item)),
        h("button", { type: "button", class: "small-button", onclick: () => view.blueprint() }, "Blueprint… ", keyCaps(keyFor("classwork-blueprint"))),
      );
    }
    async function editBlueprint() {
      await openBlueprint({ item: record, name: itemName(record), autosave, saveStep: saveRecord, linkable: linkableTargets(), covered: coveredTargets() });
      if (item === record) renderBlueprint();
    }
    renderBlueprint();

    // ── Questions: quizzes and tests only, in their own window ──
    const questionsBox = h("div", { class: "questions-box" });
    function renderQuestions() {
      questionsBox.hidden = !hasBlueprint(item);
      fill(
        questionsBox,
        h("h4", { class: "label" }, "Questions"),
        h("p", { class: "muted small" }, describeQuestions(item)),
        h("button", { type: "button", class: "small-button", onclick: () => view.questions() }, "Questions… ", keyCaps(keyFor("classwork-questions"))),
      );
    }
    async function editQuestions() {
      await openQuestions({ item: record, name: itemName(record), autosave, saveStep: saveRecord, print: () => openQuizPrint(record), vocabulary: inFolder ? () => writtenWords(unit) : null });
      if (item === record) {
        renderQuestions();
        renderScoring(); // By question: the points may have changed
      }
    }
    renderQuestions();

    // ── When: this classwork's dates for each class ──
    const datesBox = h("div", { class: "scheduled-list" });
    function refreshDates() {
      if (!schedule || !item) return;
      if (!inFolder) {
        const ps = itemPlacements(item.id).sort((a, b) => a.date.localeCompare(b.date));
        fill(
          datesBox,
          h("h4", { class: "label" }, "Scheduled"),
          ps.length
            ? h(
                "ul",
                { class: "plain-list" },
                ps.map((p) => {
                  // A sub day can push it to the class's next meeting.
                  const eff = effectiveDate(p, schedule);
                  return h(
                    "li",
                    { class: "scheduled-row" },
                    h(
                      "p",
                      {},
                      h("strong", {}, classText(p.classId)),
                      " · ",
                      h("span", { class: "num" }, eff.date ? formatWithWeekday(eff.date) : "No date"),
                      eff.movedFrom ? h("span", { class: "muted small" }, ` (moved from ${formatWithWeekday(eff.movedFrom)} by a sub day)`) : null,
                    ),
                    h(
                      "div",
                      { class: "button-row" },
                      h("button", { type: "button", class: "small-button", onclick: () => changeDate(p, "Date") }, "Change date…"),
                      h("button", { type: "button", class: "small-button", onclick: () => unschedule(p, itemName(item)) }, "Unschedule…"),
                    ),
                  );
                }),
              )
            : h("p", { class: "muted small" }, "Not scheduled for any class yet."),
          h("button", { type: "button", class: "small-button", onclick: scheduleStandaloneFlow }, "Schedule… ", keyCaps(keyFor("classwork-schedule"))),
        );
        return;
      }
      const ps = unitPlacements();
      fill(
        datesBox,
        h("h4", { class: "label" }, "Dates by class"),
        ps.length
          ? h(
              "ul",
              { class: "plain-list dates-list" },
              ps.map((p) => {
                const info = unitDates(p, itemsNow(), schedule).items.get(item.id);
                const dates = info?.dates ?? [];
                const pageDays = isWhole(item.id) ? pageOf(item.id) : [];
                if (pageDays.length > 1) {
                  // The whole page: every date, moved one at a time from its day.
                  const all = unitDates(p, itemsNow(), schedule).items;
                  const starts = pageDays.map((i) => all.get(i.id)?.dates?.[0]).filter(Boolean).sort();
                  return h("li", { class: "date-row small" }, h("span", {}, h("strong", {}, classText(p.classId)), " · ", h("span", { class: "num" }, starts.length ? starts.map((d) => formatShort(d)).join(", ") : "No date")));
                }
                const when = dates.length ? (dates.length > 1 ? formatRange(dates[0], dates[dates.length - 1]) : formatWithWeekday(dates[0])) : "No date";
                const moved = info?.shift ? ` (${Math.abs(info.shift)} ${Math.abs(info.shift) === 1 ? "day" : "days"} ${info.shift > 0 ? "later" : "earlier"} for this class)` : "";
                const name = classText(p.classId);
                return h(
                  "li",
                  { class: "date-row small" },
                  h("span", {}, h("strong", {}, name), " · ", h("span", { class: "num" }, when), h("span", { class: "muted" }, moved)),
                  h(
                    "span",
                    { class: "nudges" },
                    h("button", { type: "button", class: "small-button", "aria-label": `Earlier for ${name}`, onclick: () => shiftItem(p, item.id, -1) }, full ? "‹ Earlier" : "‹"),
                    h("button", { type: "button", class: "small-button", "aria-label": `Later for ${name}`, onclick: () => shiftItem(p, item.id, 1) }, full ? "Later ›" : "›"),
                    info?.shift ? h("button", { type: "button", class: "small-button", "aria-label": `Reset for ${name}`, onclick: () => resetShift(p, item.id) }, "Reset") : null,
                  ),
                );
              }),
            )
          : h("p", { class: "muted small" }, "Schedule the folder for a class to see dates here."),
      );
    }
    refreshDates();

    // ── What it covers ──
    let covers;
    if (inFolder) {
      const unitStandards = unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
      const unitTargets = unit.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
      const toggle = (prop) => (id, on) => {
        item[prop] = on ? [...item[prop], id] : item[prop].filter((x) => x !== id);
        autosave.save();
        refreshTimeline(); // a sheet shows how much it covers
      };
      covers = h(
        "div",
        { class: "covers-box" },
        h("h4", { class: "label" }, `Covers (from ${unitName(unit)})`),
        unitStandards.length || unitTargets.length
          ? [
              unitStandards.length ? subsetChecklist("i-std", unitStandards.map((s) => ({ id: s.id, label: `${s.code} ${s.text}` })), item.standardIds, toggle("standardIds")) : null,
              unitTargets.length ? subsetChecklist("i-tgt", unitTargets.map((t) => ({ id: t.id, label: t.text })), item.targetIds, toggle("targetIds")) : null,
            ]
          : h("p", { class: "muted small" }, `The folder has no standards or ${words().many} yet. Add them on its cover.`),
      );
    } else {
      const grade = gradeRangeControl("i-grade", item, () => {
        autosave.save();
        redrawStandards();
      }, { blank: "Any grade" });
      const stdBox = h("div", {});
      const tgtBox = h("div", {});
      const redrawStandards = () => {
        renderStandardsField(stdBox, { record: item, standards, packs, emptyText: "Optional.", onChange: () => { redrawStandards(); autosave.save(); } });
        renderTargetsField(tgtBox, { record: item, targets, standards, inputId: "i-new-target", onChange: () => { redrawStandards(); autosave.save(); } });
      };
      redrawStandards();
      covers = h("div", {}, field("i-grade", "Grade level", grade, "for the standards list"), h("h4", { class: "label" }, "Standards"), stdBox, h("h4", { class: "label" }, words().Many), tgtBox);
    }

    const jobs = h("div", { class: "jobs-box" }, h("h4", { class: "label" }, "Jobs"), workJobsField(item.id, "classwork", { bare: true, allIds: () => (inFolder ? allDays([record.id]) : [record.id]) }));

    // ── Buttons at the bottom ──
    const foot = h("div", { class: "button-row full-foot" });
    function renderFoot() {
      if (mode === "panel") {
        fill(foot, h("p", { class: "small muted" }, "Labels and more: ", h("button", { type: "button", class: "small-button", onclick: () => openPage(item.id) }, "⤢ Full page")));
        return;
      }
      fill(
        foot,
        h("button", { type: "button", onclick: () => editLarge(item.id) }, "Edit all at once…"),
        h("button", { type: "button", onclick: () => duplicateSelected() }, "Duplicate"),
        SLIP_TYPES.includes(item.type) ? h("button", { type: "button", onclick: () => view.printSlips() }, "Print slips… ", keyCaps(keyFor("classwork-print-slips"))) : null,
        hasBlueprint(item) ? h("button", { type: "button", onclick: () => view.printSlips() }, "Print assessment… ", keyCaps(keyFor("classwork-print-slips"))) : null,
        h("button", { type: "button", onclick: () => (inFolder && pageOf(item.id).length > 1 ? view.removeSelected() : removeItems([item.id])) }, "Delete… ", keyCaps(keyFor("classwork-delete-item"))),
      );
    }
    renderFoot();

    let element;
    let setup = null;
    if (mode === "panel" && item.setupStep) {
      // New: a few quick questions first, then everything else.
      const showChange = () => {
        title.placeholder = `Untitled ${typeLabel(item.type).split(" /")[0].toLowerCase()}`;
        syncToolbar();
        refreshTimeline();
      };
      setup = classworkSetup({
        item,
        standards: unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean),
        targets: linkableTargets(),
        onChange: () => {
          autosave.save();
          showChange();
        },
        onDone: () => {
          autosave.save();
          openItemEditor(item.id); // now with every field
          refreshTimeline();
          renderRight();
          restoreItemFocus(); // so the arrow keys and shortcuts act on it
        },
      });
      element = h("div", { class: "item-editor item-panel" }, head, title, setup.element);
    } else if (mode === "panel") {
      element = h("div", { class: "item-editor item-panel" }, head, title, typeRow, repeatBox, prompt, spaceRow, translateRow, scoringBox, blueprintBox, questionsBox, datesBox, covers, notes, jobs, foot);
    } else {
      element = h(
        "div",
        { class: "plans-full-page" },
        head,
        title,
        typeRow,
        repeatBox,
        h(
          "div",
          { class: "full-cols" },
          h("div", {}, prompt, spaceRow, translateRow, notes, inFolder ? null : [h("h4", { class: "label" }, "Materials"), materialsBox], jobs),
          h("div", {}, blueprintBox, questionsBox, scoringBox, datesBox, covers, labelsBox),
        ),
        foot,
      );
    }
    if (inFolder) {
      renderRepeats();
      // Entering a field: which other days it changes (see pageMates).
      for (const name of ["focusin", "pointerdown"]) element.addEventListener(name, () => record === item && findMates());
    }
    return {
      element,
      focusSetup: setup?.focus,
      editScoring,
      editBlueprint,
      editQuestions,
      refreshDates,
      renderLabels,
      syncPosition() {
        if (daysLine) daysLine.textContent = whenText();
        renderRepeats();
      },
    };
  }

  // ── Shelf, cover, path line ────────────
  // How far in each level is, for the zoom in/out motion.
  const DEPTH = { shelf: 0, cover: 1, open: 2, page: 3 };
  const folderLabel = (u) => (masterOf(u, units) ? `${unitName(u)} · ${gradeText(u, bands)}` : unitName(u));
  const mainWork = (items) => {
    const sorted = [...items].sort(timelineOrder);
    const main = sorted.filter((i) => !isQuick(i.type));
    return groupRepeats(main.length ? main : sorted).map((g) => g[0]);
  };
  // Repeated main classwork and routines count once, as it shows on the sheets.
  function countText(items) {
    const q = items.filter((i) => asksQuestion(i.type)).length;
    const r = groupRepeats(items.filter((i) => i.type === "routine")).length;
    const m = groupRepeats(items.filter((i) => !isQuick(i.type))).length;
    return [`${m} classwork`, q ? `${q} quick ${q === 1 ? "check" : "checks"}` : null, r ? `${r} ${r === 1 ? "routine" : "routines"}` : null].filter(Boolean).join(" · ");
  }

  // Going in and out. Each remembers where it is, and the page redraws
  // from that (see load).
  async function goTo({ unitId = null, itemId = null, level: next }) {
    await flushAll();
    await setSetting(SELECTION, { unitId, itemId, level: next });
  }
  const goCover = (id) => goTo({ unitId: id, level: "cover" });
  const goOpen = (id) => goTo({ unitId: id, level: "open" });
  // One classwork in the open folder, full page (double-click, Enter, ⤢).
  const openPage = (id) => goTo({ unitId: unit.id, itemId: id, level: "page" });
  function goShelf() {
    cameFrom = unit?.id ?? item?.id ?? cameFrom;
    listSel.only(cameFrom, { silent: true });
    return goTo({ level: "shelf" });
  }
  // Esc: one step out (the selected classwork, then the cover, then the shelf).
  function zoomOut() {
    if (level === "page" && unit) return goTo({ unitId: unit.id, itemId: item?.id ?? null, level: "open" });
    if (level === "open" && unit && itemSel.size) return itemSel.clear();
    if (level === "open" && unit && groupSel) return onTimelineSelection();
    if (level === "open" && unit && (checkSel || partSel)) {
      checkSel = partSel = null;
      return onTimelineSelection();
    }
    if (level === "open" && unit) return goCover(unit.id);
    if (level !== "shelf") return goShelf();
    if (listSel.size) return listSel.clear();
    return cantDo("You’re on the shelf already. Click a folder to see its cover.");
  }
  // Keys that work only inside an open folder say so elsewhere.
  function needOpen() {
    if (unit && level === "open") return true;
    if (unit && level === "page") {
      cantDo("This works on the folder’s timeline. Press {key:classwork-zoom-out} to go back to the open folder.");
      return false;
    }
    if (unit) cantDo(`${unitName(unit)} isn’t open. Click its classwork sticking out of the cover (or press {key:Enter}) to open it.`);
    else cantDo(NO_UNIT);
    return false;
  }

  // The motion: going in grows from smaller, going out shrinks from larger.
  function animateZoom(from, to) {
    if (from == null || from === to) return;
    const cls = DEPTH[to] > DEPTH[from] ? "zoom-in" : "zoom-out";
    main.classList.remove("zoom-in", "zoom-out");
    void main.offsetWidth; // restart the animation
    main.classList.add(cls);
  }
  main.addEventListener("animationend", () => main.classList.remove("zoom-in", "zoom-out"));

  // Only the panels that apply: the left panel on the shelf (shelves) and
  // inside a folder (its overview, hidden until asked for), the right panel
  // in an open folder (and on the shelf when several are selected, for what
  // to do with them).
  function applyPanels() {
    const inside = Boolean(unit) && (level === "open" || level === "page");
    leftBox.hidden = inside;
    sideBox.hidden = !inside;
    if (inside) renderSide();
    setPanels?.({
      left: level === "shelf" || inside,
      leftAs: inside ? { key: "classwork/overview", title: "Folder overview" } : null,
      right: (level === "open" && Boolean(unit)) || (level === "shelf" && listSel.size > 1),
    });
  }

  // The folder's Overview and learning goals, to look at while making its
  // classwork. Only for reading: a click opens the window to change it.
  // Big idea and Final work always show, the other parts once written.
  function renderSide() {
    const head = (text, id, open, keyId) => h("div", { class: "cover-half-head" }, h("h3", { class: "label" }, text), h("button", { type: "button", class: "small-button", id, "aria-label": `Open ${text}`, onclick: () => open() }, keyCaps(keyFor(keyId))));
    const parts = GRASPS.filter((g) => ["goal", "product"].includes(g.key) || unit.grasps[g.key]?.trim());
    const goals = goalsToRead(unit, standards, targets, (o) => h("p", {}, coverText(`side-objective-${o.id}`, () => openGoals({ start: o.id }), objectiveWords(o))));
    drawKept(sideBox, [
      head("Overview", "side-overview-open", openGrasps, "classwork-grasps"),
      h(
        "dl",
        {},
        parts.map((g) => [
          h("dt", { class: "label" }, g.label),
          h("dd", {}, coverText(`side-grasps-${g.key}`, () => openGrasps(g.key), unit.grasps[g.key]?.trim() || h("span", { class: "muted" }, "Not written yet"))),
        ]),
      ),
      head("Learning goals", "side-goals-open", openGoals, "classwork-goals-page"),
      goals.length ? goals : h("p", { class: "muted" }, "Not written yet"),
    ]);
  }

  // That panel scrolls inside itself, so its end must always be on screen:
  // it's as tall as the window has room for below where it starts, which is
  // lower while the header shows than after scrolling down.
  function fitSide() {
    if (!main.isConnected) return stopFitting();
    const box = sideBox.closest(".side-panel-body");
    if (!box?.getClientRects().length || sideBox.hidden) return;
    box.style.setProperty("--side-top", `${Math.max(0, Math.round(box.getBoundingClientRect().top))}px`);
  }
  const sideSize = new ResizeObserver(() => fitSide()); // shown, or the page's height changed
  function stopFitting() {
    sideSize.disconnect();
    for (const name of ["scroll", "resize"]) window.removeEventListener(name, fitSide);
  }
  sideSize.observe(sideBox);
  sideSize.observe(document.body);
  for (const name of ["scroll", "resize"]) window.addEventListener(name, fitSide, { passive: true });

  // At the bottom inside a folder: how to show or hide that panel (CSS
  // shows the one that applies).
  const sideHint = () =>
    h("p", { class: "plans-side-hint muted small" }, h("span", { class: "when-hidden" }, keyed("{key:toggle-left} shows the folder’s overview")), h("span", { class: "when-shown" }, keyed("{key:toggle-left} hides the folder’s overview")));

  // The path line: Shelf ▸ Folder ▸ Classwork. Each step out is a link.
  function renderPath() {
    if (!pathBox) return;
    const link = (text, go) => h("button", { type: "button", class: "link-button", onclick: go }, text);
    const sep = () => h("span", { class: "path-sep", "aria-hidden": "true" }, " ▸ ");
    const shelfName = currentSource().name;
    const steps = [];
    if (level === "shelf") steps.push(h("span", { "aria-current": "location" }, shelfName));
    else {
      steps.push(link(shelfName, goShelf), sep());
      if (unit) {
        steps.push(level === "cover" ? h("span", { "aria-current": "location" }, folderLabel(unit)) : link(folderLabel(unit), () => goCover(unit.id)));
        if (level === "open" && item) steps.push(sep(), link(itemName(item), () => openPage(item.id)));
        if (level === "page" && item) steps.push(sep(), h("span", { "aria-current": "location" }, itemName(item)));
      } else if (item) steps.push(h("span", { "aria-current": "location" }, itemName(item)));
    }
    fill(pathBox, h("p", { class: "plans-path-line" }, steps));
  }
  const newPathBox = () => (pathBox = h("nav", { class: "plans-path", "aria-label": "Where you are in Plans" }));

  // ── The shelf: a grid of folder outlines ──
  let shelfGrid = null;
  function buildShelf() {
    shelfGrid = h("div", {});
    fill(main, h("h1", { class: "visually-hidden" }, "Plans"), newPathBox(), shelfGrid);
    renderShelf();
    // Back from a folder: the keyboard goes back to it.
    if (cameFrom) queueMicrotask(() => shelfGrid?.querySelector(`[data-id="${CSS.escape(cameFrom)}"]`)?.focus({ preventScroll: false }));
  }

  function renderShelf() {
    if (!shelfGrid || level !== "shelf") return;
    renderPath();
    if (currentSource().id === RECENTLY_DELETED.id) return renderTrash();
    const { units: shownUnits, work } = shelfShown;
    const masters = shownUnits.filter((t) => !nestedUnder(t));
    const copiesCount = (t) => shownUnits.filter((c) => nestedUnder(c) === t.record.id).length;
    const outline = (t) => {
      const u = t.record;
      const items = t.items ?? [];
      const objective = (u.objectives ?? []).map((o) => o.text?.trim()).find(Boolean);
      const copies = copiesCount(t);
      const scheduled = placements.some((p) => p.kind === "unit" && p.unitId === u.id);
      const card = h(
        "button",
        {
          type: "button",
          class: `plans-folder plans-folder-card${listSel.has(u.id) ? " is-selected" : ""}`,
          "data-id": u.id,
          "aria-label": `${unitName(u)}, ${gradeText(u, bands)}: show its cover`,
          onclick: (event) => {
            if (event.shiftKey || event.metaKey || event.ctrlKey) return selectOnClick(listSel, u.id)(event);
            cameFrom = u.id;
            goCover(u.id);
          },
        },
        h("span", { class: "plans-folder-tab" }, unitName(u)),
        h(
          "span",
          { class: "plans-folder-body" },
          h("span", { class: "small muted num" }, `${u.grade ? gradeText(u, bands) : "No grade yet"} · ${days(unitLength(items))}`),
          u.grasps?.goal?.trim() || objective ? h("span", { class: "small plans-card-idea" }, u.grasps?.goal?.trim() || objective) : null,
          h(
            "span",
            { class: "plans-card-foot small muted" },
            h("span", { class: "num" }, items.length ? countText(items) : "No classwork yet"),
            copies || scheduled
              ? h(
                  "span",
                  {},
                  scheduled ? [h("span", { class: "scheduled-mark" }, "●"), " scheduled"] : null,
                  scheduled && copies ? " · " : null,
                  copies ? `${copies} ${copies === 1 ? "copy" : "copies"} for other grades` : null,
                )
              : null,
          ),
        ),
      );
      // Drag a folder onto a shelf in the left panel; drop classwork on a
      // folder to copy it onto that folder's timeline.
      makeDraggable(card, u.id, { fromGrid: true });
      dropZone(card, { accept: (kind) => kind === "classwork" && canDropOnUnit(u.id), drop: () => copyIntoUnit(u, dragging) });
      return card;
    };
    const looseTitle = currentSource().id === EVERYTHING.id && !search.value.trim() ? "Not in a folder" : "Classwork";
    const loose = work.length
      ? h(
          "div",
          { class: "plans-loose" },
          h("h2", { class: "label" }, `${looseTitle} (${work.length})`),
          h(
            "ul",
            { class: "plain-list" },
            work.map((t) =>
              h(
                "li",
                {},
                h(
                  "button",
                  { type: "button", class: "link-button", "data-id": t.record.id, onclick: () => (t.kind === "item" ? openStandalone(t.record.id) : openUnitAt(t.record.unitId, t.record.id)) },
                  itemName(t.record),
                ),
                h("span", { class: "muted small" }, ` ${typeLabel(t.record.type).split(" /")[0]}`),
              ),
            ),
          ),
        )
      : null;
    if (!units.length && !standalone.length) {
      fill(
        shelfGrid,
        h("p", {}, "A folder holds one unit: its lessons and other classwork, laid out over class days. Plan it once, then schedule it for any class."),
        h(
          "div",
          { class: "button-row" },
          h("button", { type: "button", onclick: () => view.newUnit() }, "+ New folder ", keyCaps(keyFor("classwork-new-unit"))),
          h("button", { type: "button", onclick: () => view.newStandalone() }, "+ New classwork ", keyCaps(keyFor("classwork-new-standalone"))),
        ),
      );
      return;
    }
    const hadFocus = shelfGrid.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    fill(
      shelfGrid,
      masters.length ? h("div", { class: "plans-shelf" }, masters.map(outline)) : h("p", { class: "muted" }, shownUnits.length || work.length ? "" : "No folders here."),
      loose,
    );
    if (hadFocus) shelfGrid.querySelector(`[data-id="${CSS.escape(hadFocus)}"]`)?.focus();
  }

  // Recently deleted, in place of the shelf's folders: what was deleted,
  // how long it stays, and Restore.
  function renderTrash() {
    const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : null);
    const row = (entry) => {
      const has = (store) => entry.records.filter((x) => x.store === store).length;
      const left = daysLeft(entry);
      const what = [
        entry.kind === "unit" ? "Folder" : "Classwork",
        entry.kind === "unit" ? count(has("assignments"), "piece of classwork", "pieces of classwork") : null,
        count(has("submissions"), "grade", "grades"),
        count(has("scans"), "set of scans", "sets of scans"),
        `${left} ${left === 1 ? "day" : "days"} left`,
      ].filter(Boolean);
      return h(
        "li",
        {},
        h("span", {}, entry.title, h("span", { class: "muted small num" }, ` · ${what.join(" · ")}`)),
        h("button", { type: "button", class: "small-button", "aria-label": `Restore ${entry.title}`, onclick: () => restoreDeleted(entry) }, "Restore"),
        h("button", { type: "button", class: "note-delete", title: "Delete for good", "aria-label": `Delete ${entry.title} for good`, onclick: () => deleteTrash([entry]) }, h("span", { "aria-hidden": "true" }, "×")),
      );
    };
    fill(
      shelfGrid,
      h("p", { class: "muted small" }, `Deleted folders and classwork stay here ${TRASH_DAYS} days, with their schedule, grades and scans, then they’re gone for good.`),
      trash.length ? h("ul", { class: "plain-list trash-list", "aria-label": "Recently deleted" }, trash.map(row)) : h("p", { class: "muted" }, "Nothing deleted recently."),
      trash.length > 1 ? h("button", { type: "button", onclick: () => deleteTrash(trash) }, "Delete all for good…") : null,
    );
  }
  async function restoreDeleted(entry) {
    const back = await restoreFromTrash(entry.id);
    if (!back) return;
    announce(`Restored ${entry.title}.${back.folderGone ? " Its folder is gone, so it’s under Not in a folder." : ""}`);
  }
  async function deleteTrash(entries) {
    const what = entries.length === 1 ? entries[0].title : `all ${entries.length}`;
    const ok = await confirmAction({
      title: `Delete ${what} for good?`,
      message: ["Grades and scans that went with it can’t be restored after this, except with Undo right away or from a backup."],
      confirmLabel: "Delete for good",
    });
    if (!ok) return;
    await deleteForGood(entries.map((e) => e.id));
    announce(`Deleted ${what} for good.`);
  }

  // ── The cover: the folder's info written on it ──
  // A summary to read: click anything written on it to change it. The title
  // and grade change in place; the Overview and learning goals open in their
  // own windows (views/parts/folder-windows.js). Its classwork sticks out to
  // the right.
  let cover = null; // { refresh() }
  function buildCover() {
    const record = unit; // save this unit specifically
    unitSave = createAutosave(() => saveUnit({ ...record }));
    const autosave = unitSave;
    const tab = h("span", { class: "plans-folder-tab" }, folderLabel(unit));
    const onEdit = (prop) => {
      if (prop === "title") {
        tab.textContent = folderLabel(unit);
        renderLeft();
        renderPath();
      }
    };
    const title = bindText(h("input", { type: "text", id: "u-title", class: "plans-cover-title", autocomplete: "off", "aria-label": "Title", placeholder: "Untitled folder" }), unit, "title", { onEdit, autosave });
    const gradeField = gradeOnCover(() => {
      autosave.save();
      renderLeft();
      refresh();
    });
    const lengthText = h("span", { class: "num" });
    const graspsBox = h("div", {});
    const goalsBox = h("div", {});
    const wordsBox = h("div", {});
    const scheduledDd = h("dd", {});
    const shelvesDd = h("dd", {});
    const stackBox = h("div", { class: "plans-stack-box" });
    const wrap = h("div", { class: "plans-cover-wrap" });
    const fact = (text, value) => h("div", {}, h("dt", { class: "label" }, text), value);
    const part = (className) => (id, text, box, open, key) =>
      h(
        "section",
        { class: className, "aria-labelledby": id },
        h("div", { class: "cover-half-head" }, h("h2", { class: "label", id }, text), h("button", { type: "button", class: "small-button", onclick: open }, "Open", h("span", { class: "visually-hidden" }, ` ${text}`), "… ", keyCaps(keyFor(key)))),
        box,
      );

    const half = part("cover-half");
    const strip = part("cover-half cover-words");

    function refreshCover() {
      const items = itemsNow();
      fill(lengthText, `${days(unitLength(items))} · ${items.length ? countText(items) : "no classwork yet"}`);
      gradeField.refresh();
      drawKept(graspsBox, graspsSummary());
      drawKept(goalsBox, goalsSummary());
      drawKept(wordsBox, wordsSummary());
      const rows = unitPlacements()
        .map((p) => ({ p, d: unitDates(p, items, schedule) }))
        .sort((a, b) => (a.d.start ?? "").localeCompare(b.d.start ?? ""));
      fill(
        scheduledDd,
        rows.length ? h("ul", { class: "plain-list" }, rows.map(({ p, d }) => h("li", {}, h("strong", {}, classText(p.classId)), d.start ? h("span", { class: "num" }, ` · ${formatRange(d.start, d.end)}`) : " · no meeting days found"))) : h("span", { class: "muted" }, "Not yet"),
        " ",
        h("button", { type: "button", class: "small-button", onclick: () => scheduleUnitFlow() }, "Schedule… ", keyCaps(keyFor("classwork-schedule"))),
      );
      const on = folders.filter((f) => f.kind === "folder" && f.members?.includes(unit.id)).map((f) => f.name);
      fill(shelvesDd, on.length ? on.join(", ") : h("span", { class: "muted" }, "None yet"), " ", h("button", { type: "button", class: "small-button", onclick: () => addToFolderFlow([unit.id]) }, "Shelves… ", keyCaps(keyFor("classwork-add-to-folder"))));
      // Redraw the sheets only when what they show changes. A save (say,
      // the big idea's box losing focus as you press on the sheets) must not
      // swap the sheets out from under the pointer: the press would be lost
      // and the sheets would tuck back in.
      const stackKey = JSON.stringify([unitName(unit), mainWork(items).slice(0, 8).map(itemName), countText(items), items.length]);
      if (stackKey !== stackBox.dataset.key) {
        stackBox.dataset.key = stackKey;
        const stackHadFocus = stackBox.contains(document.activeElement);
        fill(stackBox, coverStack(items));
        if (stackHadFocus) stackBox.querySelector(".plans-stack")?.focus({ preventScroll: true });
      }
      // An empty folder needs room for its "Add new classwork" note.
      wrap.style.setProperty("--stack-room", !items.length ? "17rem" : `${Math.min(8, Math.max(1, mainWork(items).length)) * 20 + 60}px`);
    }

    fill(
      wrap,
      stackBox,
      h(
        "div",
        { class: "plans-folder plans-cover" },
        tab,
        h(
          "div",
          { class: "plans-folder-body" },
          title,
          h("div", { class: "cover-line small" }, gradeField.element, h("span", { "aria-hidden": "true" }, "·"), lengthText),
          copyNote(unit),
          h(
            "div",
            { class: "cover-halves" },
            half("cover-grasps-label", "Overview", graspsBox, () => openGrasps(), "classwork-grasps"),
            half("cover-goals-label", "Learning goals", goalsBox, () => openGoals(), "classwork-goals-page"),
          ),
          strip("cover-words-label", "Vocabulary", wordsBox, () => openVocabulary(), "classwork-vocabulary"),
          h("dl", { class: "cover-facts small" }, fact("Scheduled", scheduledDd), fact("Jobs", h("dd", {}, workJobsField(unit.id, "folder", { bare: true }))), fact("Shelves", shelvesDd)),
        ),
      ),
    );
    fill(
      main,
      newPathBox(),
      h("h1", { class: "visually-hidden" }, `${unitName(unit)}: cover`),
      wrap,
      h(
        "div",
        { class: "button-row plans-cover-buttons" },
        h("button", { type: "button", id: "cover-family", onclick: () => openFamily() }, "Family slip… ", keyCaps(keyFor("classwork-family"))),
        h("button", { type: "button", id: "cover-replies", class: "private", onclick: () => openReplies() }, "Replies… ", keyCaps(keyFor("classwork-replies"))),
        h("button", { type: "button", onclick: () => reuseTheUnit() }, "Reuse for another grade… ", keyCaps(keyFor("classwork-reuse-unit"))),
        h("button", { type: "button", onclick: () => duplicateTheUnit() }, "Duplicate folder"),
        h("button", { type: "button", onclick: () => removeUnit() }, "Delete folder…"),
      ),
    );
    refreshCover();
    // The sheets fan out for a moment, to show the folder opens there.
    const peek = stackBox.querySelector(".plans-stack");
    if (peek) {
      peek.classList.add("is-peeking");
      const stop = () => peek.classList.remove("is-peeking");
      peek.lastElementChild?.previousElementSibling?.addEventListener("animationend", stop, { once: true });
      peek.addEventListener("pointerenter", stop, { once: true });
      // Keyboard focus fans the sheets out itself, so the peek gives way, but
      // not to the quiet focus a mouse-opened cover gets.
      peek.addEventListener("focus", () => peek.matches(":focus-visible:not(.is-quiet)") && stop(), { once: true });
    }
    cover = { refresh: refreshCover };
    // Enter opens the folder: the keyboard starts on its classwork.
    // Opened with the mouse, browsers can still show that focus as keyboard
    // focus (after a reload especially), which would fan the sheets out and
    // leave them sticking out; they stay quiet until a key is pressed.
    if (!focusWhenBuilt) {
      queueMicrotask(() => {
        const stack = main.querySelector(".plans-stack");
        if (!stack) return;
        if (!lastInputWasKey) {
          stack.classList.add("is-quiet");
          const wake = () => stack.classList.remove("is-quiet");
          stack.addEventListener("keydown", wake, { once: true });
          stack.addEventListener("blur", wake, { once: true });
        }
        stack.focus({ preventScroll: true });
      });
    }
  }

  // Redraw part of the cover only when what it says changed, keeping the
  // keyboard where it was.
  function drawKept(box, content) {
    const next = h("div", {}, content);
    if (box.innerHTML === next.innerHTML) return;
    const focusId = box.contains(document.activeElement) ? document.activeElement.id : null;
    fill(box, [...next.childNodes]);
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }
  // Written on the cover: reads as text, opens its window right there.
  const coverText = (id, onclick, ...text) => h("button", { type: "button", class: "cover-text", id, onclick }, text);

  // Overview on the cover: only the big idea and the final work.
  function graspsSummary() {
    if (!GRASPS.some((g) => unit.grasps[g.key]?.trim())) return h("p", { class: "muted small" }, "Optional: the big idea, the final work, and what success looks like.");
    return h(
      "dl",
      {},
      GRASPS.filter((g) => ["goal", "product"].includes(g.key)).map((g) => [
        h("dt", { class: "label" }, g.label),
        h("dd", {}, coverText(`cover-grasps-${g.key}`, () => openGrasps(g.key), unit.grasps[g.key]?.trim() || h("span", { class: "muted" }, "Not written yet"))),
      ]),
    );
  }

  // Vocabulary on the cover: just the words.
  function wordsSummary() {
    const words = writtenWords(unit);
    if (!words.length) return h("p", { class: "muted small" }, "Optional: the words students need for this work.");
    return coverText("cover-vocabulary", () => openVocabulary(), words.map((w) => w.word.trim()).join(" · "));
  }

  // Learning goals on the cover: each standard's code and its objectives,
  // with how many targets each has.
  function goalsSummary() {
    const mine = unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
    const known = (ids) => ids.filter((id) => targets.some((t) => t.id === id));
    const lines = (objectives) =>
      h(
        "ul",
        { class: "plain-list" },
        objectives.map((o) =>
          h("li", {}, coverText(`cover-objective-${o.id}`, () => openGoals({ start: o.id }), o.text.trim() || h("span", { class: "muted" }, "Objective not written yet"), h("span", { class: "muted" }, ` · ${words().count(known(o.targetIds).length)}`))),
        ),
      );
    const placed = new Set(unit.objectives.flatMap((o) => o.targetIds));
    const loose = known(unit.targetIds.filter((id) => !placed.has(id))).length;
    const homeless = unit.objectives.filter((o) => !o.standardIds.length);
    if (!mine.length && !homeless.length && !loose) return h("p", { class: "muted small" }, "Start with a standard, then write objectives for it.");
    return [
      mine.map((s) => {
        const theirs = unit.objectives.filter((o) => o.standardIds[0] === s.id);
        return h("div", { class: "cover-standard" }, h("p", { class: "cover-code", title: s.text }, s.code), theirs.length ? lines(theirs) : h("p", { class: "muted small" }, "No objectives yet"));
      }),
      homeless.length ? h("div", { class: "cover-standard" }, h("p", { class: "label" }, "Not placed yet"), lines(homeless)) : null,
      loose ? h("p", { class: "muted small cover-standard" }, `${words().count(loose)} not under an objective`) : null,
    ];
  }

  // The grade as text; a click swaps in its menus until you click or tab
  // somewhere else (or press Esc).
  function gradeOnCover(onChange) {
    const button = h("button", { type: "button", class: "cover-text", id: "u-grade-text", title: "Change the grade level", onclick: () => show(true) });
    const menus = h("span", { hidden: true }, h("label", { class: "visually-hidden", for: "u-grade" }, "Grade level"), gradeRangeControl("u-grade", unit, onChange));
    const element = h("span", { class: "cover-grade" }, button, menus);
    const outside = (e) => {
      if (!element.isConnected) return stop();
      if (!element.contains(e.target)) show(false);
    };
    const stop = () => {
      for (const name of ["pointerdown", "focusin"]) document.removeEventListener(name, outside, true);
    };
    function refreshText() {
      button.textContent = unit.grade ? gradeText(unit, bands) : "Choose a grade level";
      button.classList.toggle("muted", !unit.grade);
    }
    function show(open) {
      menus.hidden = !open;
      button.hidden = open;
      refreshText();
      stop();
      if (!open) return;
      for (const name of ["pointerdown", "focusin"]) document.addEventListener(name, outside, true);
      menus.querySelector("select").focus();
    }
    element.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || menus.hidden) return;
      e.preventDefault();
      e.stopPropagation(); // not a step back to the shelf
      show(false);
      button.focus();
    });
    refreshText();
    return { element, refresh: refreshText };
  }

  // The folder's main classwork sticking out to the right of the cover, a
  // sheet each (up to 8), titles written sideways. Hover or focus fans them
  // out; a click (or Enter) opens the folder.
  function coverStack(items) {
    const sheets = mainWork(items);
    const n = Math.min(sheets.length, 8);
    const STEP = 20; // how far each sheet sticks out past the one in front of it
    // An empty folder opens with the keyboard in its new-classwork box.
    const open = () => (items.length ? goOpen(unit.id) : addItem());
    const stack = h("button", {
      type: "button",
      class: "plans-stack",
      "aria-label": items.length ? `Open ${unitName(unit)} (${countText(items)})` : `Add new classwork to ${unitName(unit)} (no classwork yet)`,
      style: `right: -${Math.max(1, n) * STEP + 4}px`,
      // A press opens right away, so it counts even while the sheets are
      // moving (fanning out, or tucking back in). Enter still clicks.
      onpointerdown: (event) => {
        if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        open();
      },
      onclick: (event) => {
        if (event.detail === 0) open(); // keyboard (a mouse press already opened it)
      },
    });
    for (let i = Math.max(1, n) - 1; i >= 0; i--) {
      const out = (Math.max(1, n) - 1 - i) * STEP;
      stack.append(
        h(
          "span",
          { class: `plans-sheet${n ? "" : " is-blank"}`, style: `top: ${10 + i * 9}px; bottom: ${28 + (Math.max(1, n) - i) * 7}px; right: ${out}px; width: calc(100% - ${out}px)` },
          n ? h("span", { class: "plans-sheet-title", "aria-hidden": "true" }, itemName(sheets[i])) : null,
        ),
      );
    }
    // An empty folder points at its blank sheet beside it, in plain view,
    // so it's clear that's where new classwork goes.
    stack.append(
      items.length
        ? h("span", { class: "plans-stack-hint num", "aria-hidden": "true" }, countText(items))
        : h("span", { class: "plans-stack-add", "aria-hidden": "true" }, h("span", { class: "plans-stack-add-arrow" }, "◂"), h("span", {}, "Add new classwork to this folder ", keyCaps("classwork-add-item"))),
    );
    // How far each sheet fans out on hover or keyboard focus (CSS does the
    // moving, so a click never makes them jump away from the mouse).
    [...stack.querySelectorAll(".plans-sheet")].reverse().forEach((s, i) => s.style.setProperty("--fan", `translateX(${22 + i * 12}px) rotate(${i + 1}deg)`));
    return stack;
  }

  // ── The open folder ────────────────────
  // Its timeline across the top, its classwork as sheets (with a blank
  // "+ New classwork" sheet last), and its materials beside them. Close
  // folder (Esc) at the bottom goes back to the cover.
  let sheetsBox = null;
  let headInfo = null;
  let materialsBox = null;
  let blankSheet = null; // the "+ New classwork" sheet, kept so typing in it survives redraws
  // Which sheets show: "main" (all but do-nows, routines and exit
  // tickets, which have their own timeline rows), "all", or one type's id. Each folder opens on
  // "main" with its repeats folded; a choice lasts until the folder closes.
  let sheetKind = "main";
  const openRepeats = new Set(); // repeatKey of each unfolded group
  let sheetsFor = null; // the folder those two are for
  function keepSheetChoices() {
    const folder = unit && level !== "cover" ? unit.id : null;
    if (folder !== sheetsFor) {
      sheetKind = "main";
      openRepeats.clear();
    }
    sheetsFor = folder;
  }
  const focusSheet = (id) => sheetsBox?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });

  const dayText = (i) => (!onTimeline(i) ? "No day yet" : i.days > 1 ? `Days ${i.startDay}–${i.startDay + i.days - 1}` : `Day ${i.startDay}`);

  function drawTimeline() {
    const lit = new Set(selectedDays());
    renderFolderTimeline(timelineBox, {
      items: itemsNow(),
      isSelected: (id) => lit.has(id),
      onClick: (id, event) => {
        if (event.shiftKey || modKey(event)) wholePages.delete(id);
        else wholePages.clear();
        itemSel.click(id, event);
      },
      onOpen: (id) => openPage(id),
      onMove: (id, change) => moveItem(id, change),
      onCopy: (id, day) => repeatItem(id, day),
      onUnplace: (id) => takeOff([id]),
      offZone: () => sheetsBox,
      staysOff: (id) => pageOf(id).length < 2,
      labels,
      checks: { marks: checkMarks(), selected: checkSel, label: checkWords, onClick: selectCheck, onPlan: planCheck, onMove: moveCheck, onRemove: removeCheck },
      outline: outlineOn ? outlineRow(outlineOf(unit)) : null,
    });
  }

  function refreshTimeline() {
    itemEditor?.syncPosition();
    if (!timelineBox) return;
    const hadFocus = timelineBox.contains(document.activeElement) || sheetsBox?.contains(document.activeElement);
    const focusedId = hadFocus ? document.activeElement.dataset.id : null;
    const items = itemsNow();
    const marks = checkMarks();
    if (!marks.some((m) => m.day === checkSel)) checkSel = null;
    if (!naming && !selectedPart()) partSel = null;
    const parts = outlineOf(unit);
    if (!naming) drawTimeline();
    renderSheets(items);
    const outlined = outlineOn ? outlineLength(parts) : 0;
    if (headInfo)
      headInfo.textContent = [
        unit.grade ? gradeText(unit, bands) : "No grade yet",
        items.length || !outlined ? days(unitLength(items)) : null,
        outlined ? `${outlined} outlined` : null,
        items.length ? countText(items) : "no classwork yet",
      ].filter(Boolean).join(" · ");
    outlineButton?.setAttribute("aria-pressed", String(outlineOn));
    if (focusedId) (timelineBox.querySelector(`[data-id="${CSS.escape(focusedId)}"]`) ?? sheetsBox?.querySelector(`[data-id="${CSS.escape(focusedId)}"]`))?.focus({ preventScroll: true });
  }

  // ── Class checks on the timeline ───────
  // Planned on class days (unit.checkDays); the marks fill in from the
  // checks taken in Teach.
  const checkMarks = () =>
    timelineChecks(
      unit,
      checksForFolder(classChecks, unit, allItems),
      unitPlacements().map((p) => ({ classId: p.classId, days: unitDates(p, itemsNow(), schedule).days })),
    );
  const checkOn = (day) => checkMarks().find((m) => m.day === day);
  const classNames = (ids) => ids.map((id) => classes.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  function checkWords(m) {
    const state = m.taken.length ? `taken in ${classNames(m.taken)}${m.planned && m.waiting.length ? `; not yet in ${classNames(m.waiting)}` : ""}` : "not taken yet";
    return `Class check, day ${m.day}: ${m.planned ? "planned" : "not planned"}, ${state}`;
  }

  function selectCheck(day) {
    itemSel.only(null, { silent: true });
    partSel = null;
    checkSel = day;
    onTimelineSelection();
    timelineBox?.querySelector(`[data-id="check-${day}"]`)?.focus({ preventScroll: true });
  }

  // One Undo step each (after anything still being typed).
  async function saveCheckDays(checkDays, label) {
    const [record, autosave] = [unit, unitSave];
    record.checkDays = [...checkDays].sort((a, b) => a - b);
    await autosave?.flush();
    await saveUnit({ ...record }, { label });
  }
  // Only on the folder's class days: Teach has no such day past the last one.
  function canPlanOn(day) {
    const last = unitLength(itemsNow());
    if (checkOn(day)) cantDo(`Day ${day} already has a class check.`);
    else if (day > last) cantDo(`This folder’s classwork ends on day ${last}, so there is no day ${day} to check on yet.`);
    else return true;
    return false;
  }

  function planCheck(day) {
    if (!canPlanOn(day)) return;
    saveCheckDays([...checkDaysOf(unit), day], "Plan class check");
    selectCheck(day);
    announce(`Class check planned on day ${day}.${folderTargetIds(unit).length ? "" : ` It counts hands on the folder’s ${words().many}: add some under Learning goals ({key:classwork-goals-page}).`}`);
  }

  function moveCheck(from, to) {
    if (to < 1) return cantDo("Already on day 1.");
    if (checkOn(from)?.taken.length) return cantDo("Hands were already counted that day, so this check stays where it was taken.");
    if (!canPlanOn(to)) return;
    saveCheckDays(checkDaysOf(unit).map((d) => (d === from ? to : d)), "Move class check");
    selectCheck(to);
    announce(`Moved the class check to day ${to}.`);
  }

  // Off the plan. Counts already taken are kept (and keep their mark).
  function removeCheck(day) {
    const mark = checkOn(day);
    if (!mark) return;
    if (!mark.planned) return cantDo("This check wasn’t planned; its mark shows that hands were counted. Counts can be deleted in Data.");
    saveCheckDays(checkDaysOf(unit).filter((d) => d !== day), "Take off class check");
    checkSel = null;
    onTimelineSelection();
    announce(mark.taken.length ? "Took the class check off the plan. The counts already taken are kept." : `Took the class check off day ${day}.`);
  }

  // ── The outline on the timeline ────────
  // An optional first draft of the folder's days (data/outline.js). Hiding
  // it keeps it; whether it shows is remembered for every folder.
  let outlineOn = localStorage.getItem("plansOutline") === "1";
  let outlineButton = null;
  const selectedPart = () => (outlineOn && partSel ? outlineOf(unit).find((p) => p.id === partSel) ?? null : null);

  const outlineRow = (parts) => ({
    // A part just drawn isn't saved until it's named.
    parts: naming && !parts.some((p) => p.id === naming.id) ? [...parts, naming.part] : parts,
    selected: partSel,
    naming,
    onClick: selectPart,
    onRename: (id) => namePart(outlineOf(unit).find((p) => p.id === id)),
    onDraw: ({ start, days: length }) => namePart(newPart(start, length)),
    onPlace: changePart,
    onStopNaming: () => naming?.finish(),
  });

  function showOutline(on) {
    outlineOn = on;
    localStorage.setItem("plansOutline", on ? "1" : "0");
    if (!on) partSel = null;
    onTimelineSelection();
  }
  function toggleOutline() {
    if (!needOpen()) return;
    showOutline(!outlineOn);
    announce(!outlineOn && outlineOf(unit).length ? "Outline hidden. It’s kept for when you turn it back on." : "");
  }

  // One Undo step each (after anything still being typed).
  function saveOutline(parts, label) {
    const [record, autosave] = [unit, unitSave];
    record.outline = byStart(parts);
    outlineSave = (async () => {
      await autosave?.flush();
      await saveUnit({ ...record }, { label });
    })();
    return outlineSave;
  }

  const focusPart = () => timelineBox?.querySelector(`[data-id="part-${CSS.escape(partSel ?? "")}"]`)?.focus({ preventScroll: true });
  function selectPart(id) {
    itemSel.only(null, { silent: true });
    checkSel = null;
    partSel = id;
    onTimelineSelection();
    focusPart();
  }

  // Type a part's name in place: a new part's (just drawn), or a new name.
  // Enter, Esc or clicking away keeps what's typed.
  function namePart(part) {
    if (!part || naming) return;
    const isNew = !outlineOf(unit).some((p) => p.id === part.id);
    const box = nameBox({ value: part.name, placeholder: "Type what it is", "aria-label": "Outline part" });
    let pressed = false; // clicking away: the timeline is redrawn after the click, so the click still lands
    let saved = false;
    const press = () => (pressed = true);
    const keep = () => {
      if (saved) return;
      saved = true;
      window.removeEventListener("pointerdown", press, true);
      const named = { ...part, name: box.value.trim() };
      if (isNew) saveOutline([...outlineOf(unit), named], "New outline part");
      else if (named.name !== part.name) saveOutline(outlineOf(unit).map((p) => (p.id === part.id ? named : p)), "Rename outline part");
    };
    const redraw = () => {
      if (naming?.box !== box) return;
      naming = null;
      refreshTimeline();
      renderRight();
    };
    const finish = () => {
      keep();
      redraw();
    };
    naming = null;
    itemSel.only(null, { silent: true });
    checkSel = null;
    partSel = part.id;
    const state = { id: part.id, part, box, finish };
    // Drawn once with the box in place, then left alone until it's named.
    onTimelineSelection();
    partSel = part.id; // (a new part isn't in the outline yet)
    naming = state;
    drawTimeline();
    window.addEventListener("pointerdown", press, true);
    box.addEventListener("blur", () => {
      if (saved) return;
      const typed = !pressed; // Esc
      keep();
      if (typed) {
        redraw();
        focusPart();
      } else window.addEventListener("pointerup", () => setTimeout(redraw), { once: true });
    });
    box.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      finish();
      focusPart();
    });
    box.focus();
    box.select();
  }

  // A: a new part after the last one (one day long), ready for its name.
  function addPart() {
    if (!needOpen()) return;
    if (!outlineOn) showOutline(true);
    namePart(newPart(outlineLength(outlineOf(unit)) + 1));
  }

  function changePart(id, { start, days: length }) {
    const before = outlineOf(unit).find((p) => p.id === id);
    if (!before) return;
    if (start < 1) return cantDo("Already on day 1.");
    if (length < 1) return cantDo("Already one day long.");
    const { parts, inTheWay } = placePart(outlineOf(unit), id, { start, days: length });
    if (inTheWay) return cantDo(`“${partName(inTheWay)}” is in the way. Move it or make it shorter first.`);
    saveOutline(parts, before.days === length ? "Move outline part" : "Change outline part’s days");
    selectPart(id);
    announce(`“${partName(before)}”: ${length === 1 ? `day ${start}` : `days ${start} to ${start + length - 1}`}.`);
  }

  function removePart() {
    const part = selectedPart();
    if (!part) return;
    partSel = null;
    saveOutline(outlineOf(unit).filter((p) => p !== part), "Delete outline part");
    onTimelineSelection();
    announce(`Deleted “${partName(part)}” from the outline. {key:undo} brings it back.`);
  }

  // New classwork with the part's name, on its days, its description as the
  // lesson notes. The part stays.
  function classworkFromPart() {
    const part = selectedPart();
    if (part) return addNewClasswork(part.name.trim(), { startDay: part.start, days: part.days, notes: part.description });
  }

  function renderSheets(items) {
    if (!sheetsBox) return;
    const sorted = [...items].sort(timelineOrder);
    const types = ITEM_TYPES.filter((t) => sorted.some((i) => i.type === t.id));
    // In "main", quick checks with no day always show (they're on no
    // timeline to find), and so does selected classwork.
    const isMain = (i) => !isQuick(i.type) || !onTimeline(i);
    const inKind = (kind) => sorted.filter((i) => kind === "all" || (kind === "main" ? isMain(i) : i.type === kind));
    // Main work first, then each type, then All (when that's any different).
    const kinds = [
      { id: "main", label: "Main work" },
      ...types.map((t) => ({ id: t.id, label: t.many })),
      ...(sorted.every(isMain) ? [] : [{ id: "all", label: "All" }]),
    ].filter((k) => inKind(k.id).length);
    // Nothing of the chosen kind (left): Main work, or All if there is none.
    const kind = [sheetKind, "main", "all"].find((id) => kinds.some((k) => k.id === id)) ?? "main";
    const shown = kind === "main" ? sorted.filter((i) => isMain(i) || itemSel.has(i.id) || (item && matesOf(item).has(i.id) && itemSel.has(item.id))) : inKind(kind);
    const goal = [...unit.standardIds, ...unit.targetIds];
    // One page: a sheet for all its days.
    const sheet = (page) => {
      const i = page[0];
      const many = page.length > 1;
      const waiting = page.find((x) => !onTimeline(x));
      const selected = page.some((x) => itemSel.has(x.id));
      const covered = goal.filter((id) => i.standardIds?.includes(id) || i.targetIds?.includes(id)).length;
      const button = h(
        "button",
        {
          type: "button",
          class: `plans-page${selected ? " is-selected" : ""}`,
          "data-id": i.id,
          "aria-pressed": String(selected),
          title: `Click to see it on the right; double-click (or Enter) to open it full page. Drag onto the timeline to ${waiting ? "give it a day" : "repeat it on another day"}.`,
          onclick: (event) => {
            if (event.currentTarget.dataset.dragged) return; // the end of a drag isn't a click
            event.currentTarget.focus({ preventScroll: true });
            // By its sheet, every day of it is chosen.
            if (event.shiftKey) wholePages = new Set(unitItems.map((x) => x.id));
            else if (modKey(event)) wholePages.add(i.id);
            else wholePages = new Set([i.id]);
            itemSel.click(i.id, event);
          },
          ondblclick: () => openPage(i.id),
          onkeydown: (event) => {
            if (event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            wholePages = new Set([i.id]);
            openPage(i.id);
          },
        },
        h("span", { class: `plans-page-when num${onTimeline(i) ? "" : " is-unplaced"}` }, `${many ? `Repeats ${page.length} times` : dayText(i)} · ${typeLabel(i.type).split(" /")[0]}`),
        h("span", { class: "plans-page-name" }, itemName(i), labelMarks(i, labels)),
        !i.setupStep && scoringFor(i).kind === "rubric" ? h("span", { class: "plans-page-when" }, "Rubric ✓") : null,
        goal.length ? h("span", { class: "plans-page-covers num" }, `Covers ${covered} of ${goal.length}`) : null,
        many ? h("span", { class: `plans-page-covers${goal.length ? " is-after" : ""} plans-page-dates num` }, daysText(page)) : null,
      );
      dragSheet(button, waiting ?? i);
      return button;
    };
    // "Days 1, 3, 5–6 · 1 with no day yet"
    const daysText = (group) => {
      const when = group.filter(onTimeline).map((i) => (i.days > 1 ? `${i.startDay}–${i.startDay + i.days - 1}` : String(i.startDay)));
      const waiting = group.length - when.length;
      return [when.length ? `${when.length === 1 && !when[0].includes("–") ? "Day" : "Days"} ${when.join(", ")}` : null, waiting ? `${waiting} with no day yet` : null].filter(Boolean).join(" · ");
    };
    // Same type and title but not identical: one sheet, which unfolds into
    // each version.
    const groupSheet = (group, pages) => {
      const key = viewRepeatKey(group[0]);
      const open = openRepeats.has(key);
      const button = h(
        "button",
        {
          type: "button",
          class: `plans-page is-repeats${groupSel === key || group.some((i) => itemSel.has(i.id)) ? " is-selected" : ""}`,
          "data-id": `repeats-${key}`,
          "aria-expanded": String(open),
          title: `${daysText(group)}. These have the same title but aren’t identical. Click to ${open ? "fold them together" : "see each one"}.`,
          onclick: () => {
            if (open) openRepeats.delete(key);
            else openRepeats.add(key);
            itemSel.only(null, { silent: true });
            checkSel = partSel = null;
            onTimelineSelection(key);
            focusSheet(`repeats-${key}`);
          },
        },
        h("span", { class: "plans-page-when num" }, `${group.length} times, ${pages.length} versions · ${typeLabel(group[0].type).split(" /")[0]}`),
        h("span", { class: "plans-page-name" }, h("span", { "aria-hidden": "true" }, open ? "▾ " : "▸ "), itemName(group[0])),
        h("span", { class: "plans-page-covers plans-page-dates num" }, daysText(group)),
      );
      return [button, open ? pages.map(sheet) : null];
    };
    const sheetsOf = (group) => {
      const pages = groupRepeats(group, pageKey);
      return pages.length > 1 ? groupSheet(group, pages) : sheet(pages[0]);
    };
    const kindRow =
      types.length > 1
        ? h(
            "div",
            { class: "sheet-kinds", role: "group", "aria-label": "Show classwork of type" },
            kinds.map((k) =>
              h(
                "button",
                {
                  type: "button",
                  "data-id": `kind-${k.id}`,
                  "aria-pressed": String(k.id === kind),
                  onclick: () => {
                    sheetKind = k.id;
                    renderSheets(itemsNow());
                    focusSheet(`kind-${k.id}`);
                  },
                },
                `${k.label} `,
                h("span", { class: "num" }, String(groupRepeats(inKind(k.id), viewRepeatKey).length)),
              ),
            ),
          )
        : null;
    const blankHadFocus = blankSheet?.contains(document.activeElement);
    blankSheet.classList.toggle("is-first", !items.length);
    fill(
      sheetsBox,
      kindRow,
      h("div", { class: "plans-pages" }, groupRepeats(shown, viewRepeatKey).map(sheetsOf), blankSheet),
    );
    if (blankHadFocus) blankSheet.querySelector("input")?.focus();
  }

  // A sheet dragged onto the timeline: classwork with no day goes on the
  // day it's dropped on; classwork that has a day is repeated there (an
  // unlinked copy).
  function dragSheet(button, i) {
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return;
      const target = timelineTarget(timelineBox);
      const quick = isQuick(i.type);
      const span = quick ? 1 : i.days ?? 1;
      let day = null;
      ghostDrag(button, event, {
        text: itemName(i),
        onOver: (ev) => {
          day = target.dayAt(ev.clientX, ev.clientY);
          if (day === null) return target.hide();
          target.show(day, span, quick && i.type, onTimeline(i) ? `Repeat · day ${day}` : `Day ${day}`);
        },
        onDrop: () => {
          if (day === null) return;
          const now = currentOf(i.id) ?? i;
          if (onTimeline(now)) repeatItem(i.id, day);
          else moveItem(i.id, { startDay: day, days: span });
        },
        onEnd: () => target.hide(),
      });
    });
  }

  function buildBlankSheet() {
    const input = h("input", { type: "text", id: "new-classwork", autocomplete: "off", "aria-label": "New classwork title", placeholder: "+ New classwork" });
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const words = input.value.trim();
      if (!words) return startSetup();
      input.value = "";
      addNewClasswork(words);
    });
    blankSheet = h(
      "div",
      { class: "plans-page is-blank" },
      h("p", { class: "small plans-first-ask" }, "What’s the first classwork in this folder?"),
      input,
      h("p", { class: "plans-page-when" }, keyed("Type a title, then {key:Enter}")),
    );
  }

  // The folder's materials (a checklist, the one list for all its
  // classwork) and the folder's links.
  function renderMaterials() {
    if (!materialsBox) return;
    const mainBox = h("div", { class: "materials-group" });
    const linksBox = h("div", { class: "materials-group" });
    const saveUnitNow = () => unitSave?.save();
    renderChecklist(mainBox, { id: "u-mat", record: unit, prop: "materials", doneProp: "materialsDone", addLabel: "Add material", sets: true, onChange: saveUnitNow });
    renderChecklist(linksBox, { id: "u-link", record: unit, prop: "links", addLabel: "Add link", emptyText: "No links yet", onChange: saveUnitNow });
    fill(
      materialsBox,
      h("h3", { class: "label" }, "Main materials"),
      mainBox,
      h("h3", { class: "label" }, "Links"),
      linksBox,
    );
  }

  function buildOpenFolder() {
    const record = unit; // save this unit specifically
    unitSave = createAutosave(() => saveUnit({ ...record }));
    timelineBox = h("div", { class: "ftl-box" });
    sheetsBox = h("div", { class: "plans-sheets" });
    materialsBox = h("aside", { class: "plans-materials", "aria-label": "Materials and links" });
    headInfo = h("span", { class: "small muted num" });
    outlineButton = h(
      "button",
      { type: "button", class: "outline-toggle", title: "A rough draft of the folder’s days, above its classwork", onclick: toggleOutline },
      "Outline ",
      keyCaps(keyFor("classwork-outline")),
    );
    buildBlankSheet();
    fill(
      main,
      newPathBox(),
      h(
        "div",
        { class: "plans-folder plans-open" },
        h("span", { class: "plans-folder-tab" }, folderLabel(unit), h("span", { class: "muted" }, " · open")),
        h(
          "div",
          { class: "plans-folder-body" },
          h("div", { class: "plans-open-head" }, h("h1", {}, unitName(unit)), headInfo, unitSave.status, outlineButton),
          timelineBox,
          h("div", { class: "plans-inside" }, sheetsBox, materialsBox),
          // Back out to the cover, always in reach at the bottom.
          h("div", { class: "plans-foot" }, sideHint(), h("button", { type: "button", class: "plans-close-strip", onclick: () => goCover(unit.id) }, "Close folder ", keyCaps(keyFor("classwork-zoom-out")))),
        ),
      ),
    );
    refreshTimeline();
    renderMaterials();
  }

  // Dragged on the timeline: a new first day or length. One Undo step.
  function moveItem(id, { startDay, days: length }) {
    const r = currentOf(id);
    if (!r) return;
    const placing = !onTimeline(r);
    if (r.startDay !== startDay) delete r.row; // its place among the new day's classwork goes back to class order
    r.startDay = startDay;
    r.days = length;
    if (r === item) {
      itemEditor?.syncPosition();
      itemEditor?.refreshDates();
      itemSave.save();
    } else {
      unitItems = unitItems.map((i) => (i.id === r.id ? r : i));
      saveItems([r]);
    }
    if (!itemSel.has(id)) itemSel.only(id);
    else refreshTimeline();
    if (placing) announce(`Put “${itemName(r)}” on day ${startDay}.`);
  }

  // Dragged off the timeline (or Backspace): the classwork stays in the
  // folder with no day, until it's dragged back on (or →).
  function unplaceItems(ids) {
    const records = ids.map(currentOf).filter((r) => r && onTimeline(r));
    if (!records.length) return;
    for (const r of records) {
      delete r.row;
      r.startDay = null;
    }
    const others = records.filter((r) => r !== item);
    if (others.length) {
      unitItems = unitItems.map((i) => others.find((r) => r.id === i.id) ?? i);
      saveItems(others);
    }
    if (item && records.includes(item)) {
      itemEditor?.syncPosition();
      itemEditor?.refreshDates();
      itemSave.save();
    }
    if (!records.every((r) => itemSel.has(r.id))) itemSel.only(records[0].id);
    else refreshTimeline();
    restoreItemFocus();
    const what = records.length === 1 ? `“${itemName(records[0])}”` : `${records.length} classwork`;
    announce(`Took ${what} off the timeline. ${records.length === 1 ? "It stays" : "They stay"} in the folder with no day: drag back onto a day, or press {key:classwork-later}. {key:classwork-delete-item} again deletes.`);
  }

  // → on classwork with no day: the first open day.
  function placeSelected(records) {
    if (records.length > 1) return cantDo("Select just one piece of classwork with no day to put it on the timeline.");
    const r = records[0];
    const others = itemsNow().filter((i) => i.id !== r.id);
    moveItem(r.id, { startDay: nextOpenDay(others, r.type), days: isQuick(r.type) ? 1 : r.days ?? 1 });
    restoreItemFocus();
  }

  // The same classwork on one more day of this folder: one page, with its
  // own grades each day (data/repeats.js).
  async function repeatItem(id, day) {
    const source = currentOf(id);
    if (!source || !unit) return;
    await flushAll();
    const made = await addRepeat(id, day);
    if (!(itemSel.has(id) && isWhole(id))) selectAfterLoad = made.id; // (a page chosen by its sheet stays chosen)
    announce(source.title?.trim() ? `“${itemName(source)}” is on day ${day} too. Changing it changes every day.` : `Repeated on day ${day}. Give it a title first if you want its days to stay together.`);
  }

  // D: the selected classwork on one more day, the first open one.
  function addDay() {
    if (!unit || !["open", "page"].includes(level)) return needOpen();
    if (itemSel.size !== 1) return cantDo(itemSel.size ? "Select just one piece of classwork to repeat it." : "Select classwork first, then repeat it on another day.");
    const id = itemSel.list()[0];
    const one = currentOf(id);
    const taken = new Set(pageOf(id).filter(onTimeline).flatMap((i) => Array.from({ length: i.days ?? 1 }, (_, n) => i.startDay + n)));
    let day = nextOpenDay(itemsNow(), one.type);
    while (taken.has(day)) day++;
    return repeatItem(id, day);
  }

  // One day of a page, on its own (from the list of days).
  function showDay(id) {
    if (level === "page") {
      wholePages.clear();
      if (id === item?.id) return itemEditor?.syncPosition();
      return openPage(id);
    }
    wholePages.clear();
    itemSel.only(id);
  }

  // One day with its own notes and scoring from now on.
  async function makeSeparate() {
    await flushAll();
    item.separate = newId();
    pageMates.set(item, new Set());
    itemSave.save();
    refreshTimeline();
    announce(`${dayText(item)} is separate now: changing it leaves the other days alone.`);
  }
  async function joinAgain() {
    await flushAll();
    delete item.separate;
    itemSave.save();
    findMates();
    refreshTimeline();
    announce(matesOf(item).size ? "Joined with the other days again." : "It isn’t the same as the other days yet. It joins them once its notes, scoring and the rest match.");
  }

  // Days of repeated classwork removed for good (the other days stay).
  // Asks only when a day has grades or scans.
  async function removeDays(ids) {
    await flushAll();
    const name = itemName(currentOf(ids[0]));
    const what = ids.length === 1 ? dayText(currentOf(ids[0])).replace("No day yet", "The one with no day") : `${ids.length} days`;
    const graded = await withStudentWork(ids);
    if (graded.length) {
      const ok = await confirmAction({
        title: `Remove ${what.toLowerCase()} of “${name}”?`,
        message: [`${ids.length === 1 ? "It has" : `${graded.length} of them have`} student work: its grades and scans go too. The other days stay.`, KEPT],
        confirmLabel: "Remove",
      });
      if (!ok) return;
    }
    // The page stays open on one of its other days.
    const next = item && ids.includes(item.id) ? pageOf(item.id).find((i) => !ids.includes(i.id))?.id ?? null : null;
    if (next) {
      wholePages = new Set([next]);
      if (level === "page") await openPage(next);
      else selectAfterLoad = next;
    }
    await deleteItems(ids);
    announce(`Removed ${what.toLowerCase()} of “${name}”. The other days stay. {key:undo} brings it back.`);
  }

  // Off the timeline: ⌫, or dragged off. A day of repeated classwork is
  // removed (nothing waits in the folder); all its days are deleted, after
  // asking; other classwork stays in the folder with no day.
  function takeOff(ids) {
    const repeated = ids.filter((id) => pageOf(id).length > 1);
    const rest = ids.filter((id) => !repeated.includes(id));
    if (rest.length) unplaceItems(rest);
    if (!repeated.length) return;
    const every = repeated.some((id) => pageOf(id).every((i) => repeated.includes(i.id)));
    return every ? removeItems(repeated) : removeDays(repeated);
  }

  // ── Learning goals: standards → objectives → targets ──
  // Beside each target, its newest class check (any class): "60% · Dec 9",
  // the share of hands that said Got it.
  function checkFor(targetId) {
    const found = latestOnTarget(checksForFolder(classChecks, unit, allItems), targetId);
    if (!found || found.percent === null) return null;
    const { percent, check } = found;
    return {
      text: `${Math.round(percent)}% · ${formatShort(check.date)}`,
      title: `Got it ${Math.round(percent)}% in the last class check: ${classText(check.classId)}, ${formatShort(check.date)} (more in Data)`,
    };
  }

  // Opens the Translations window; only there once a language is chosen.
  const translateButton = (id, options) =>
    languages.length ? h("button", { type: "button", id, class: "small-button", onclick: () => view.translate(options) }, "Translations… ", keyCaps(keyFor("classwork-translate"))) : null;

  // ── The folder's windows: Overview, Learning goals and Vocabulary ──
  // They open from the cover, or by key anywhere in the folder.
  let redrawUnitFields = null; // redraws the tree after a background refresh
  async function inFolderWindow(open) {
    // One just closed may still be saving: open this one right after.
    while (folderWindow) await folderWindow.closed;
    if (!unit || !main.isConnected) return;
    const record = unit;
    unitSave ??= createAutosave(() => saveUnit({ ...record })); // a classwork's full page has none
    let nowClosed;
    folderWindow = { autosave: unitSave, flush: flushAll, closed: new Promise((resolve) => (nowClosed = resolve)) };
    const before = JSON.stringify(record);
    const openedFrom = document.activeElement?.id;
    try {
      await open(folderWindow);
    } finally {
      folderWindow = null;
      goalsTreeNow = null;
      redrawUnitFields = null;
      nowClosed();
    }
    if (!main.isConnected || unit !== record) return;
    if (cover) cover.refresh();
    else if (!sideBox.hidden) renderSide();
    // The words clicked to open it may have been drawn again.
    if (openedFrom && document.activeElement === document.body) document.getElementById(openedFrom)?.focus({ preventScroll: true });
    if (cover) return;
    if (JSON.stringify(record) !== before) {
      rebuildNext = true; // the open folder's panels list its goals
      refresh();
    }
  }
  const openGrasps = (start) => inFolderWindow((control) => openGraspsWindow({ unit, name: unitName(unit), autosave: control.autosave, control, start }));
  const openVocabulary = () =>
    inFolderWindow((control) =>
      openVocabularyWindow({
        unit,
        name: unitName(unit),
        translate: translateButton("u-translate-words", { vocabulary: true }),
        print: async () => {
          await flushAll();
          if (!writtenWords(unit).length) return cantDo("Add a word first, then print it or make a slide.");
          return openVocabularyPrint({ unit, name: unitName(unit) });
        },
        control,
      }),
    );
  const openFamily = () =>
    inFolderWindow((control) =>
      openFamilySlip({ unit, name: unitName(unit), getTargets: () => targets, control, translate: languages.length ? (rows) => view.translate({ family: rows }) : null }),
    );
  const openReplies = () => inFolderWindow((control) => openFamilyReplies({ unit, name: unitName(unit), control }));
  // After Undo, the window's folder is filled in again from the saved one,
  // staying the same object (its boxes write to it).
  function refillUnit(saved) {
    const grasps = unit.grasps;
    for (const key of Object.keys(grasps)) delete grasps[key];
    Object.assign(grasps, saved.grasps);
    for (const key of Object.keys(unit)) delete unit[key];
    return Object.assign(unit, saved, { grasps });
  }
  const openGoals = (options = {}) =>
    inFolderWindow((control) => {
      const tree = goalsTree({ unit, standards, packs, targets, autosave: control.autosave, checkFor });
      goalsTreeNow = tree;
      redrawUnitFields = tree.render;
      return openGoalsWindow({ name: unitName(unit), tree, buttons: translateButton("u-translate", { folder: true }), control, ...options });
    });

  const openItem = () => item;

  function buildMain() {
    const from = builtLevel;
    builtUnitId = unit?.id ?? null;
    builtItemId = unit && level !== "page" ? null : item?.id ?? null;
    builtLevel = level;
    timelineBox = null;
    checkSel = partSel = naming = null;
    sheetsBox = null;
    materialsBox = null;
    headInfo = null;
    shelfGrid = null;
    cover = null;
    pathBox = null;
    unitSave = null;
    // The old item's editor goes with the old main view (otherwise it would
    // try to redraw its dates for an item that's no longer open).
    itemEditor = null;
    itemSave?.flush(); // any typing in it is saved first
    itemSave = null;
    keepSheetChoices();
    if (unit && level === "cover") {
      buildCover();
    } else if (unit && level === "page" && item) {
      itemEditor = buildItemEditor("page");
      fill(main, newPathBox(), itemEditor.element, h("div", { class: "plans-foot" }, sideHint()));
    } else if (unit) {
      buildOpenFolder();
    } else if (item) {
      itemEditor = buildItemEditor("standalone");
      fill(main, newPathBox(), itemEditor.element);
    } else {
      buildShelf();
    }
    renderPath();
    animateZoom(from, level);
    if (focusWhenBuilt) {
      const id = focusWhenBuilt;
      focusWhenBuilt = null;
      queueMicrotask(() => {
        const el = document.getElementById(id);
        el?.focus();
        el?.scrollIntoView?.({ block: "nearest" });
      });
    }
  }

  // ── Selecting ──────────────────────────
  // A folder's cover (from the list, the shelf, or a copy's "Copy of" link).
  const openUnit = (id) => goCover(id);

  // Open a unit with one of its classwork selected (from a folder).
  async function openUnitAt(unitId, itemId) {
    await flushAll();
    // Classwork in the unit that's already open: select it on the timeline
    // right away (reloading the same unit keeps its current selection).
    if (unit?.id === unitId && level === "open" && unitItems.some((i) => i.id === itemId)) return itemSel.only(itemId);
    await setSetting(SELECTION, { unitId, itemId, level: "open" });
  }

  async function openStandalone(id) {
    await flushAll();
    await setSetting(SELECTION, { unitId: null, itemId: id, level: "open" });
  }

  // Open one timeline item's editor (or none).
  function openItemEditor(id) {
    // Keep the list up to date with the item being left, so coming back
    // to it shows its latest values even before the save has finished.
    if (item?.unitId) unitItems = itemsNow().map((i) => (i === item ? { ...item } : i));
    itemSave?.flush(); // finishes in the background; switching happens now
    item = id ? { ...(unitItems.find((i) => i.id === id) ?? {}) } : null;
    if (item && !item.id) item = null;
    itemEditor = item ? buildItemEditor("panel") : null;
    if (!item) itemSave = null;
    if (focusWhenBuilt && item) {
      const fieldId = focusWhenBuilt;
      focusWhenBuilt = null;
      queueMicrotask(() => document.getElementById(fieldId)?.focus());
    }
  }

  function onTimelineSelection(group = null) {
    groupSel = group; // (null for every other selection)
    if (itemSel.size) checkSel = partSel = null;
    const ids = itemSel.list();
    const id = ids.length === 1 ? ids[0] : null;
    if (id !== (item?.id ?? null)) openItemEditor(id);
    refreshTimeline();
    renderMaterials();
    renderLeft();
    renderRight();
    remember();
  }

  // ── Actions ────────────────────────────
  // Enter again, with nothing typed: on to the new classwork's setup
  // questions in the right panel (once it's loaded, if it was only just added).
  let adding = false;
  let setupWhenLoaded = false;
  function startSetup() {
    if (adding || selectAfterLoad) {
      setupWhenLoaded = true;
      return;
    }
    if (!itemEditor?.focusSetup) return cantDo("Type a title for the new classwork first, then press {key:Enter}.");
    if (!itemEditor.element.offsetParent) return cantDo("Show the right panel first (the arrow at the right edge) to set up the new classwork.");
    announce(""); // its "Type the next title…" is done
    itemEditor.focusSetup();
  }

  // I: the blank "+ New classwork" sheet, ready for a title. On the cover,
  // the folder opens first.
  function addItem() {
    if (unit && level === "cover") {
      focusWhenBuilt = "new-classwork";
      return goOpen(unit.id);
    }
    if (unit && level === "page") return cantDo("Press {key:classwork-zoom-out} to go back to the open folder, then {key:classwork-add-item} for new classwork.");
    if (!needOpen()) return;
    if (selectedPart()) return classworkFromPart();
    const input = blankSheet?.querySelector("input");
    input?.scrollIntoView({ block: "nearest" });
    input?.focus();
  }

  // Typed on the blank sheet: new classwork on the first open day (gaps
  // first). Drag it off the timeline if it has no day yet.
  async function addNewClasswork(title, { startDay = nextOpenDay(itemsNow()), days: length = 1, notes = "" } = {}) {
    if (!unit) return;
    await itemSave?.flush();
    adding = true;
    const created = await createItem({ unitId: unit.id, startDay, days: length, title, notes, setupStep: "type" });
    selectAfterLoad = created.id;
    adding = false;
    const on = length > 1 ? `days ${startDay} to ${startDay + length - 1}` : `day ${startDay}`;
    announce(length > 1 || !blankSheet?.contains(document.activeElement) ? `Added “${itemName(created)}” on ${on}. Set it up on the right.` : `Added “${title}” on ${on}. Type the next title, or press {key:Enter} to set this one up.`);
  }

  // Shift+I: a copy of classwork you already have (not in a folder, or in
  // another folder), found by search and filters, on the first open day.
  async function addExisting() {
    if (unit && level === "cover") return cantDo("Open the folder first: click its classwork sticking out of the cover.");
    if (!needOpen()) return;
    const others = allItems.filter((i) => i.unitId !== unit.id);
    if (!others.length) return cantDo("There’s no other classwork to copy yet. Type a title on the blank sheet ({key:classwork-add-item}) to make new classwork.");
    const unitTitle = (id) => unitName(units.find((u) => u.id === id) ?? {});
    const sorted = [...others].sort((a, b) => (a.unitId ? 1 : 0) - (b.unitId ? 1 : 0) || unitTitle(a.unitId).localeCompare(unitTitle(b.unitId)) || (a.startDay ?? Infinity) - (b.startDay ?? Infinity));
    // Which classwork each shelf holds (on it, or in a folder on it).
    const fields = ruleFields(ruleCtx());
    const all = things();
    const shelves = sources().filter((x) => x.id !== EVERYTHING.id);
    const onShelf = new Map(shelves.map((x) => [x.id, new Set(contentsOf(x, all, fields).map((t) => t.record.id))]));
    const picked = await openPickDialog({
      title: `Add existing classwork to ${unitName(unit)}`,
      intro: "Each one you tick is copied onto the folder’s first open day. Copies are separate: changing one leaves the original alone.",
      items: sorted.map((i) => ({
        id: i.id,
        label: itemName(i),
        detail: i.unitId && onTimeline(i) ? `${typeLabel(i.type)} · day ${i.startDay}` : typeLabel(i.type),
        group: i.unitId ? unitTitle(i.unitId) : "Not in a folder",
        searchText: `${itemName(i)} ${typeLabel(i.type)} ${i.unitId ? unitTitle(i.unitId) : "no folder"}`,
        type: i.type,
        grade: i.unitId ? units.find((u) => u.id === i.unitId)?.grade : i.grade,
        record: i,
      })),
      filters: [
        { label: "Type", value: "", options: [{ value: "", label: "Any type" }, ...ITEM_TYPES.map((t) => ({ value: t.id, label: t.label }))], test: (it, value) => !value || it.type === value },
        { label: "Grade", value: "", options: [{ value: "", label: "Any grade" }, ...GRADES.map((g) => ({ value: g.id, label: g.label }))], test: (it, value) => !value || it.grade === value },
        shelves.length > 1
          ? {
              label: "Shelf",
              value: "",
              options: [{ value: "", label: "Any shelf" }, ...shelves.map((x) => ({ value: x.id, label: x.name }))],
              test: (it, value) => !value || onShelf.get(value)?.has(it.id) || onShelf.get(value)?.has(it.record.unitId),
            }
          : null,
      ].filter(Boolean),
      searchPlaceholder: "Search classwork",
    });
    if (!picked?.length) return;
    await copyOntoTimeline(picked, nextOpenDay(itemsNow()));
  }

  async function duplicateSelected() {
    await itemSave?.flush();
    const copy = await duplicateItem(item);
    selectAfterLoad = copy.id;
    await setSetting(SELECTION, { unitId: unit?.id ?? null, itemId: copy.id, level: level === "page" ? "page" : "open" });
    announce("Duplicated. You’re now editing the copy.");
  }

  // ── Color labels ───────────────────────
  // L, then a number: put that label on the selected classwork (or take it
  // off, if all of it has it already).
  function labelTargets() {
    if (unit && itemSel.size) return allDays(itemSel.list());
    if (listSel.size > 1) return listSel.list().filter((id) => kindOf.get(id) === "item");
    if (!unit && item) return [item.id];
    return [];
  }

  function armLabel() {
    if (!labels.length) return cantDo("No color labels yet. Add them in Setup → Color labels.");
    if (!labelTargets().length) {
      return cantDo(unit ? "Select classwork on the timeline first. Color labels go on classwork, not on folders." : "Select classwork first.");
    }
    announce(`Color label:\u2003${numberedChoices(labels)}`);
    waitForDigit((n) => {
      const label = labels[n - 1];
      if (!label) return cantDo(`There’s no color label ${n}. They’re numbered 1–${labels.length} (Setup → Color labels).`);
      applyLabel(label, labelTargets());
    });
  }

  async function applyLabel(label, ids) {
    if (!ids.length) return;
    await flushAll(); // save typing first, so the open item's edits aren't lost
    const on = await toggleLabel(ids, label.id);
    // The open item is edited in place: keep its copy in step.
    if (item && ids.includes(item.id)) {
      const rest = (item.labels ?? []).filter((x) => x !== label.id);
      item.labels = on ? [...rest, label.id] : rest;
      itemEditor?.renderLabels();
    }
    const what = ids.length === 1 || (unit && pageOf(ids[0]).length === ids.length) ? itemName(item?.id === ids[0] ? item : allItems.find((i) => i.id === ids[0]) ?? {}) : `${ids.length} items`;
    announce(on ? `${what}: ${label.name}.` : `${what}: no longer “${label.name}”.`);
  }

  // Delete one or several items, with one confirmation.
  async function removeItems(ids) {
    if (!ids.length) return;
    const one = ids.length === 1 ? (item?.id === ids[0] ? item : unitItems.find((i) => i.id === ids[0])) : null;
    // All the days of one title, however many versions.
    const days = !one && unit && new Set(ids.map((id) => viewRepeatKey(currentOf(id)))).size === 1;
    const name = one ? itemName(one) : days ? `${itemName(currentOf(ids[0]))} and all ${ids.length} days` : `${ids.length} items`;
    const ok = await confirmAction({
      title: `Delete ${name}?`,
      message: [`This removes ${one ? "it" : "them"} from the ${unit ? "folder." : "classwork list."}`, KEPT],
      confirmLabel: "Delete",
    });
    if (!ok) return;
    if (item && ids.includes(item.id)) {
      item = null;
      itemSave = null;
      itemEditor = null;
    }
    await deleteItems(ids);
    itemSel.only(null, { silent: true });
    await setSetting(SELECTION, { unitId: unit?.id ?? null, itemId: null });
    announce(`Deleted ${name}.`);
  }

  // On a copy: what it was based on (a link to open it). On a master:
  // its copies for other grades.
  function copyNote(u) {
    const open = (other) => h("button", { type: "button", class: "link-button", onclick: () => openUnit(other.id) }, `${unitName(other)} (${gradeText(other, bands)})`);
    const master = masterOf(u, units);
    if (master) return h("p", { class: "muted small unit-copy-note" }, "Copy of ", open(master), ". Changing it won’t change the original.");
    const copies = copiesOf(u, units);
    if (!copies.length) return null;
    return h("p", { class: "muted small unit-copy-note" }, "Reused for other grades: ", copies.flatMap((c, i) => [i ? ", " : null, open(c)]), ".");
  }

  // A copy of the open unit and its classwork for another grade. The copy
  // opens, ready to edit; it remembers what it was based on.
  async function reuseTheUnit() {
    if (!unit) return cantDo(NO_UNIT_TO_REUSE);
    await flushAll();
    const source = unit;
    const values = await openFormDialog({
      title: `Reuse ${unitName(source)} for another grade`,
      intro: `This copies the folder and its classwork. Edit the copy for the new grade: its standards, objectives and ${words().shorts} are its own. The original stays as it is.`,
      fields: [{
        name: "grade",
        label: "Grade level",
        type: "select",
        required: true,
        value: "",
        options: [{ value: "", label: "Choose a grade level" }, ...GRADES.filter((g) => g.id !== source.grade || source.gradeTo).map((g) => ({ value: g.id, label: g.label }))],
      }],
      submitLabel: "Make the copy",
      validate: (v) => (v.grade ? null : "Choose a grade level."),
    });
    if (!values) return;
    const copy = await reuseUnit(source, { grade: values.grade });
    await setSetting(SELECTION, { unitId: copy.id, itemId: null });
    announce(`Made a ${gradeText(copy, bands)} copy. You’re editing it now.`);
  }

  async function duplicateTheUnit() {
    await flushAll();
    const copy = await duplicateUnit(unit);
    await setSetting(SELECTION, { unitId: copy.id, itemId: null });
    announce("Duplicated the folder and its classwork. You’re now editing the copy.");
  }

  async function removeUnit() {
    const ok = await confirmAction({
      title: `Delete ${unitName(unit)}?`,
      message: [`This deletes the folder and its ${unitItems.length} classwork ${unitItems.length === 1 ? "item" : "items"}. ${words().Many} stay in your library.`, KEPT],
      confirmLabel: "Delete folder",
    });
    if (!ok) return;
    const name = unitName(unit);
    const id = unit.id;
    unit = null;
    item = null;
    unitSave = null;
    itemSave = null;
    await deleteUnit(id);
    await setSetting(SELECTION, null);
    announce(`Deleted ${name}.`);
  }

  // Keyboard: move through timeline items (Shift grows the selection).
  function stepItem(direction, extend = false) {
    if (!needOpen()) return;
    // On the outline, or with no classwork yet: from part to part.
    const parts = outlineOn ? outlineOf(unit) : [];
    if (parts.length && (partSel || !unitItems.length)) {
      if (extend) return cantDo("Outline parts are selected one at a time.");
      const at = parts.findIndex((p) => p.id === partSel);
      return selectPart(parts[Math.max(0, Math.min(parts.length - 1, at + direction))].id);
    }
    if (!unitItems.length) return cantDo("This folder has no classwork yet. Press {key:classwork-add-item} to add some.");
    wholePages.clear();
    itemSel.step(direction, extend);
    restoreItemFocus();
  }

  // The selected classwork's bar or square, or its sheet when it has no day.
  function restoreItemFocus() {
    restoreFocus(timelineBox, itemSel);
    if (!timelineBox?.contains(document.activeElement)) restoreFocus(sheetsBox, itemSel);
  }

  // Move or resize every selected item. A group moving earlier stops
  // when its first item reaches day 1, so the items keep their spacing.
  function nudge({ start = 0, length = 0 }) {
    const ids = selectedDays();
    if (!needOpen()) return;
    if (checkSel) return length ? cantDo("A class check is always on one day.") : moveCheck(checkSel, checkSel + start);
    const part = selectedPart();
    if (part) return changePart(part.id, { start: part.start + start, days: part.days + length });
    if (!ids.length) return cantDo("Select classwork on the timeline first (↑ ↓).");
    const records = ids.map(currentOf).filter(Boolean);
    if (records.some((r) => !onTimeline(r))) {
      if (start > 0 && !length && records.every((r) => !onTimeline(r))) return placeSelected(records);
      return cantDo("Not on the timeline yet. {key:classwork-later} puts it on the first open day, or drag it onto a day.");
    }
    if (start < 0 && records.some((r) => r.startDay + start < 1)) return cantDo("Already on day 1.");
    if (length && records.every((r) => isQuick(r.type))) return cantDo(records.every((r) => r.type === "routine") ? "Routines are always one day long." : "Quick checks are always one day long.");
    if (length < 0 && records.every((r) => r.days <= 1)) return cantDo("Already one day long.");
    for (const r of records) {
      if (start) delete r.row; // its place among the new day's classwork goes back to class order
      r.startDay += start;
      r.days = isQuick(r.type) ? 1 : Math.max(1, r.days + length);
    }
    if (records.length === 1 && item && records[0] === item) {
      itemEditor?.syncPosition();
      itemEditor?.refreshDates();
      itemSave.changed();
    } else {
      unitItems = unitItems.map((i) => records.find((r) => r.id === i.id) ?? i);
      saveItems(records.filter((r) => r !== item));
      if (item && records.includes(item)) itemSave.changed();
    }
    refreshTimeline();
    restoreItemFocus();
  }

  // Change the order of classwork that starts on the same day, by dragging
  // a row up or down or with Alt+↑/↓. The day's whole order is saved
  // (item.row on each), in one Undo step.
  const currentOf = (id) => (item?.id === id ? item : itemsNow().find((i) => i.id === id));
  // Classwork starting on a day in the same timeline row as `like`: main
  // classwork with main classwork, do-nows with do-nows, and so on for
  // routines and exit tickets (they have their own rows).
  const sameRow = (a, b) => (isQuick(a.type) || isQuick(b.type) ? a.type === b.type : true);
  const sameDayRows = (day, like) => unitItems.map((i) => currentOf(i.id)).filter((i) => i.startDay === day && sameRow(i, like)).sort(timelineOrder);
  function setRowOrder(rows) {
    rows.forEach((r, i) => (r.row = i));
    unitItems = unitItems.map((i) => rows.find((r) => r.id === i.id) ?? currentOf(i.id)).sort(timelineOrder);
    saveItems(rows.map((r) => ({ ...r })));
    refreshTimeline();
    restoreItemFocus();
  }
  function placeRow(id, targetId, after) {
    const moving = currentOf(id);
    const target = currentOf(targetId);
    if (!moving || !target || moving === target) return;
    const day = moving.startDay;
    if (!onTimeline(moving) || target.startDay !== day || !sameRow(moving, target)) {
      return cantDo(`Dragging up or down changes the order of classwork that starts on the same day. “${itemName(moving)}” starts on day ${day}; {key:classwork-earlier} and {key:classwork-later} move it to another day.`);
    }
    const rows = sameDayRows(day, moving).filter((r) => r !== moving);
    rows.splice(rows.indexOf(target) + (after ? 1 : 0), 0, moving);
    setRowOrder(rows);
  }
  function moveRow(direction) {
    if (!needOpen()) return;
    const ids = itemSel.list();
    if (!ids.length) return cantDo("Select classwork on the timeline first ({key:classwork-prev-item} {key:classwork-next-item}).");
    if (ids.length > 1) return cantDo("Select just one piece of classwork to move it up or down.");
    const moving = currentOf(ids[0]);
    if (!onTimeline(moving)) return cantDo("Not on the timeline yet, so there’s no day to change its order on. {key:classwork-later} puts it on the first open day.");
    const day = moving.startDay;
    const rows = sameDayRows(day, moving);
    const from = rows.indexOf(moving);
    const to = from + direction;
    if (rows.length === 1) return cantDo(`Nothing else starts on day ${day}. Up and down change the order of classwork that starts on the same day.`);
    if (to < 0 || to >= rows.length) return cantDo(`Already ${direction < 0 ? "first" : "last"} of the classwork starting on day ${day}.`);
    rows.splice(from, 1);
    rows.splice(to, 0, moving);
    setRowOrder(rows);
  }

  // ── Loading ────────────────────────────
  let loading = null;
  let again = false;
  function refresh() {
    if (loading) {
      again = true;
      return loading;
    }
    loading = (async () => {
      do {
        again = false;
        await load();
      } while (again);
      loading = null;
    })();
    return loading;
  }

  let rebuildNext = false; // set by Undo: rebuild editors from the restored data

  async function load() {
    // Decide at the start: a load already under way when Undo happened has
    // old data, so only a load that starts afterwards may rebuild.
    const forceRebuild = rebuildNext;
    rebuildNext = false;
    let freshTargets;
    let savedSource;
    [units, standalone, standards, packs, freshTargets, classes, schedule, placements, folders, allItems, savedSource, labels, bands, classChecks, categories, trash, languages] = await Promise.all([
      listUnits(),
      listItems(null),
      listStandards(),
      listPacks(),
      listTargets(),
      listClasses(),
      loadSchedule(),
      listPlacements(),
      listFolders(),
      listAllItems(),
      getSetting("classworkFolder"),
      listLabels(),
      listBands(),
      listClassChecks(),
      loadCategories(),
      listTrash(),
      listLanguages(),
    ]);
    // The remembered view or folder, on first opening only (later loads
    // might read it before a new choice is saved). A deleted folder: none.
    if (!sourceRestored) {
      sourceRestored = true;
      if (savedSource && sources().some((x) => x.id === savedSource)) sourceId = savedSource;
    } else if (sourceId && !sources().some((x) => x.id === sourceId)) sourceId = null;
    // Update the target list in place, so fields drawn earlier see new targets.
    targets.splice(0, targets.length, ...freshTargets);
    // Where you were last: the shelf, a folder's cover, or an open folder
    // or classwork. If it's gone: the shelf.
    const wanted = (await getSetting(SELECTION)) ?? {};
    const onShelf = wanted.level === "shelf";
    const nextUnit = !onShelf && wanted.unitId ? units.find((u) => u.id === wanted.unitId) ?? null : null;
    const nextItem = !onShelf && !wanted.unitId && wanted.itemId ? standalone.find((i) => i.id === wanted.itemId) ?? null : null;
    unitItems = nextUnit ? await listItems(nextUnit.id) : [];
    // A classwork full page, if that classwork is still in the folder.
    const pageItem = nextUnit && wanted.level === "page" ? unitItems.find((i) => i.id === wanted.itemId) ?? null : null;
    // ("goals" was a page of its own until 2026-12-26; it's on the cover now.)
    const nextLevel = nextUnit ? (["cover", "goals"].includes(wanted.level) ? "cover" : pageItem ? "page" : "open") : nextItem ? "open" : "shelf";

    const mainChanged =
      forceRebuild ||
      nextLevel !== builtLevel ||
      (nextUnit?.id ?? null) !== builtUnitId ||
      (!nextUnit && (nextItem?.id ?? null) !== builtItemId) ||
      (nextLevel === "page" && pageItem.id !== builtItemId);
    if (mainChanged) {
      level = nextLevel;
      const inWindow = Boolean(folderWindow) && unit?.id === nextUnit?.id;
      if (folderWindow && !inWindow) folderWindow.close();
      unit = inWindow ? refillUnit(nextUnit) : nextUnit ? { ...nextUnit } : null;
      item = nextItem ? { ...nextItem } : pageItem ? { ...pageItem } : null;
      itemSel.only(pageItem?.id ?? null, { silent: true }); // a new unit starts with nothing selected
      buildMain();
      if (inWindow) folderWindow.reload();
    }
    // Keep the left list's selection on what's open (unless several are selected).
    // (On the shelf, the list keeps its own selection: goShelf set it.)
    if (listSel.size <= 1 && level !== "shelf") listSel.only(unit?.id ?? item?.id ?? null, { silent: true });

    // Which timeline item is selected (inside an open folder).
    if (unit && level === "open") {
      // The page owns the selection while it's open. The remembered item
      // is used only when the unit is first shown (e.g. reopening the app),
      // and an item just added or copied is opened once it has loaded.
      itemSel.prune();
      // Days added, removed or changed elsewhere (not in the middle of typing).
      if (item && !(itemEditor?.element.contains(document.activeElement) && document.activeElement.matches("input, textarea"))) findMates();
      const openId = mainChanged ? wanted.itemId : selectAfterLoad;
      const toOpen = openId ? unitItems.find((i) => i.id === openId) : null;
      if (toOpen) {
        selectAfterLoad = null;
        checkSel = partSel = null;
        itemSel.only(toOpen.id, { silent: true });
        openItemEditor(toOpen.id);
      } else if (item && !unitItems.some((i) => i.id === item.id)) {
        openItemEditor(null); // the open item was deleted
      }
      refreshTimeline();
      renderMaterials();
    }
    if (!mainChanged) redrawUnitFields?.(); // e.g. a target just added
    cover?.refresh(); // e.g. just scheduled, or put on a shelf
    itemEditor?.refreshDates(); // e.g. just scheduled or shifted
    renderLeft();
    renderRight();
    if (setupWhenLoaded && !adding && !selectAfterLoad) {
      setupWhenLoaded = false;
      startSetup();
    }
  }

  whileConnected(main, "datachange", refresh);
  whileConnected(main, "settingschange", refresh);
  whileConnected(main, "visibilitychange", () => document.visibilityState === "hidden" && flushAll());
  // Undo: first save anything still being typed (so it's its own step),
  // and afterwards rebuild the editors from the restored data.
  const stopBeforeUndo = beforeUndo(() => (main.isConnected ? flushAll() : stopBeforeUndo()));
  whileConnected(main, "undoapplied", () => {
    rebuildNext = true; // the next load (which starts after the undo) rebuilds
    refresh();
  });
  // A guide saved straight to the records: rebuild the editors from them.
  whileConnected(main, "recordsreplaced", () => {
    rebuildNext = true;
    refresh();
  });
  // Edit all at once…: every field of the classwork at once, in the
  // guide's big window. Saves what's typed in the side panel first.
  async function editLarge(id) {
    await flushAll();
    await openItemGuide(id, { allAtOnce: true });
  }

  const onPageHide = () => (main.isConnected ? flushAll() : window.removeEventListener("pagehide", onPageHide));
  window.addEventListener("pagehide", onPageHide);

  return {
    leftPanel,
    main,
    refresh,
    flushAll,
    async newUnit() {
      await flushAll();
      await startNewUnit(currentSource().kind === "folder" ? sourceId : null);
    },
    async newStandalone() {
      await flushAll();
      await startNewStandalone();
    },
    addItem,
    addExisting: () => addExisting(),
    addObjective: () => {
      if (unit) return openGoals({ add: true });
      return cantDo(item ? "Objectives belong to folders; this classwork isn’t in one. Open a folder first." : "Go to a folder’s cover first (click the folder on the shelf), or press {key:classwork-new-unit} to make one.");
    },
    stepItem,
    nudge,
    addDay,
    moveRow,
    toggleOutline,
    addPart,
    // ⌫ outside the lists (which handle it themselves): the highlighted
    // classwork on the timeline, wherever the focus is (after a guide
    // closes, the new classwork is highlighted but the focus isn't on it);
    // with none highlighted, the open unit (or the open standalone
    // classwork). Each asks first.
    removeSelected: () => {
      const inRightPanel = Boolean(document.activeElement?.closest("#right-panel-body"));
      if (level === "shelf" && listSel.size && !isUserFolder(currentSource())) return removeListThings(listSel.list());
      if (unit && level === "open" && checkSel) return removeCheck(checkSel);
      if (unit && level === "open" && groupSel && groupDays().length) return removeItems(groupDays().map((i) => i.id));
      if (unit && level === "open" && selectedPart()) return removePart();
      // In an open folder: classwork on the timeline comes off it (it stays
      // in the folder); classwork with no day is deleted, after asking.
      if (unit && itemSel.size) {
        const chosen = selectedDays();
        // Repeated classwork: just that day, or all of them from its sheet.
        if (chosen.some((id) => pageOf(id).length > 1)) return takeOff(chosen);
        const placed = chosen.filter((id) => onTimeline(currentOf(id) ?? {}));
        if (level === "open" && placed.length) return unplaceItems(placed);
        return removeItems(itemSel.list());
      }
      // A folder is selected (and nothing in its list): delete the folder.
      // It asks first; the units and classwork in it stay.
      if (isUserFolder(currentSource()) && folderActive && !inRightPanel && !lists.contains(document.activeElement)) return removeFolder(currentSource());
      if (unit) return removeUnit();
      if (item) return removeItems([item.id]);
      return cantDo("Select a folder or classwork first.");
    },
    zoomOut,
    goalsPage: () => {
      if (!unit) return cantDo(item ? "Learning goals belong to folders; this classwork isn’t in one." : "Go to a folder’s cover first (click the folder on the shelf).");
      return openGoals();
    },
    // Shift+O: the folder's Overview, in its window.
    grasps: () => {
      if (!unit) return cantDo(item ? "Only folders have an overview; this classwork isn’t in one." : "Go to a folder’s cover first (click the folder on the shelf).");
      return openGrasps();
    },
    // Shift+V: the folder's vocabulary, in its window.
    vocabulary: () => {
      if (!unit) return cantDo(item ? "Vocabulary belongs to folders; this classwork isn’t in one." : "Go to a folder’s cover first (click the folder on the shelf).");
      return openVocabulary();
    },
    reuseUnit: () => reuseTheUnit(),
    editScoring: () => (itemEditor ? itemEditor.editScoring() : cantDo("Open a classwork item first (click it on the timeline or in the list).")),
    // B: the quiz's blueprint, in its own window.
    blueprint: () => {
      if (!item) return cantDo("Open an assessment first, then plan its blueprint.");
      if (!hasBlueprint(item)) return cantDo("Blueprints are for assessments. Change this classwork’s type to Assessment first.");
      return itemEditor?.editBlueprint();
    },
    // Q: the quiz's questions, in their own window.
    questions: () => {
      if (!item) return cantDo("Open an assessment first, then write its questions.");
      if (!hasBlueprint(item)) return cantDo("Questions are for assessments. Change this classwork’s type to Assessment first.");
      return itemEditor?.editQuestions();
    },
    schedule: () => (unit ? scheduleUnitFlow() : item ? scheduleStandaloneFlow() : cantDo("Go to a folder’s cover or open classwork first.")),
    // Shift+P: one sheet (two slips) of each selected do-now, exit ticket or
    // Feedback. On a folder's cover: its learning goals on one landscape page.
    printSlips: async () => {
      await flushAll(); // print what was just typed
      if (unit && level === "cover") {
        const goals = goalsFor(unit, { standards, targets });
        if (!hasGoals(goals)) return cantDo(`${unitName(unit)} has no standards, objectives or ${words().many} yet. Add them on its cover first.`);
        const tr = await askPrintLanguage("Print learning goals", unitRows(unit, targets));
        return tr && printGoals(goals, tr);
      }
      // The open classwork's editor holds the newest copy of it.
      const latest = (id) => (item?.id === id ? item : unitItems.find((i) => i.id === id));
      const picked = unit && itemSel.size ? itemSel.list().map(latest).filter(Boolean) : item ? [item] : [];
      const slips = picked.filter((i) => SLIP_TYPES.includes(i.type));
      // A quiz or test: its student copy and answer key.
      const quiz = picked.find(hasBlueprint);
      if (!slips.length && quiz) return openQuizPrint(quiz);
      if (!slips.length)
        return cantDo(picked.length ? "Printing is for do-nows, exit tickets, Feedback and assessments. Select one on the timeline first." : "Select a do-now, exit ticket, Feedback or assessment first (click it on the timeline or in the list).");
      const tr = await askPrintLanguage("Print slips", slips.flatMap((i) => [...itemRows(i, targets), ...slipWordRows(i, unit)]));
      if (tr) printSlips(slips.map((i) => slipFor(i, targets, unit)), tr);
    },
    // Shift+F: the folder's slip to send home, in its window.
    family: () => {
      if (!unit) return cantDo(item ? "Family slips belong to folders; this classwork isn’t in one." : "Go to a folder’s cover first (click the folder on the shelf).");
      return openFamily();
    },
    // R: check in the slips families sent back.
    replies: () => {
      if (!unit) return cantDo(item ? "Family slips belong to folders; this classwork isn’t in one." : "Go to a folder’s cover first (click the folder on the shelf).");
      return openReplies();
    },
    // Shift+L: the open classwork's question and targets, or on a folder's
    // cover its title, learning goals and vocabulary, in the teacher's
    // languages. vocabulary: only its words (from their window).
    // family: the family slip's texts (from its window).
    translate: async ({ folder = false, vocabulary = false, family = null } = {}) => {
      const item = folder || vocabulary || family ? null : openItem();
      if (!unit && !item) return cantDo("Open a folder or classwork first, then translate it.");
      if (!languages.length) return cantDo("Choose a language first, in Setup → Languages.");
      await flushAll(); // translate what was just typed
      const rows = family ? family : item ? [...itemRows(item, targets), ...(hasBlueprint(item) ? questionRows(item) : [])] : [...(vocabulary ? [] : unitRows(unit, targets)), ...vocabularyRows(unit)];
      if (!rows.length) return cantDo(vocabulary ? "Nothing to translate yet. Add a word first." : item ? "Nothing to translate yet. Give this classwork a title or question first." : "Nothing to translate yet. Give the folder a title or learning goals first.");
      const saved = await openTranslations({ name: item ? itemName(item) : unitName(unit), rows, languages, records: [item, unit, ...targets] });
      if (saved) announce("Translations saved.");
    },
    addToFolder: () => addToFolderFlow(),
    armLabel,
  };
}

const NO_UNIT_TO_REUSE = "Go to a folder’s cover first (click the folder on the shelf), then press {key:classwork-reuse-unit} to copy it for another grade.";
const NO_UNIT = "Open a folder first: click it on the shelf, then click its classwork (or press {key:classwork-new-standalone} for classwork not in a folder).";

export const classworkPage = {
  path: "classwork",
  cheatSheet: [
    {
      title: "Folders",
      rows: [
        { ids: ["classwork-new-unit"], text: "New folder" },
        { ids: ["classwork-zoom-out"], text: "Back" },
        { ids: ["classwork-add-to-folder"], text: "Put on shelves" },
        { ids: ["classwork-goals-page", "classwork-add-objective"], text: "Goals / add objective" },
        { ids: ["classwork-grasps", "classwork-vocabulary"], text: "Overview / vocabulary" },
        { ids: ["classwork-family", "classwork-replies"], text: "Family slip / replies" },
        { ids: ["classwork-reuse-unit"], text: "Reuse for another grade" },
      ],
    },
    {
      title: "Classwork",
      rows: [
        { ids: ["classwork-add-item", "classwork-new-standalone"], text: "New / not in a folder" },
        { ids: ["classwork-add-existing"], text: "Add existing" },
        { ids: ["classwork-edit-scoring"], text: "Rubric or scale" },
        { ids: ["classwork-blueprint", "classwork-questions"], text: "Blueprint / questions" },
        { ids: ["classwork-label"], text: "Label, then its number" },
        { ids: ["classwork-schedule"], text: "Schedule" },
        { ids: ["classwork-print-slips"], text: "Print" },
        { ids: ["classwork-translate"], text: "Translations" },
      ],
    },
    {
      title: "Timeline",
      rows: [
        { ids: ["classwork-prev-item", "classwork-next-item"], text: "Previous / next" },
        { ids: ["classwork-extend-up", "classwork-extend-down"], text: "Select more" },
        { ids: ["classwork-earlier", "classwork-later"], text: "Day earlier / later" },
        { ids: ["classwork-shorter", "classwork-longer"], text: "Day shorter / longer" },
        { ids: ["classwork-row-up", "classwork-row-down"], text: "Move up / down" },
        { ids: ["classwork-repeat"], text: "Repeat on another day" },
        { ids: ["classwork-delete-item"], text: "Take off, or delete" },
        { ids: ["classwork-outline", "classwork-outline-add"], text: "Outline / add a part" },
      ],
    },
  ],
  aliases: ["assignments"], // the tab's old name
  title: "Plans",
  glyph: "✎",
  shortcut: "p",
  actions: [
    { id: "classwork-new-unit", key: "n", label: "+ New folder", description: "New folder", run: () => view?.newUnit() },
    { id: "classwork-add-item", key: "i", label: "+ New classwork", description: "New classwork in the open folder", run: () => view?.addItem() },
    { id: "classwork-add-existing", key: "Shift+I", label: "+ Add existing…", description: "Add a copy of classwork you already have", run: () => view?.addExisting() },
    { id: "classwork-add-objective", key: "o", label: "+ Add objective", description: "Add an objective to the open folder", run: () => view?.addObjective(), toolbar: false },
    { id: "classwork-goals-page", key: "Shift+G", label: "Learning goals", description: "Open the folder’s learning goals", run: () => view?.goalsPage(), toolbar: false },
    { id: "classwork-grasps", key: "Shift+O", label: "Overview", description: "Open the folder’s overview (big idea, final work, success, context, audience, student role)", run: () => view?.grasps(), toolbar: false },
    { id: "classwork-vocabulary", key: "Shift+V", label: "Vocabulary", description: "Open the folder’s vocabulary", run: () => view?.vocabulary(), toolbar: false },
    { id: "classwork-family", key: "Shift+F", label: "Family slip…", description: "Make the folder’s half-page slip for families", run: () => view?.family(), toolbar: false },
    { id: "classwork-replies", key: "r", label: "Replies…", description: "Check in family slips that came back", run: () => view?.replies(), toolbar: false, private: true },
    { id: "classwork-new-standalone", key: "Shift+N", label: "+ Classwork not in a folder", description: "New classwork, not in a folder", run: () => view?.newStandalone() },
    { id: "classwork-reuse-unit", key: "Shift+R", label: "Reuse for another grade…", description: "Copy the folder and its classwork for another grade", run: () => view?.reuseUnit(), toolbar: false },
    { id: "classwork-add-to-folder", key: "f", label: "Shelves…", description: "Put the selected (or open) folder or classwork on shelves", run: () => view?.addToFolder() },
    { id: "classwork-schedule", key: "Shift+S", label: "Schedule…", description: "Schedule the folder (or classwork) for classes", run: () => view?.schedule() },
    { id: "classwork-zoom-out", key: "Escape", label: "Back", description: "Step back out (the folder’s cover, then the shelf)", run: () => view?.zoomOut() },
    { id: "classwork-print-slips", key: "Shift+P", label: "Print slips…", description: "Print the selected do-now, exit ticket or Feedback as half-page slips, or an assessment with its answer key (on a folder’s cover: its learning goals)", run: () => view?.printSlips() },
    { id: "classwork-translate", key: "Shift+L", label: "Translations…", description: "Translate the open classwork or folder", run: () => view?.translate(), toolbar: false },
    { id: "classwork-label", key: "l", label: "Color label", description: "Color label: L, then the label’s number", run: () => view?.armLabel(), toolbar: false },
    { id: "classwork-edit-scoring", key: "e", label: "Edit rubric", description: "Edit the selected classwork’s rubric or scale", run: () => view?.editScoring() },
    { id: "classwork-blueprint", key: "b", label: "Blueprint", description: "Plan the selected assessment’s blueprint", run: () => view?.blueprint(), toolbar: false },
    { id: "classwork-questions", key: "q", label: "Questions", description: "Write the selected assessment’s questions", run: () => view?.questions(), toolbar: false },
    { id: "classwork-next-item", key: "ArrowDown", description: "Next item on the timeline", run: () => view?.stepItem(1), toolbar: false },
    { id: "classwork-prev-item", key: "ArrowUp", description: "Previous item on the timeline", run: () => view?.stepItem(-1), toolbar: false },
    { id: "classwork-row-up", key: "Alt+ArrowUp", description: "Move the item up among classwork starting the same day", run: () => view?.moveRow(-1), toolbar: false },
    { id: "classwork-row-down", key: "Alt+ArrowDown", description: "Move the item down among classwork starting the same day", run: () => view?.moveRow(1), toolbar: false },
    { id: "classwork-later", key: "ArrowRight", description: "Move the item a day later", run: () => view?.nudge({ start: 1 }), toolbar: false },
    { id: "classwork-earlier", key: "ArrowLeft", description: "Move the item a day earlier", run: () => view?.nudge({ start: -1 }), toolbar: false },
    { id: "classwork-longer", key: "Shift+ArrowRight", description: "Make the item a day longer", run: () => view?.nudge({ length: 1 }), toolbar: false },
    { id: "classwork-shorter", key: "Shift+ArrowLeft", description: "Make the item a day shorter", run: () => view?.nudge({ length: -1 }), toolbar: false },
    { id: "classwork-outline", key: "u", label: "Outline", description: "Show or hide the outline on the open folder’s timeline", run: () => view?.toggleOutline(), toolbar: false },
    { id: "classwork-outline-add", key: "a", label: "Add outline part", description: "Add a part to the open folder’s outline", run: () => view?.addPart(), toolbar: false },
    { id: "classwork-extend-down", key: "Shift+ArrowDown", description: "Add the next item to the selection", run: () => view?.stepItem(1, true), toolbar: false },
    { id: "classwork-extend-up", key: "Shift+ArrowUp", description: "Add the previous item to the selection", run: () => view?.stepItem(-1, true), toolbar: false },
    { id: "classwork-repeat", key: "d", description: "Repeat the selected classwork on another day", run: () => view?.addDay(), toolbar: false },
    { id: "classwork-delete-item", key: "Backspace", description: "Take the selected classwork off the timeline (repeated: remove that day; with no day: delete it), or delete the selected shelf or the folder", run: () => view?.removeSelected(), toolbar: false },
  ],
  render: ({ showDetail, setPanels }) => {
    view?.flushAll(); // save anything left from a previous visit
    view = createView(showDetail, setPanels);
    view.refresh();
    return {
      leftTitle: "Plans",
      left: view.leftPanel,
      main: view.main,
      rightTitle: "Details",
      right: h("p", { class: "muted" }, "Select a folder or classwork."),
    };
  },
};
