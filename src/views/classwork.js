// Classwork: units, each with a timeline of classwork, plus standalone
// classwork for one-offs.
//
// Left panel:  units and standalone classwork, with search.
// Main view:   the open unit (basics, timeline, objective, standards,
//              targets, materials), or a standalone item's editor.
// Right panel: the selected timeline item's editor, or a summary.
//
// Everything saves as you type. Keys on this page:
//   N new unit · Shift+N new standalone classwork · I add classwork to the unit
//   ↑/↓ previous/next item · ←/→ move item a day · Shift+←/→ shorter/longer
//   Delete remove the selected item

import { workJobsField } from "./parts/work-jobs.js";
import { h, keyCaps, keyed, whileConnected, fill } from "../ui/dom.js";
import { keyFor } from "../ui/keyboard.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { confirmAction } from "../ui/confirm.js";
import { createAutosave, bindText } from "../ui/autosave.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick } from "../ui/selection.js";
import { GRADES, gradeRangeLabel, coversGrade } from "../data/grades.js";
import { gradeRangeControl } from "./parts/grade-range.js";
import { getSetting, setSetting } from "../data/db.js";
import { listClasses, currentClass } from "../data/classes.js";
import { listStandards, listPacks } from "../data/standards.js";
import {
  ITEM_TYPES,
  typeLabel,
  isQuick,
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
  listTargets,
  saveTarget,
  newObjective,
  timelineOrder,
} from "../data/classwork.js";
import { renderStandardsField } from "./parts/standards-field.js";
import { renderTargetsField } from "./parts/targets-field.js";
import { renderTimeline } from "./parts/timeline.js";
import { openRubricEditor } from "./parts/rubric-editor.js";
import { openScheduleDialog } from "./parts/schedule-dialog.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { beforeUndo } from "../data/undo.js";
import { openPickDialog } from "../ui/pick-dialog.js";
import { SLIP_TYPES, slipFor, printSlips } from "./parts/slips.js";
import { openSmartFolderDialog } from "./parts/smart-folder-dialog.js";
import { todayIso } from "../data/dates.js";
import { openUnitGuide, openItemGuide, guidesOn } from "./parts/guides.js";
import { listFolders, saveFolder, deleteFolder, addToFolder, removeFromFolder, moveFolder, sortFolders, ruleFields, matchesRules, contentsOf, LIBRARY, EVERYTHING } from "../data/folders.js";
import { classLabel } from "../data/classes.js";
import { listLabels, toggleLabel } from "../data/labels.js";
import { markShape } from "../data/flags.js";
import { listBands, gradeText, bandRangeText } from "../data/grade-bands.js";
import { labelMark, labelMarks, labelKeys, waitForDigit } from "../ui/label-mark.js";
import { loadSchedule } from "../data/schedule.js";
import { formatRange, formatWithWeekday } from "../data/dates.js";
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
import { QUICK_PRESETS, OLD_QUICK_PRESETS, RANGE_LIMIT, quickScoring, rangeScoring, rubricScoring, scoringFor, describeScoring, sortLevels } from "../data/rubrics.js";

let view = null; // the page on screen, for toolbar shortcuts
let focusWhenBuilt = null; // id of a field to focus once the editor is drawn

// Remembered selection: { unitId, itemId } or { itemId } for standalone.
const SELECTION = "classworkSelection";

async function defaultGrade() {
  return (await currentClass(await listClasses()))?.grade ?? "";
}

// New unit, opened in the editor (and the guide, unless guides are off).
// Also used by the Calendar.
export async function startNewUnit() {
  const unit = await createUnit({ grade: await defaultGrade() });
  const guide = guidesOn();
  if (!guide) focusWhenBuilt = "u-title";
  await setSetting(SELECTION, { unitId: unit.id, itemId: null });
  if (guide) openUnitGuide(unit.id); // not awaited: the page carries on behind it
  return unit;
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

const section = (id, title, ...content) =>
  h("section", { class: "panel builder-step", "aria-labelledby": id }, h("h2", { class: "label", id }, title), ...content);

// Checkboxes for picking some of the unit's standards or targets.
function subsetChecklist(idPrefix, options, chosenIds, onToggle) {
  if (!options.length) return h("p", { class: "muted small" }, "None in the unit yet.");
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

function createView(showDetail) {
  const leftBox = h("div", {});
  const main = h("div", { class: "builder" });

  // Data
  let units = [];
  let standalone = [];
  let unitItems = []; // items of the open unit
  let standards = [];
  let packs = [];
  let targets = [];
  let labels = []; // color labels (Setup → Color labels)
  let bands = []; // grade bands (Setup → Grade bands)
  let classes = [];
  let schedule = null; // bell schedule, rotations, no-school days...
  let placements = []; // where units and classwork are scheduled

  // What's open
  let unit = null; // the open unit (edited in place)
  let item = null; // the selected item (in the unit, or standalone)
  let builtUnitId; // which unit/standalone item the main view was built for
  let builtItemId;
  let unitSave = null;
  let itemSave = null;
  let timelineBox = null;
  let itemEditor = null; // { element, syncPosition() }

  // Multi-select on the timeline and in the left list. One selected
  // timeline item opens its editor; several show a group panel.
  const itemSel = createSelection({ order: () => unitItems.map((i) => i.id), onChange: onTimelineSelection });
  let selectAfterLoad = null; // an item just added or copied, to open once it's loaded
  let leftOrder = []; // ids shown in the left list, in order
  const kindOf = new Map(); // id -> "unit" | "item" (for the left list)
  const listSel = createSelection({ order: () => leftOrder, onChange: onListSelection });

  const flushAll = () => Promise.all([unitSave?.flush(), itemSave?.flush()]);
  const remember = () => setSetting(SELECTION, { unitId: unit?.id ?? null, itemId: item?.id ?? null });

  // ── Left panel: search and filters, Folders, then the lists ──
  // Like Lightroom: pick a source on the left (a built-in view, a
  // folder, or a smart folder), narrow it with the filter
  // bar, and the units and classwork it holds are listed below.
  let folders = [];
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
  const collapsed = new Set(loadCollapsed());

  function loadCollapsed() {
    try {
      return JSON.parse(localStorage.getItem("folderGroupsCollapsed")) ?? [];
    } catch {
      return [];
    }
  }
  function saveCollapsed() {
    try {
      localStorage.setItem("folderGroupsCollapsed", JSON.stringify([...collapsed]));
    } catch {
      // not remembered; fine
    }
  }

  // A collapsible section heading for the left panel ("── FOLDERS ▾").
  // Open unless closed before (remembered on this computer).
  const sectionHead = (key, title, extra = null) => {
    const open = !collapsed.has(key);
    return h(
      "div",
      { class: "folder-heading" },
      h(
        "h3",
        { class: "label" },
        h(
          "button",
          {
            type: "button",
            class: "section-toggle",
            "aria-expanded": String(open),
            onclick: () => {
              if (open) {
                collapsed.add(key);
                // Folded away means not selected: F can't act on what's hidden.
                if (key === "sec:folders" && isUserFolder(currentSource())) leaveFolder();
                else letGoOfList();
              } else collapsed.delete(key);
              saveCollapsed();
              renderLeft();
            },
          },
          title,
          h("span", { class: "section-caret", "aria-hidden": "true" }, open ? " ▾" : " ▸"),
        ),
      ),
      open ? extra : null,
    );
  };
  const isOpen = (key) => !collapsed.has(key);

  const search = h("input", { type: "search", id: "classwork-search", placeholder: "Search", "aria-label": "Search classwork" });
  const filterToggle = h("button", { type: "button", class: "small-button", "aria-expanded": "false", "aria-controls": "classwork-filters" }, "Filter");
  const filterBox = h("div", { class: "filter-box", id: "classwork-filters", hidden: true });
  const tree = h("nav", { class: "folder-tree", "aria-label": "Views and folders" });
  const sourceBar = h("div", { class: "source-bar" });
  const lists = h("div", {});
  search.addEventListener("input", renderLeft);
  filterToggle.addEventListener("click", () => {
    filterBox.hidden = !filterBox.hidden;
    filterToggle.setAttribute("aria-expanded", String(!filterBox.hidden));
    if (!filterBox.hidden) filterBox.querySelector("select")?.focus();
  });
  // What the chosen view or folder holds. A view's list sits below the
  // tree; a folder's list is nested under the folder's row in the tree
  // (so it folds away with the Folders section). See renderTree.
  const sourceBox = h("div", { class: "source-box" }, sourceBar, h("div", { class: "source-contents" }, lists));
  leftBox.append(h("div", { class: "search-row" }, search, filterToggle), filterBox, tree, sourceBox);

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

  const sources = () => [...LIBRARY, ...folders];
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
    main.querySelector(`.timeline-label[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }

  // Nothing in the lists selected or highlighted (the open unit stays open
  // in the middle). The caller redraws.
  function letGoOfList() {
    listSel.only(null, { silent: true });
    listQuiet = true;
  }

  function renderFilters() {
    const make = (id, label, anyLabel, options, key) => {
      const select = h("select", { id }, h("option", { value: "" }, anyLabel), options.map(([v, text]) => h("option", { value: v, selected: v === filters[key] }, text)));
      select.addEventListener("change", () => {
        filters[key] = select.value;
        renderLeft();
      });
      return h("label", { for: id, class: "filter-field" }, h("span", { class: "label-inline" }, label), select);
    };
    const active = Object.values(filters).filter(Boolean).length;
    filterToggle.textContent = active ? `Filter · ${active}` : "Filter";
    fill(
      filterBox,
      make("filter-grade", "Grade", "Any grade", GRADES.map((g) => [g.id, g.label]), "grade"),
      bands.length ? make("filter-band", "Band", "Any band", bands.map((b) => [b.id, b.name || bandRangeText(b)]), "bandId") : null,
      make("filter-type", "Type", "Any type", ITEM_TYPES.map((t) => [t.id, t.label]), "type"),
      labels.length ? make("filter-label", "Label", "Any label", labels.map((l) => [l.id, `${markShape(l)} ${l.name}`]), "labelId") : null,
      make("filter-class", "Class", "Any class", classes.map((c) => [c.id, classLabel(c)]), "classId"),
      active
        ? h("button", { type: "button", class: "small-button", onclick: () => { filters.grade = filters.bandId = filters.type = filters.labelId = filters.classId = ""; renderLeft(); } }, "Clear filters")
        : null,
    );
  }

  // Built-in views (Units, Classwork...) aren't folders: no mark.
  const isBuiltIn = (x) => String(x.id).startsWith("lib:");
  function sourceMark(x) {
    if (isBuiltIn(x)) return null;
    if (x.kind === "smart") return [h("span", { class: "smart-mark", "aria-hidden": "true", title: "Smart folder: fills itself" }, "⚙ "), h("span", { class: "visually-hidden" }, "Smart folder: ")];
    const icon = h("span", { class: "folder-icon", "aria-hidden": "true" });
    // A plain outline folder, drawn in the text color (a fixed string, not user text).
    icon.innerHTML = '<svg viewBox="0 0 14 11" width="0.95em" height="0.75em"><path d="M0.75 1.75 h4 l1.25 1.25 h7.25 v7.25 h-12.5 z" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
    return icon;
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
  // Onto the open unit's timeline: classwork from the left panel.
  const canDropOnTimeline = () => dragging?.from === "list" && classworkIds(dragging.ids).length > 0;
  // Onto a unit in the left list: classwork from anywhere but that unit's own timeline.
  const canDropOnUnit = (unitId) => Boolean(dragging) && classworkIds(dragging.ids).length > 0 && !(dragging.from === "timeline" && dragging.unitId === unitId);

  const copiedWords = (ids) => {
    const first = allItems.find((i) => i.id === ids[0]);
    return ids.length === 1 && first ? `“${itemName(first)}”` : `${ids.length} classwork items`;
  };
  const addedWords = ({ addedStandards: s, addedTargets: t }) => {
    const parts = [s ? `${s} ${s === 1 ? "standard" : "standards"}` : "", t ? `${t} learning ${t === 1 ? "target" : "targets"}` : ""].filter(Boolean);
    return parts.length ? ` The unit now also lists ${parts.join(" and ")} the copy covers.` : "";
  };
  // The open unit is edited in place: give it what copyItems added, so its
  // next save doesn't drop them.
  function patchOpenUnit(unitId, copies) {
    if (!unit || unit.id !== unitId) return;
    unit.standardIds = [...new Set([...unit.standardIds, ...copies.flatMap((c) => c.standardIds)])];
    unit.targetIds = [...new Set([...unit.targetIds, ...copies.flatMap((c) => c.targetIds)])];
  }

  async function copyOntoTimeline(ids, day) {
    ids = classworkIds(ids);
    if (!unit || !ids.length) return;
    await flushAll();
    const result = await copyItems(ids, unit.id, { startDay: day });
    patchOpenUnit(unit.id, result.copies);
    selectAfterLoad = result.copies[0]?.id ?? null;
    announce(`Copied ${copiedWords(ids)} onto day ${day}. The copy is separate: changing it leaves the original alone.${addedWords(result)}`);
  }

  async function copyIntoUnit(target, drag) {
    const ids = classworkIds(drag.ids);
    if (!ids.length) return;
    await flushAll();
    // From a timeline: the same days. From the left panel: after the unit's last day.
    const theirs = allItems.filter((i) => i.unitId === target.id);
    const startDay = drag.from === "timeline" ? null : unitLength(theirs) + (theirs.length ? 1 : 0);
    const result = await copyItems(ids, target.id, { startDay });
    patchOpenUnit(target.id, result.copies);
    const days = result.copies.map((c) => c.startDay);
    announce(`Copied ${copiedWords(ids)} into ${unitName(target)} (from day ${Math.min(...days)}).${addedWords(result)}`);
  }

  whileConnected(main, "drop", () => queueMicrotask(hideCenterDrop));

  async function dropFolderToDelete(x) {
    await deleteFolder(x);
    if (sourceId === x.id) leaveFolder();
    announce(`Deleted ${x.name}. Its classwork stays in Plans. Undo brings the folder back.`);
  }
  async function dropOutOfFolder(ids) {
    const x = currentSource();
    await removeFromFolder(x, ids);
    announce(`Removed ${ids.length} from ${x.name}. ${ids.length === 1 ? "It stays" : "They stay"} in Plans.`);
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

  // What a view or folder lists. Everything (no view selected) and the Classwork view
  // list every piece of classwork, in a unit or not, so any of it can be
  // dragged into a unit. (The counts in the left panel use this too.)
  function listed(source, all, fields) {
    const shown = contentsOf(source, all, fields);
    if (![undefined, "lib:all", "lib:standalone"].includes(source?.id)) return shown;
    const have = new Set(shown.map((t) => t.record.id));
    const now = itemsNow();
    return [
      ...shown,
      ...allItems
        .filter((i) => i.unitId && !have.has(i.id) && units.some((u) => u.id === i.unitId))
        .map((i) => ({ kind: "unit-item", record: now.find((x) => x.id === i.id) ?? i, unit: i.unitId === unit?.id ? unit : units.find((u) => u.id === i.unitId) })),
    ];
  }

  function renderTree(all, fields) {
    const count = (x) => listed(x, all, fields).length;
    const row = (x) => {
      const button = h(
        "button",
        {
          type: "button",
          class: `folder-row${x.kind === "folder" ? " droppable" : ""}${x.id === sourceId && !folderActive && isUserFolder(x) ? " is-open-quiet" : ""}`,
          "data-source": x.id,
          "aria-pressed": String(x.id === sourceId && (folderActive || !isUserFolder(x))),
          // Clicking the open folder again closes it (back to everything);
          // if it's open but not selected (after working in the middle), the
          // click selects it again.
          onclick: () => {
            if (x.id !== sourceId) return selectSource(x.id);
            // The selected view again: deselect it (everything shows), and
            // the middle takes over.
            if (!isUserFolder(x)) {
              selectSource(null);
              return focusCenter();
            }
            if (!folderActive) {
              folderActive = true;
              if (itemSel.size) itemSel.only(null);
            } else leaveFolder();
            renderLeft();
            renderRight();
          },
          // Double-click: edit (rename, rules). Built-ins can't change.
          // (Its two clicks open and close the folder, so open it again.)
          ondblclick: () => (isUserFolder(x) ? (selectSource(x.id), editFolder(x)) : cantDo("This is a built-in view, not a folder, so it can’t be edited. + Smart makes a folder that fills itself the way you choose.")),
        },
        h("span", { class: "folder-name" }, sourceMark(x), x.name),
        h("span", { class: "muted small num" }, String(count(x))),
      );
      if (isUserFolder(x)) {
        // Drag a folder to move it among its own kind.
        button.setAttribute("draggable", "true");
        button.addEventListener("dragstart", (e) => {
          draggingFolder = x.id;
          e.dataTransfer.setData(FOLDER_TYPE, x.id);
          e.dataTransfer.effectAllowed = "move";
          showCenterDrop({ title: `Delete folder “${x.name}”`, detail: "Its classwork stays in Plans.", drop: () => dropFolderToDelete(x) });
        });
        button.addEventListener("dragend", () => {
          draggingFolder = null;
          hideCenterDrop();
        });
        dropZone(button, {
          // Classwork goes into hand-made folders; a folder moves in front of one of its own kind.
          accept: (kind) => (kind === "classwork" ? x.kind === "folder" : Boolean(draggingFolder) && draggingFolder !== x.id && folders.find((f) => f.id === draggingFolder)?.kind === x.kind),
          drop: async (kind, e) => {
            if (kind === "folder") return dropFolderOn(x);
            const ids = JSON.parse(e.dataTransfer.getData(CLASSWORK_TYPE) || "[]");
            if (ids.length) {
              await addToFolder(x, ids);
              announce(`Added ${ids.length} to ${x.name}.`);
            }
          },
        });
      }
      return h("li", {}, button);
    };
    // The open folder's contents, nested right under its row.
    const withContents = (f) => (f.id === sourceId ? h("li", { class: "folder-contents" }, sourceBox) : null);
    const open = isOpen("sec:folders");
    // Dropping a folder on the heading moves it to the end of its kind.
    const heading = sectionHead("sec:folders", "Folders");
    dropZone(heading, { accept: (kind) => kind === "folder" && Boolean(draggingFolder), drop: () => dropFolderOn(null) });

    // The built-in views (Units, Classwork, Not scheduled...) sit right
    // under the panel's Classwork heading. They aren't folders, so they
    // have no mark and can't be edited. Below them: the buttons to make
    // folders, then the teacher's own folders, then smart folders.
    fill(
      tree,
      h("ul", { class: "plain-list folder-list library-list", "aria-label": "Views" }, LIBRARY.map((x) => row(x))),
      h(
        "div",
        { class: "folder-add" },
        h("button", { type: "button", class: "small-button", onclick: () => newFolder("folder") }, "+ Folder"),
        h("button", { type: "button", class: "small-button", onclick: () => newFolder("smart") }, "+ Smart"),
      ),
      heading,
      open ? h("ul", { class: "plain-list folder-list" }, sortFolders(folders).map((f) => [row(f), withContents(f)])) : null,
      open && !folders.length ? h("p", { class: "muted small" }, h("strong", {}, "Folder"), " filled by dragging and dropping units or classwork from the unit timeline (items can exist in several folders at once)") : null,
      open && !folders.length ? h("p", { class: "muted small" }, h("strong", {}, "Smart"), " folder fills itself based on rules you set ahead of time (ex. grade level, standard, objective)") : null,
    );
  }

  // Over the list: a view's name ("NOT SCHEDULED"), or, nested under a
  // folder's row, just that folder's Edit… button (⌫ or Edit deletes it).
  function renderSourceBar() {
    const x = currentSource();
    const nested = isUserFolder(x); // under its own row: no need to repeat the name
    fill(
      sourceBar,
      h(
        "div",
        { class: nested ? "source-actions is-nested" : "source-actions" },
        nested
          ? h("h3", { class: "visually-hidden source-name" }, `In folder: ${x.name}`)
          : h("h3", { class: "source-name" }, h("span", { class: "visually-hidden" }, "Showing: "), x.name),
        isUserFolder(x)
          ? h(
              "span",
              { class: "source-buttons" },
              h("button", { type: "button", class: "small-button", onclick: () => editFolder(x) }, "Edit…"),
            )
          : null,
      ),
    );
  }

  function renderLeft() {
    // (Checked first: redrawing the tree moves a folder's nested list,
    // which drops focus.)
    const hadFocus = lists.contains(document.activeElement);
    const fields = ruleFields(ruleCtx());
    const all = things();
    renderFilters();
    renderTree(all, fields);
    renderSourceBar();
    // A view's list goes below the tree. A folder's is in the tree, unless
    // the Folders section is folded away (then it's hidden with it).
    if (!isUserFolder(currentSource())) {
      if (sourceBox.parentNode !== leftBox) leftBox.append(sourceBox);
    } else if (!tree.contains(sourceBox)) sourceBox.remove();

    const words = search.value.trim().toLowerCase();
    const name = (t) => (t.kind === "unit" ? unitName(t.record) : itemName(t.record));
    let shown = listed(currentSource(), all, fields);
    if (filters.grade) shown = shown.filter((t) => fields.grade.test(t, filters.grade));
    if (filters.type) shown = shown.filter((t) => fields.type.test(t, filters.type));
    if (filters.classId) shown = shown.filter((t) => fields.class.test(t, filters.classId));
    if (filters.bandId) shown = fields.band ? shown.filter((t) => fields.band.test(t, filters.bandId)) : shown;
    if (filters.labelId) shown = fields.label ? shown.filter((t) => fields.label.test(t, filters.labelId)) : shown;
    if (words) shown = shown.filter((t) => name(t).toLowerCase().includes(words));

    // Several selected: show the selection. Otherwise: what's open.
    const pressed = (id, isOpen) => String(listSel.size > 1 ? listSel.has(id) : !listQuiet && isOpen);
    // The open unit, when classwork inside it is selected: shown as open
    // but quieter, so the highlight is on the selected classwork.
    const openParent = (id) => !listQuiet && listSel.size <= 1 && id === unit?.id && itemSel.size > 0;
    const draggable = (button, id) => {
      button.setAttribute("draggable", "true");
      button.addEventListener("dragstart", (e) => {
        const ids = listSel.has(id) && listSel.size > 1 ? listSel.list() : [id];
        e.dataTransfer.setData("application/x-classwork", JSON.stringify(ids));
        e.dataTransfer.effectAllowed = "copyMove";
        startDrag({ ids, from: "list" });
        // In a hand-made folder, the middle offers to take it out. With a
        // unit open and classwork in hand, that's a strip along the bottom,
        // so the timeline above can take a copy.
        const x = currentSource();
        if (x.kind === "folder") {
          showCenterDrop(
            { title: `Remove from “${x.name}”`, detail: `${ids.length === 1 ? "It stays" : `All ${ids.length} stay`} in Plans.`, drop: () => dropOutOfFolder(ids) },
            { strip: Boolean(unit) && classworkIds(ids).length > 0 },
          );
        }
      });
      button.addEventListener("dragend", () => {
        hideCenterDrop();
        endDrag();
      });
      return button;
    };
    // A click selects; a double-click opens it in the big Edit window, like
    // double-clicking classwork on the timeline. The list is redrawn on
    // every click, so the double-click is the second click (detail 2).
    const clickOrOpen = (id, open) => (event) => {
      if (event.detail === 2 && !event.shiftKey && !event.metaKey && !event.ctrlKey) open(id);
      else selectOnClick(listSel, id)(event);
    };
    const unitButton = (t) => {
      const master = masterOf(t.record, units);
      const nested = master && listedIds.has(master.id);
      const button = draggable(
        h(
          "button",
          { type: "button", class: `list-item${nested ? " unit-copy" : ""}${openParent(t.record.id) ? " open-parent" : ""}`, "data-id": t.record.id, "aria-pressed": pressed(t.record.id, t.record.id === unit?.id), onclick: clickOrOpen(t.record.id, editUnitLarge) },
          nested
            ? h("span", {}, h("span", { "aria-hidden": "true" }, "└ "), h("span", { class: "visually-hidden" }, `${unitName(t.record)}: `), `${gradeText(t.record, bands)} copy`)
            : h("span", {}, unitName(t.record)),
          h("span", { class: "muted small list-detail" }, nested ? `copy of ${unitName(master)}` : master ? `${gradeText(t.record, bands)} · copy of ${unitName(master)}` : gradeText(t.record, bands)),
        ),
        t.record.id,
      );
      // Drop classwork on a unit to copy it into that unit's timeline.
      dropZone(button, { accept: (kind) => kind === "classwork" && canDropOnUnit(t.record.id), drop: () => copyIntoUnit(t.record, dragging) });
      return h("li", {}, button);
    };
    const itemButton = (t) =>
      h(
        "li",
        {},
        draggable(
          h(
            "button",
            { type: "button", class: "list-item", "data-id": t.record.id, "aria-pressed": pressed(t.record.id, !unit && t.record.id === item?.id), onclick: clickOrOpen(t.record.id, editLarge) },
            h("span", {}, itemName(t.record), labelMarks(t.record, labels)),
            h("span", { class: "muted small list-detail" }, `${typeLabel(t.record.type).split(" /")[0]} · no unit`),
          ),
          t.record.id,
        ),
      );
    const unitOf = (id) => units.find((u) => u.id === id);
    const unitItemButton = (t) =>
      h(
        "li",
        {},
        draggable(
          h(
            "button",
            { type: "button", class: "list-item", "data-id": t.record.id, "aria-pressed": pressed(t.record.id, unit?.id === t.record.unitId && item?.id === t.record.id), onclick: clickOrOpen(t.record.id, editLarge) },
            h("span", {}, itemName(t.record), labelMarks(t.record, labels)),
            h("span", { class: "muted small list-detail" }, `${typeLabel(t.record.type).split(" /")[0]} · in ${unitOf(t.record.unitId) ? unitName(unitOf(t.record.unitId)) : "a unit"}`),
          ),
          t.record.id,
        ),
      );
    // Units: masters, each followed by its copies for other grades
    // (a copy whose master isn't listed stands on its own).
    const unitsShown = shown.filter((t) => t.kind === "unit");
    const listedIds = new Set(unitsShown.map((t) => t.record.id));
    const nestedUnder = (t) => {
      const master = masterOf(t.record, units);
      return master && listedIds.has(master.id) ? master.id : null;
    };
    const shownUnits = unitsShown
      .filter((t) => !nestedUnder(t))
      .flatMap((t) => [t, ...unitsShown.filter((c) => nestedUnder(c) === t.record.id).sort((a, b) => (a.record.createdAt ?? "").localeCompare(b.record.createdAt ?? ""))]);
    // Classwork: not in a unit first (newest first), then each unit's in
    // the order of the Units list and its timeline.
    const unitRank = new Map(units.map((u, i) => [u.id, i]));
    const shownWork = [
      ...shown.filter((t) => t.kind === "item"),
      ...shown
        .filter((t) => t.kind === "unit-item")
        .sort((a, b) => (unitRank.get(a.record.unitId) ?? 0) - (unitRank.get(b.record.unitId) ?? 0) || (a.record.startDay ?? 1) - (b.record.startDay ?? 1)),
    ];
    leftOrder = [...shownUnits, ...shownWork].map((t) => t.record.id);
    shownUnits.forEach((t) => kindOf.set(t.record.id, "unit"));
    shownWork.forEach((t) => kindOf.set(t.record.id, t.kind));
    listSel.prune();
    const filtered = words || Object.values(filters).some(Boolean);
    // A section shows only when it has something; if both are empty, one
    // line says so.
    const section = (key, title, cls, list, button, count = list.length) =>
      list.length
        ? [
            sectionHead(key, `${title} (${count})`),
            isOpen(key) ? h("ul", { class: `plain-list assignment-list ${cls}` }, list.map(button)) : null,
          ]
        : null;
    fill(
      lists,
      section("sec:units", "Units", "units-list", shownUnits, unitButton, shownUnits.filter((t) => !nestedUnder(t)).length),
      section("sec:standalone", "Classwork", "classwork-list", shownWork, (t) => (t.kind === "item" ? itemButton(t) : unitItemButton(t))),
      shownUnits.length || shownWork.length ? null : h("p", { class: "muted small" }, filtered ? "Nothing matches." : isUserFolder(currentSource()) && currentSource().kind === "folder" ? keyed("This folder is empty. Drag units onto it, or select them and press {key:classwork-add-to-folder}.") : "Nothing here yet."),
    );
    if (hadFocus) restoreFocus(lists, listSel);
  }
  attachListKeys(lists, listSel, { onDelete: (ids) => removeListThings(ids) });

  // A plain click (or arrow key) opens the one selected; Shift/⌘ grow the selection.
  function onListSelection() {
    const ids = listSel.list();
    if (ids.length) listQuiet = false;
    if (ids.length === 1) {
      const id = ids[0];
      const kind = kindOf.get(id);
      const inUnit = kind === "unit-item" ? allItems.find((i) => i.id === id) : null;
      const isOpen = kind === "unit" ? unit?.id === id : inUnit ? unit?.id === inUnit.unitId && item?.id === id : !unit && item?.id === id;
      if (!isOpen) {
        if (kind === "unit") openUnit(id);
        else if (inUnit) openUnitAt(inUnit.unitId, id);
        else openStandalone(id);
      } else if (kindOf.get(id) === "unit" && itemSel.size) {
        // Clicking the open unit selects the unit itself: let go of the
        // classwork selected inside it, so the unit's summary shows.
        itemSel.only(null);
      }
    }
    renderLeft();
    renderRight();
  }

  // ── Folders ────────────────────────────
  async function newFolder(kind) {
    if (kind === "smart") return editSmart(null);
    const selected = listSel.size > 1 ? listSel.list() : [];
    const values = await openFormDialog({
      title: "New folder",
      intro: selected.length ? `The ${selected.length} selected will be added to it.` : "Add units and classwork by dragging them onto the folder, or with F.",
      fields: [{ name: "name", label: "Name", required: true }],
      submitLabel: "Create folder",
    });
    if (!values) return;
    const saved = await saveFolder({ kind, name: values.name, members: selected, createdAt: new Date().toISOString() });
    // An empty folder isn't opened, so the units stay in view to drag onto it.
    if (selected.length) selectSource(saved.id);
    else announce(`Made “${saved.name}”. Drag units onto it, or select them and press {key:classwork-add-to-folder}.`);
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
      title: "Edit folder",
      fields: [{ name: "name", label: "Name", value: x.name, required: true }],
      extraButton: { id: "delete", label: "Delete folder…" },
    });
    if (!values) return;
    if (values.action === "delete") return removeFolder(x);
    await saveFolder({ ...x, name: values.name });
  }

  async function removeFolder(x) {
    const ok = await confirmAction({
      title: `Delete ${x.name}?`,
      message: ["Only the folder is deleted. The units and classwork in it stay in Plans."],
      confirmLabel: "Delete folder",
    });
    if (!ok) return;
    await deleteFolder(x);
    if (sourceId === x.id) selectSource(null);
    announce(`Deleted ${x.name}.`);
  }

  // Add the selected (or open) units/classwork to folders, chosen from a list.
  // F adds what's selected: classwork on the timeline, several in the
  // list, or else the open unit (or standalone classwork).
  const nameOf = (id) => {
    const u = units.find((x) => x.id === id);
    if (u) return unitName(u);
    const i = allItems.find((x) => x.id === id) ?? (item?.id === id ? item : null);
    return i ? itemName(i) : "it";
  };

  async function addToFolderFlow(ids = unit && itemSel.size ? itemSel.list() : listSel.size > 1 ? listSel.list() : [unit?.id ?? item?.id].filter(Boolean)) {
    if (!ids.length) {
      cantDo("Select or open a unit or classwork first.");
      return;
    }
    const manual = folders.filter((f) => f.kind === "folder");
    if (!manual.length) {
      cantDo("Make a folder first (+ Folder), then add to it.");
      return;
    }
    const picked = await openPickDialog({
      title: `Put ${ids.length === 1 ? `“${nameOf(ids[0])}”` : `these ${ids.length}`} in folders`,
      intro: "Tick each folder to put it in. Folders only gather things for finding later: nothing moves, and taking it out of a folder never deletes it.",
      items: manual.map((f) => ({ id: f.id, label: f.name })),
      selected: manual.filter((f) => ids.every((id) => f.members?.includes(id))).map((f) => f.id),
    });
    if (!picked) return;
    for (const f of manual) {
      if (picked.includes(f.id)) await addToFolder(f, ids);
    }
    announce(`Added to ${picked.length} ${picked.length === 1 ? "folder" : "folders"}.`);
  }

  async function removeListThings(ids) {
    // In a folder, Delete takes things out of the folder (like a Lightroom
    // collection); they stay in Classwork.
    const source = currentSource();
    if (source.kind === "folder") {
      const ok = await confirmAction({
        title: `Remove ${ids.length === 1 ? "it" : ids.length} from ${source.name}?`,
        message: ["They stay in Plans; only this folder changes."],
        confirmLabel: "Remove from folder",
      });
      if (!ok) return;
      await removeFromFolder(source, ids);
      listSel.only(null, { silent: true });
      announce(`Removed from ${source.name}.`);
      return;
    }
    const unitIds = ids.filter((id) => kindOf.get(id) === "unit");
    const itemIds = ids.filter((id) => kindOf.get(id) === "item");
    const parts = [];
    if (unitIds.length) parts.push(`${unitIds.length} ${unitIds.length === 1 ? "unit" : "units"}`);
    if (itemIds.length) parts.push(`${itemIds.length} classwork`);
    const ok = await confirmAction({
      title: `Delete ${parts.join(" and ")}?`,
      message: [unitIds.length ? "A unit’s classwork is deleted with it. Learning targets stay in your library." : "This can’t be undone, except by importing a backup."],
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
  const itemsNow = () => unitItems.map((i) => (i.id === item?.id ? item : i));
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
      cantDo("Add a class first (Classes tab).");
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
    if (!classes.length) return cantDo("Add a class first (Classes tab).");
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
  // Print slips (do-nows and exit tickets) and Edit rubric (classwork that
  // has a rubric; never a unit). Their shortcuts still say why they can't act.
  function syncToolbar() {
    const latest = (id) => (item?.id === id ? item : unitItems.find((i) => i.id === id));
    const picked = unit && itemSel.size ? itemSel.list().map(latest).filter(Boolean) : item ? [item] : [];
    const show = (id, on) => document.querySelector(`.toolbar [data-action="${id}"]`)?.toggleAttribute("hidden", !on);
    show("classwork-print-slips", picked.some((i) => SLIP_TYPES.includes(i.type)));
    show("classwork-edit-scoring", Boolean(item) && scoringFor(item).kind === "rubric");
  }

  function renderRight() {
    syncToolbar();
    if (listSel.size > 1) {
      showDetail(
        groupPanel(`${listSel.size} selected`, [
          h("button", { type: "button", onclick: () => addToFolderFlow(listSel.list()) }, "Add to folder… ", keyCaps(keyFor("classwork-add-to-folder"))),
          currentSource().kind === "folder"
            ? h("button", { type: "button", onclick: () => removeListThings(listSel.list()) }, `Remove from ${currentSource().name}… `, keyCaps("Backspace"))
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
          h("button", { type: "button", onclick: () => removeItems(itemSel.list()) }, `Delete ${n}… `, keyCaps(keyFor("classwork-delete-item"))),
          h("button", { type: "button", onclick: () => itemSel.clear() }, "Clear selection ", keyCaps("Escape")),
        ]),
      );
      return;
    }
    if (unit && item) {
      showDetail(itemEditor.element);
      return;
    }
    if (unit) {
      const chosen = standards.filter((s) => unit.standardIds.includes(s.id));
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, unitName(unit)),
          h(
            "dl",
            { class: "summary" },
            h("dt", {}, "Grade"),
            h("dd", {}, unit.grade ? gradeText(unit, bands) : "—"),
            h("dt", {}, "Length"),
            h("dd", { class: "num" }, `${unitLength(unitItems)} class ${unitLength(unitItems) === 1 ? "day" : "days"}`),
            h("dt", {}, "Classwork"),
            h("dd", { class: "num" }, String(unitItems.length)),
            h("dt", {}, "Standards"),
            h("dd", {}, chosen.length ? chosen.map((s) => s.code).join(", ") : "None"),
          ),
          unitScheduleSection(),
          h(
            "div",
            { class: "scheduled-list" },
            h("h4", { class: "label" }, "Folders"),
            h("p", { class: "small" }, folders.filter((f) => f.kind === "folder" && f.members?.includes(unit.id)).map((f) => f.name).join(", ") || h("span", { class: "muted" }, "None")),
            h("button", { type: "button", class: "small-button", onclick: () => addToFolderFlow([unit.id]) }, "Add to folder… ", keyCaps(keyFor("classwork-add-to-folder"))),
          ),
          h("p", { class: "muted small" }, "Select classwork on the timeline to edit it here."),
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
    showDetail(h("p", { class: "muted" }, "Select a unit or classwork."));
  }

  // ── Item editor ────────────────────────
  // In a unit it lives in the right panel and picks from the unit's
  // standards and targets; standalone, it fills the main view.
  function buildItemEditor(standaloneMode) {
    // Save this item specifically, even if another is selected by then.
    const record = item;
    itemSave = createAutosave(() => saveItem({ ...record }));
    const autosave = itemSave;
    const onEdit = (prop) => {
      if (prop === "title") {
        heading.textContent = itemName(item);
        renderLeft();
        if (unit) refreshTimeline();
      }
    };
    const heading = h(standaloneMode ? "h1" : "h3", { class: standaloneMode ? "" : "summary-title" }, itemName(item));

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
                    { type: "button", class: "small-button flag-button", "aria-pressed": String(Boolean(item.labels?.includes(l.id))), onclick: () => applyLabel(l, [item.id]) },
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

    const typeSel = h("select", { id: "i-type" }, ITEM_TYPES.map((t) => h("option", { value: t.id, selected: t.id === item.type }, t.label)));
    const prompt = field("i-prompt", "Question", bindText(h("textarea", { id: "i-prompt", rows: 2 }), item, "prompt", { onEdit, autosave }), "what students answer");
    prompt.hidden = !isQuick(item.type);
    typeSel.addEventListener("change", () => {
      item.type = typeSel.value;
      prompt.hidden = !isQuick(item.type);
      renderScoring(); // a type's default scoring may differ
      heading.textContent = itemName(item);
      if (unit) refreshTimeline();
      renderLeft();
      autosave.save();
    });

    const parts = [
      h("div", {}, heading, autosave.status),
      field("i-title", "Title", bindText(h("input", { type: "text", id: "i-title", class: "wide-input", autocomplete: "off" }), item, "title", { onEdit, autosave })),
      field("i-type", "Type", typeSel),
      prompt,
      labelsBox,
    ];

    let startInput = null;
    let daysInput = null;
    if (!standaloneMode) {
      startInput = h("input", { type: "number", id: "i-start", min: 1, value: item.startDay, class: "num-input" });
      daysInput = h("input", { type: "number", id: "i-days", min: 1, value: item.days, class: "num-input" });
      const onPosition = () => {
        item.startDay = Math.max(1, Number(startInput.value) || 1);
        item.days = Math.max(1, Number(daysInput.value) || 1);
        refreshTimeline();
        refreshDates();
        autosave.changed();
      };
      startInput.addEventListener("input", onPosition);
      daysInput.addEventListener("input", onPosition);
      startInput.addEventListener("change", () => autosave.flush());
      daysInput.addEventListener("change", () => autosave.flush());
      parts.push(
        h(
          "div",
          { class: "field-pair" },
          field("i-start", "Starts on day", startInput),
          field("i-days", "Lasts", daysInput, "class days"),
        ),
      );
    }

    parts.push(field("i-notes", "Lesson notes", bindText(h("textarea", { id: "i-notes", rows: 4 }), item, "notes", { onEdit, autosave }), "what happens, for every class"));
    parts.push(field("i-materials", "Materials and prep", bindText(h("textarea", { id: "i-materials", rows: 2 }), item, "materials", { onEdit, autosave }), "for this classwork; shows on the Day view"));
    parts.push(workJobsField(item.id, "classwork"));

    // ── Scoring: not graded, a quick scale, or a rubric ──
    const scoringBox = h("div", { class: "scoring-box" });
    // Targets this work covers (for new rubric criteria) and that criteria can link to.
    const coveredTargets = () => item.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
    const linkableTargets = () =>
      (unit ? unit.targetIds : item.targetIds).map((id) => targets.find((t) => t.id === id)).filter(Boolean);
    const modeOf = (sc) => (sc.kind === "quick" ? `quick:${sc.preset}` : sc.kind);
    const editScoring = async () => {
      const sc = scoringFor(item, coveredTargets());
      if (sc.kind === "none") return cantDo("This classwork isn’t graded. Choose a rubric or quick scale under Scoring first.");
      // A simple range is edited right in the panel: go to its first box.
      if (sc.preset === "range") return scoringBox.querySelector("#i-range-min")?.focus();
      const result = await openRubricEditor({
        title: `${sc.kind === "rubric" ? "Rubric" : "Scale"}: ${itemName(item)}`,
        scoring: sc,
        targetOptions: linkableTargets(),
      });
      if (!result) return;
      item.scoring = result;
      autosave.save();
      renderScoring();
    };
    function renderScoring() {
      const sc = scoringFor(item, coveredTargets());
      syncToolbar(); // the type or scoring may have just changed
      const mode = h(
        "select",
        { id: "i-scoring" },
        [
          ["none", "Not graded"],
          ...QUICK_PRESETS.map((p) => [`quick:${p.id}`, p.label]),
          // An older scale shows only on classwork that still uses it.
          ...OLD_QUICK_PRESETS.filter((p) => modeOf(sc) === `quick:${p.id}`).map((p) => [`quick:${p.id}`, p.label]),
          ["rubric", "Rubric"],
        ].map(([value, label]) => h("option", { value, selected: value === modeOf(sc) }, label)),
      );
      // Simple range: "From [0] to [10]", whole numbers in between.
      const rangeBox = (key, label) => {
        const box = h("input", { type: "number", id: `i-range-${key}`, class: "range-input num", min: "0", max: String(RANGE_LIMIT), step: "1", value: String(sc[key] ?? (key === "min" ? 0 : 4)), "aria-label": label });
        box.addEventListener("change", () => {
          const min = key === "min" ? box.value : sc.min;
          const max = key === "max" ? box.value : sc.max;
          item.scoring = rangeScoring(min, max);
          autosave.save();
          renderScoring();
          scoringBox.querySelector(`#i-range-${key}`)?.focus();
        });
        return box;
      };
      mode.addEventListener("change", () => {
        const v = mode.value;
        item.scoring = v === "none" ? { kind: "none" } : v === "rubric" ? rubricScoring(coveredTargets()) : quickScoring(v.split(":")[1]);
        autosave.save();
        renderScoring();
      });
      fill(
        scoringBox,
        field("i-scoring", "How it’s scored", mode),
        h("p", { class: "muted small scoring-summary" }, describeScoring(sc)),
        sc.preset === "range"
          ? h("p", { class: "range-row" }, "From ", rangeBox("min", "Lowest score"), " to ", rangeBox("max", "Highest score"))
          : sc.kind === "quick"
          ? h("p", { class: "small level-line num" }, sortLevels(sc.levels).map((l) => `${l.value} ${l.label}`).join(" · "))
          : null,
        sc.kind === "rubric"
          ? h("ul", { class: "small criteria-line" }, sc.criteria.map((c) => h("li", {}, c.name, Number(c.weight) !== 1 ? h("span", { class: "muted" }, ` ×${c.weight}`) : null)))
          : null,
        sc.kind !== "none" && sc.preset !== "range"
          ? h("button", { type: "button", onclick: editScoring }, sc.kind === "rubric" ? "Edit rubric… " : "Edit scale… ", keyCaps(keyFor("classwork-edit-scoring")))
          : null,
      );
    }
    renderScoring();
    parts.push(h("h4", { class: "label" }, "Scoring"), scoringBox);

    // ── When: this item's dates for each class ──
    const datesBox = h("div", { class: "scheduled-list" });
    function refreshDates() {
      if (!schedule || !item) return;
      if (standaloneMode) {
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
          h("button", { type: "button", onclick: scheduleStandaloneFlow }, "Schedule… ", keyCaps(keyFor("classwork-schedule"))),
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
              { class: "plain-list" },
              ps.map((p) => {
                const info = unitDates(p, itemsNow(), schedule).items.get(item.id);
                const dates = info?.dates ?? [];
                const when = dates.length ? (dates.length > 1 ? formatRange(dates[0], dates[dates.length - 1]) : formatWithWeekday(dates[0])) : "No date";
                const moved = info?.shift ? ` (moved ${Math.abs(info.shift)} ${Math.abs(info.shift) === 1 ? "day" : "days"} ${info.shift > 0 ? "later" : "earlier"} for this class)` : "";
                const name = classText(p.classId);
                return h(
                  "li",
                  { class: "scheduled-row" },
                  h("p", {}, h("strong", {}, name), " · ", h("span", { class: "num" }, when), h("span", { class: "muted small" }, moved)),
                  h(
                    "div",
                    { class: "button-row" },
                    h("button", { type: "button", class: "small-button", "aria-label": `Earlier for ${name}`, onclick: () => shiftItem(p, item.id, -1) }, "‹ Earlier"),
                    h("button", { type: "button", class: "small-button", "aria-label": `Later for ${name}`, onclick: () => shiftItem(p, item.id, 1) }, "Later ›"),
                    info?.shift ? h("button", { type: "button", class: "small-button", "aria-label": `Reset for ${name}`, onclick: () => resetShift(p, item.id) }, "Reset") : null,
                  ),
                );
              }),
            )
          : h("p", { class: "muted small" }, "Schedule the unit for a class to see dates here."),
      );
    }
    refreshDates();
    parts.push(datesBox);

    if (standaloneMode) {
      const grade = gradeRangeControl("i-grade", item, () => {
        autosave.save();
        renderRight();
      }, { blank: "Any grade" });
      const stdBox = h("div", {});
      const tgtBox = h("div", {});
      const redraw = () => {
        renderStandardsField(stdBox, { record: item, standards, packs, emptyText: "Optional.", onChange: () => { redraw(); autosave.save(); } });
        renderTargetsField(tgtBox, { record: item, targets, standards, inputId: "i-new-target", onChange: () => { redraw(); autosave.save(); } });
      };
      redraw();
      parts.push(field("i-grade", "Grade level", grade, "for the standards list"), h("h4", { class: "label" }, "Standards"), stdBox, h("h4", { class: "label" }, "Learning targets"), tgtBox);
    } else {
      const unitStandards = unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
      const unitTargets = unit.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
      const toggle = (prop) => (id, on) => {
        item[prop] = on ? [...item[prop], id] : item[prop].filter((x) => x !== id);
        autosave.save();
      };
      parts.push(
        h("h4", { class: "label" }, "Standards it covers"),
        subsetChecklist("i-std", unitStandards.map((s) => ({ id: s.id, label: `${s.code} ${s.text}` })), item.standardIds, toggle("standardIds")),
        h("h4", { class: "label" }, "Targets it covers"),
        subsetChecklist("i-tgt", unitTargets.map((t) => ({ id: t.id, label: t.text })), item.targetIds, toggle("targetIds")),
      );
    }

    parts.push(
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", onclick: () => duplicateSelected() }, "Duplicate"),
        h("button", { type: "button", onclick: () => removeItems(standaloneMode ? [item.id] : itemSel.list()) }, "Delete ", keyCaps(keyFor("classwork-delete-item"))),
      ),
    );
    if (!standaloneMode) parts.push(h("p", {}, h("button", { type: "button", class: "small-button", onclick: () => itemSel.clear() }, "‹ Back to unit summary")));

    const element = h("div", { class: standaloneMode ? "" : "item-editor" }, ...parts);
    return {
      element,
      editScoring,
      refreshDates,
      renderLabels,
      syncPosition() {
        if (startInput) startInput.value = item.startDay;
        if (daysInput) daysInput.value = item.days;
      },
    };
  }

  // ── Unit editor ────────────────────────
  // The whole Timeline section takes classwork dragged from the left
  // panel (not just the grid, which is tiny or missing in a new unit): it
  // lands on the day under the pointer, or after the last day.
  let timelineDays = null; // { dayAt, markDay } from the latest drawing
  function timelineDrops(el) {
    const ours = (e) => e.dataTransfer.types.includes(CLASSWORK_TYPE) && canDropOnTimeline();
    const mark = (day) => {
      el.classList.toggle("drop-target", day !== null);
      timelineDays?.markDay(day);
    };
    // Both dragenter and dragover must say yes, or some browsers (Safari) won't drop.
    for (const type of ["dragenter", "dragover"]) {
      el.addEventListener(type, (e) => {
        if (!ours(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        mark(timelineDays?.dayAt(e.clientX) ?? 1);
      });
    }
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget)) mark(null);
    });
    el.addEventListener("drop", (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      const day = timelineDays?.dayAt(e.clientX) ?? 1;
      mark(null);
      copyOntoTimeline(dragging?.ids ?? [], day);
    });
  }

  function refreshTimeline() {
    if (!timelineBox) return;
    const hadFocus = timelineBox.contains(document.activeElement);
    const items = unitItems.map((i) => (i.id === item?.id ? item : i));
    timelineDays = renderTimeline(timelineBox, {
      items,
      length: unitLength(items),
      isSelected: (id) => itemSel.has(id),
      onClick: (id, event) => itemSel.click(id, event),
      onOpen: (id) => editLarge(id),
      dragIds: (id) => (itemSel.has(id) && itemSel.size > 1 ? itemSel.list() : [id]),
      onDragStart: (ids) => startDrag({ ids, from: "timeline", unitId: unit?.id }),
      onDragEnd: () => endDrag(),
      reorder: {
        // One row of this unit's timeline, dropped on another of its rows.
        canDrop: (id) => dragging?.from === "timeline" && dragging.unitId === unit?.id && dragging.ids.length === 1 && dragging.ids[0] !== id,
        drop: (id, after) => placeRow(dragging.ids[0], id, after),
      },
      labels,
    });
    if (hadFocus) restoreFocus(timelineBox, itemSel);
  }

  let redrawUnitFields = null; // redraws the unit's standards, objectives, and targets
  let addObjective = null; // adds an objective to the open unit

  // The unit's objectives, each with some of the unit's standards and
  // targets ticked, and a box to write a new target for it. Each
  // objective's parts are made once and kept, so typing in one is never
  // lost to a redraw.
  function objectivesField(u, { onEdit, autosave, redraw }) {
    const list = h("div", { class: "objective-list" });
    const untied = h("div", {});
    const element = h(
      "div",
      {},
      h("p", { class: "muted small" }, "What students will learn across the unit. Tick the standards and learning targets each one covers; a target goes with one objective."),
      list,
      untied,
      h("div", { class: "button-row" }, h("button", { type: "button", onclick: () => add() }, "+ Add objective ", keyCaps(keyFor("classwork-add-objective")))),
    );
    const parts = new Map(); // objective id → its parts

    const changed = () => {
      redraw();
      autosave.save();
    };

    function build(o) {
      const label = h("label", { for: `u-obj-${o.id}` });
      const text = bindText(h("textarea", { id: `u-obj-${o.id}`, rows: 2, placeholder: "Students will…" }), o, "text", { onEdit, autosave });
      const std = h("div", {});
      const tgt = h("div", {});
      const input = h("input", { type: "text", id: `u-obj-${o.id}-new`, class: "wide-input", placeholder: "I can…", autocomplete: "off" });
      input.addEventListener("keydown", async (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const words = input.value.trim();
        if (!words) return;
        input.value = "";
        // Linked to the objective's standards (or the unit's, if it has none).
        const saved = await saveTarget({ text: words, standardIds: [...(o.standardIds.length ? o.standardIds : u.standardIds)] });
        if (!targets.some((t) => t.id === saved.id)) targets.push(saved);
        if (!u.targetIds.includes(saved.id)) u.targetIds = [...u.targetIds, saved.id];
        for (const other of u.objectives) other.targetIds = other.targetIds.filter((id) => id !== saved.id);
        o.targetIds = [...o.targetIds, saved.id];
        changed();
      });
      const el = h(
        "div",
        { class: "objective" },
        h("div", { class: "form-row" }, label, text),
        h("h4", {}, "Standards"),
        std,
        h("h4", {}, "Learning targets"),
        tgt,
        h(
          "div",
          { class: "form-row" },
          h("label", { for: input.id }, "Write a new target for it", h("span", { class: "muted small" }, keyed(" (press {key:Enter}; saved to your library)"))),
          input,
        ),
        h("div", { class: "button-row" }, h("button", { type: "button", onclick: () => remove(o) }, "Remove objective…")),
      );
      return { el, label, std, tgt };
    }

    function render() {
      // Keep focus on the checkbox just ticked (the lists are rebuilt).
      const focusedId = element.contains(document.activeElement) ? document.activeElement.id : null;
      const unitStandards = u.standardIds.map((id) => standards.find((x) => x.id === id)).filter(Boolean);
      const unitTargets = u.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
      for (const id of parts.keys()) if (!u.objectives.some((o) => o.id === id)) parts.delete(id);
      u.objectives.forEach((o, i) => {
        // A standard or target taken out of the unit leaves its objective too.
        o.standardIds = o.standardIds.filter((id) => u.standardIds.includes(id));
        o.targetIds = o.targetIds.filter((id) => u.targetIds.includes(id));
        if (!parts.has(o.id)) parts.set(o.id, build(o));
        const p = parts.get(o.id);
        p.label.textContent = `Objective ${i + 1}`;
        const toggle = (key) => (id, on) => {
          if (on && key === "targetIds") for (const other of u.objectives) other.targetIds = other.targetIds.filter((x) => x !== id);
          o[key] = on ? [...o[key], id] : o[key].filter((x) => x !== id);
          changed();
        };
        fill(p.std, subsetChecklist(`u-obj-${o.id}-std`, unitStandards.map((x) => ({ id: x.id, label: `${x.code} ${x.text}` })), o.standardIds, toggle("standardIds")));
        // Targets tied to another objective aren't offered here.
        const free = unitTargets.filter((t) => o.targetIds.includes(t.id) || !u.objectives.some((other) => other.targetIds.includes(t.id)));
        fill(p.tgt, subsetChecklist(`u-obj-${o.id}-tgt`, free.map((t) => ({ id: t.id, label: t.text })), o.targetIds, toggle("targetIds")));
      });
      // Only re-place the objectives when the list changed, so a box being
      // typed in keeps the cursor.
      const wanted = u.objectives.map((o) => parts.get(o.id).el);
      if (wanted.length !== list.children.length || wanted.some((el, i) => list.children[i] !== el)) {
        fill(list, wanted.length ? wanted : h("p", { class: "muted" }, "No objectives yet."));
      }
      const loose = u.objectives.length ? unitTargets.filter((t) => !u.objectives.some((o) => o.targetIds.includes(t.id))) : [];
      fill(untied, loose.length ? [h("h4", {}, "Not tied to an objective"), h("ul", { class: "plain-list small" }, loose.map((t) => h("li", {}, t.text)))] : null);
      if (focusedId && document.activeElement?.id !== focusedId) document.getElementById(focusedId)?.focus();
    }

    function add() {
      const o = newObjective();
      u.objectives.push(o);
      changed();
      document.getElementById(`u-obj-${o.id}`)?.focus();
    }

    async function remove(o) {
      const filled = o.text.trim() || o.standardIds.length || o.targetIds.length;
      if (filled) {
        const ok = await confirmAction({
          title: "Remove this objective?",
          message: "Its targets stay in the unit, just not tied to an objective. ({key:undo} brings it back.)",
          confirmLabel: "Remove",
        });
        if (!ok) return;
      }
      u.objectives = u.objectives.filter((x) => x !== o);
      changed();
    }

    return { element, render, add };
  }

  function buildUnitEditor() {
    const record = unit; // save this unit specifically
    unitSave = createAutosave(() => saveUnit({ ...record }));
    const autosave = unitSave;
    const heading = h("h1", {}, unitName(unit));
    const onEdit = (prop) => {
      if (prop === "title") {
        heading.textContent = unitName(unit);
        renderLeft();
      }
      if (!item) renderRight();
    };
    const grade = gradeRangeControl("u-grade", unit, () => {
      autosave.save();
      if (!item) renderRight();
      renderLeft();
    });
    timelineBox = h("div", {});
    attachListKeys(timelineBox, itemSel, { onDelete: (ids) => removeItems(ids) });
    const timelineSection = section(
      "u-timeline",
      "Timeline",
      h("p", { class: "muted small" }, "Plan in class days. When you schedule the unit for a class, day 1 becomes its start date and the rest follow that class’s meeting days."),
      timelineBox,
      h("div", { class: "button-row" }, h("button", { type: "button", onclick: () => addItem() }, "+ Add classwork ", keyCaps(keyFor("classwork-add-item")))),
    );
    timelineDrops(timelineSection);
    const stdBox = h("div", {});
    const tgtBox = h("div", {});
    const objectives = objectivesField(unit, { onEdit, autosave, redraw: () => redraw() });
    const redraw = () => {
      renderStandardsField(stdBox, { record: unit, standards, packs, onChange: () => { redraw(); autosave.save(); if (!item) renderRight(); } });
      renderTargetsField(tgtBox, { record: unit, targets, standards, inputId: "u-new-target", onChange: () => { redraw(); autosave.save(); } });
      objectives.render();
    };
    redraw();
    redrawUnitFields = redraw;
    addObjective = objectives.add;

    fill(main,
      h("div", { class: "page-heading" }, h("div", {}, heading, autosave.status)),
      copyNote(unit),
      section(
        "u-basics",
        "Unit",
        field("u-title", "Title", bindText(h("input", { type: "text", id: "u-title", class: "wide-input", autocomplete: "off" }), unit, "title", { onEdit, autosave })),
        field("u-grade", "Grade level", grade, "for the standards list"),
      ),
      timelineSection,
      section("u-standards", "Standards", stdBox),
      section("u-objectives", "Objectives", objectives.element),
      section("u-targets", "Learning targets", tgtBox),
      section(
        "u-materials",
        "Materials and links",
        field("u-materials-field", "Materials and prep", bindText(h("textarea", { id: "u-materials-field", rows: 3 }), unit, "materials", { onEdit, autosave })),
        field("u-links", "Links", bindText(h("textarea", { id: "u-links", rows: 3 }), unit, "links", { onEdit, autosave }), "slides, videos; one per line"),
      ),
      section("u-jobs", "Jobs", workJobsField(unit.id, "unit")),
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", onclick: () => reuseTheUnit() }, "Reuse for another grade… ", keyCaps(keyFor("classwork-reuse-unit"))),
        h("button", { type: "button", onclick: () => duplicateTheUnit() }, "Duplicate unit"),
        h("button", { type: "button", onclick: () => removeUnit() }, "Delete unit…"),
      ),
    );
    refreshTimeline();
  }

  function buildMain() {
    builtUnitId = unit?.id ?? null;
    builtItemId = unit ? null : item?.id ?? null;
    timelineBox = null;
    unitSave = null;
    redrawUnitFields = null;
    addObjective = null;
    // The old item's editor goes with the old main view (otherwise it would
    // try to redraw its dates for an item that's no longer open).
    itemEditor = null;
    itemSave?.flush(); // any typing in it is saved first
    itemSave = null;
    if (unit) {
      buildUnitEditor();
    } else if (item) {
      itemEditor = buildItemEditor(true);
      fill(main, itemEditor.element);
    } else {
      fill(main,
        h("h1", { class: "visually-hidden" }, "Plans"), // the tab already says it
        h("p", {}, "Plan a unit once (its classwork laid out over class days), then schedule it for any class. Any classwork can be dragged into a unit (as a copy), or go straight onto a class’s day."),
        h(
          "div",
          { class: "button-row" },
          h("button", { type: "button", onclick: () => view.newUnit() }, "+ New unit ", keyCaps(keyFor("classwork-new-unit"))),
          h("button", { type: "button", onclick: () => view.newStandalone() }, "+ New classwork ", keyCaps(keyFor("classwork-new-standalone"))),
        ),
      );
    }
    if (focusWhenBuilt) {
      const id = focusWhenBuilt;
      focusWhenBuilt = null;
      queueMicrotask(() => document.getElementById(id)?.focus());
    }
  }

  // ── Selecting ──────────────────────────
  async function openUnit(id) {
    await flushAll();
    await setSetting(SELECTION, { unitId: id, itemId: null });
  }

  // Open a unit with one of its classwork selected (from a folder).
  async function openUnitAt(unitId, itemId) {
    await flushAll();
    // Classwork in the unit that's already open: select it on the timeline
    // right away (reloading the same unit keeps its current selection).
    if (unit?.id === unitId && unitItems.some((i) => i.id === itemId)) return itemSel.only(itemId);
    await setSetting(SELECTION, { unitId, itemId });
  }

  async function openStandalone(id) {
    await flushAll();
    await setSetting(SELECTION, { unitId: null, itemId: id });
  }

  // Open one timeline item's editor (or none).
  function openItemEditor(id) {
    // Keep the list up to date with the item being left, so coming back
    // to it shows its latest values even before the save has finished.
    if (item?.unitId) unitItems = unitItems.map((i) => (i.id === item.id ? { ...item } : i));
    itemSave?.flush(); // finishes in the background; switching happens now
    item = id ? { ...(unitItems.find((i) => i.id === id) ?? {}) } : null;
    if (item && !item.id) item = null;
    itemEditor = item ? buildItemEditor(false) : null;
    if (!item) itemSave = null;
    if (focusWhenBuilt && item) {
      const fieldId = focusWhenBuilt;
      focusWhenBuilt = null;
      queueMicrotask(() => document.getElementById(fieldId)?.focus());
    }
  }

  function onTimelineSelection() {
    const ids = itemSel.list();
    const id = ids.length === 1 ? ids[0] : null;
    if (id !== (item?.id ?? null)) openItemEditor(id);
    refreshTimeline();
    renderLeft();
    renderRight();
    remember();
  }

  // ── Actions ────────────────────────────
  // + Add classwork (I): make new, or copy classwork that already exists
  // (not in a unit, or in another unit). With nothing to copy, straight to new.
  async function addItem() {
    if (!unit) return cantDo(NO_UNIT);
    const others = allItems.filter((i) => i.unitId !== unit.id);
    if (!others.length) return makeNewItem();
    const choice = await openFormDialog({
      title: `Add classwork to ${unitName(unit)}`,
      intro: "Make new classwork, or add a copy of classwork you already have (not in a unit, or in another unit).",
      fields: [],
      submitLabel: "Make new…",
      extraButton: { id: "existing", label: "Add existing…" },
      focusSubmit: true,
    });
    if (!choice) return;
    if (choice.action === "existing") return addExisting(others);
    return makeNewItem();
  }

  async function addExisting(others) {
    const unitTitle = (id) => unitName(units.find((u) => u.id === id) ?? {});
    const typeOptions = [{ value: "", label: "Any type" }, ...ITEM_TYPES.map((t) => ({ value: t.id, label: t.label }))];
    const sorted = [...others].sort((a, b) => (a.unitId ? 1 : 0) - (b.unitId ? 1 : 0) || unitTitle(a.unitId).localeCompare(unitTitle(b.unitId)) || (a.startDay ?? 1) - (b.startDay ?? 1));
    const picked = await openPickDialog({
      title: "Add existing classwork",
      intro: "Each one you tick is copied onto the timeline after the last day. Copies are separate: changing one leaves the original alone.",
      items: sorted.map((i) => ({
        id: i.id,
        label: itemName(i),
        detail: i.unitId ? `${typeLabel(i.type)} · day ${i.startDay}` : typeLabel(i.type),
        group: i.unitId ? unitTitle(i.unitId) : "Not in a unit",
        searchText: `${itemName(i)} ${typeLabel(i.type)} ${i.unitId ? unitTitle(i.unitId) : "no unit"}`,
        type: i.type,
      })),
      filter: { label: "Type", options: typeOptions, value: "", test: (it, value) => !value || it.type === value },
      searchPlaceholder: "Search classwork",
    });
    if (!picked?.length) return;
    const last = unitItems.reduce((max, i) => Math.max(max, i.startDay + i.days - 1), 0);
    await copyOntoTimeline(picked, last + 1);
  }

  async function makeNewItem() {
    const last = unitItems.reduce((max, i) => Math.max(max, i.startDay + i.days - 1), 0);
    await itemSave?.flush();
    const created = await createItem({ unitId: unit.id, startDay: last + 1 || 1 });
    const guide = guidesOn();
    if (!guide) focusWhenBuilt = "i-title";
    selectAfterLoad = created.id;
    if (guide) openItemGuide(created.id);
    await setSetting(SELECTION, { unitId: unit.id, itemId: created.id });
  }

  async function duplicateSelected() {
    await itemSave?.flush();
    const copy = await duplicateItem(item);
    selectAfterLoad = copy.id;
    await setSetting(SELECTION, { unitId: unit?.id ?? null, itemId: copy.id });
    announce("Duplicated. You’re now editing the copy.");
  }

  // ── Color labels ───────────────────────
  // L, then a number: put that label on the selected classwork (or take it
  // off, if all of it has it already).
  function labelTargets() {
    if (unit && itemSel.size) return itemSel.list();
    if (listSel.size > 1) return listSel.list().filter((id) => kindOf.get(id) === "item");
    if (!unit && item) return [item.id];
    return [];
  }

  function armLabel() {
    if (!labels.length) return cantDo("No color labels yet. Add them in Setup → Color labels.");
    if (!labelTargets().length) {
      return cantDo(unit ? "Select classwork on the timeline first. Color labels go on classwork, not on units." : "Select classwork first.");
    }
    announce(`Color label: ${labels.map((l, i) => `${i + 1} ${l.name}`).join(" · ")}`);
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
    const what = ids.length === 1 ? itemName(item?.id === ids[0] ? item : allItems.find((i) => i.id === ids[0]) ?? {}) : `${ids.length} items`;
    announce(on ? `${what}: ${label.name}.` : `${what}: no longer “${label.name}”.`);
  }

  // Delete one or several items, with one confirmation.
  async function removeItems(ids) {
    if (!ids.length) return;
    const one = ids.length === 1 ? (item?.id === ids[0] ? item : unitItems.find((i) => i.id === ids[0])) : null;
    const name = one ? itemName(one) : `${ids.length} items`;
    const ok = await confirmAction({
      title: `Delete ${name}?`,
      message: ["This removes " + (one ? "it" : "them") + " from the " + (unit ? "unit’s timeline." : "classwork list.")],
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
      intro: "This copies the unit and its classwork. Edit the copy for the new grade: its standards, objectives and targets are its own. The original stays as it is.",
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
    announce("Duplicated the unit and its classwork. You’re now editing the copy.");
  }

  async function removeUnit() {
    const ok = await confirmAction({
      title: `Delete ${unitName(unit)}?`,
      message: [`This deletes the unit and its ${unitItems.length} classwork ${unitItems.length === 1 ? "item" : "items"}. Learning targets stay in your library.`],
      confirmLabel: "Delete unit",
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
    if (!unit) return cantDo(NO_UNIT);
    if (!unitItems.length) return cantDo("This unit has no classwork yet. Press {key:classwork-add-item} to add some.");
    itemSel.step(direction, extend);
    restoreFocus(timelineBox, itemSel);
  }

  // Move or resize every selected item. A group moving earlier stops
  // when its first item reaches day 1, so the items keep their spacing.
  function nudge({ start = 0, length = 0 }) {
    const ids = itemSel.list();
    if (!unit) return cantDo(NO_UNIT);
    if (!ids.length) return cantDo("Select classwork on the timeline first (↑ ↓).");
    const records = ids.map((id) => (item?.id === id ? item : unitItems.find((i) => i.id === id))).filter(Boolean);
    if (start < 0 && records.some((r) => r.startDay + start < 1)) return cantDo("Already on day 1.");
    if (length < 0 && records.every((r) => r.days <= 1)) return cantDo("Already one day long.");
    for (const r of records) {
      if (start) delete r.row; // its place among the new day's classwork goes back to class order
      r.startDay += start;
      r.days = Math.max(1, r.days + length);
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
    restoreFocus(timelineBox, itemSel);
  }

  // Change the order of classwork that starts on the same day, by dragging
  // a row up or down or with Alt+↑/↓. The day's whole order is saved
  // (item.row on each), in one Undo step.
  const currentOf = (id) => (item?.id === id ? item : unitItems.find((i) => i.id === id));
  const sameDayRows = (day) => unitItems.map((i) => currentOf(i.id)).filter((i) => (i.startDay ?? 1) === day).sort(timelineOrder);
  function setRowOrder(rows) {
    rows.forEach((r, i) => (r.row = i));
    unitItems = unitItems.map((i) => currentOf(i.id)).sort(timelineOrder);
    saveItems(rows.map((r) => ({ ...r })));
    refreshTimeline();
    restoreFocus(timelineBox, itemSel);
  }
  function placeRow(id, targetId, after) {
    const moving = currentOf(id);
    const target = currentOf(targetId);
    if (!moving || !target || moving === target) return;
    const day = moving.startDay ?? 1;
    if ((target.startDay ?? 1) !== day) {
      return cantDo(`Dragging up or down changes the order of classwork that starts on the same day. “${itemName(moving)}” starts on day ${day}; {key:classwork-earlier} and {key:classwork-later} move it to another day.`);
    }
    const rows = sameDayRows(day).filter((r) => r !== moving);
    rows.splice(rows.indexOf(target) + (after ? 1 : 0), 0, moving);
    setRowOrder(rows);
  }
  function moveRow(direction) {
    if (!unit) return cantDo(NO_UNIT);
    const ids = itemSel.list();
    if (!ids.length) return cantDo("Select classwork on the timeline first ({key:classwork-prev-item} {key:classwork-next-item}).");
    if (ids.length > 1) return cantDo("Select just one piece of classwork to move it up or down.");
    const moving = currentOf(ids[0]);
    const day = moving.startDay ?? 1;
    const rows = sameDayRows(day);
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
    [units, standalone, standards, packs, freshTargets, classes, schedule, placements, folders, allItems, savedSource, labels, bands] = await Promise.all([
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
    ]);
    // The remembered view or folder, on first opening only (later loads
    // might read it before a new choice is saved). A deleted folder: none.
    if (!sourceRestored) {
      sourceRestored = true;
      if (savedSource && sources().some((x) => x.id === savedSource)) sourceId = savedSource;
    } else if (sourceId && !sources().some((x) => x.id === sourceId)) sourceId = null;
    // Update the target list in place, so fields drawn earlier see new targets.
    targets.splice(0, targets.length, ...freshTargets);
    // Open what was open last; if it's gone, the newest unit (or standalone item).
    const wanted = (await getSetting(SELECTION)) ?? {};
    let nextUnit = wanted.unitId ? units.find((u) => u.id === wanted.unitId) ?? null : null;
    let nextItem = !wanted.unitId && wanted.itemId ? standalone.find((i) => i.id === wanted.itemId) ?? null : null;
    if (!nextUnit && !nextItem) {
      nextUnit = units[0] ?? null;
      nextItem = nextUnit ? null : standalone[0] ?? null;
    }

    unitItems = nextUnit ? await listItems(nextUnit.id) : [];

    const mainChanged = forceRebuild || (nextUnit?.id ?? null) !== builtUnitId || (!nextUnit && (nextItem?.id ?? null) !== builtItemId);
    if (mainChanged) {
      unit = nextUnit ? { ...nextUnit } : null;
      item = nextItem ? { ...nextItem } : null;
      itemSel.only(null, { silent: true }); // a new unit starts with nothing selected
      buildMain();
    }
    // Keep the left list's selection on what's open (unless several are selected).
    if (listSel.size <= 1) listSel.only(unit?.id ?? item?.id ?? null, { silent: true });

    // Which timeline item is selected (inside a unit).
    if (unit) {
      // The page owns the selection while it's open. The remembered item
      // is used only when the unit is first shown (e.g. reopening the app),
      // and an item just added or copied is opened once it has loaded.
      itemSel.prune();
      const openId = mainChanged ? wanted.itemId : selectAfterLoad;
      const toOpen = openId ? unitItems.find((i) => i.id === openId) : null;
      if (toOpen) {
        selectAfterLoad = null;
        itemSel.only(toOpen.id, { silent: true });
        openItemEditor(toOpen.id);
      } else if (item && !unitItems.some((i) => i.id === item.id)) {
        openItemEditor(null); // the open item was deleted
      }
      refreshTimeline();
    }
    if (!mainChanged) redrawUnitFields?.(); // e.g. a target just added
    itemEditor?.refreshDates(); // e.g. just scheduled or shifted
    renderLeft();
    renderRight();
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
  // Double-click on the timeline (or Shift+E): every field of the classwork
  // at once, in a big window. Saves what's typed in the side panel first.
  async function editLarge(id) {
    await flushAll();
    await openItemGuide(id, { allAtOnce: true });
  }

  async function editUnitLarge(id) {
    await flushAll();
    await openUnitGuide(id, { allAtOnce: true });
  }

  const onPageHide = () => (main.isConnected ? flushAll() : window.removeEventListener("pagehide", onPageHide));
  window.addEventListener("pagehide", onPageHide);

  return {
    leftBox,
    main,
    refresh,
    flushAll,
    async newUnit() {
      await flushAll();
      await startNewUnit();
    },
    async newStandalone() {
      await flushAll();
      await startNewStandalone();
    },
    addItem,
    addObjective: () => {
      if (addObjective) return addObjective();
      return cantDo(item ? "Objectives belong to units; this classwork isn’t in one. Open a unit first." : "Open a unit first, or press {key:classwork-new-unit} to make one.");
    },
    stepItem,
    nudge,
    moveRow,
    // ⌫ outside the lists (which handle it themselves): the highlighted
    // classwork on the timeline, wherever the focus is (after a guide
    // closes, the new classwork is highlighted but the focus isn't on it);
    // with none highlighted, the open unit (or the open standalone
    // classwork). Each asks first.
    removeSelected: () => {
      const inRightPanel = Boolean(document.activeElement?.closest("#right-panel-body"));
      if (unit && itemSel.size) return removeItems(itemSel.list());
      // A folder is selected (and nothing in its list): delete the folder.
      // It asks first; the units and classwork in it stay.
      if (isUserFolder(currentSource()) && folderActive && !inRightPanel && !lists.contains(document.activeElement)) return removeFolder(currentSource());
      if (unit) return removeUnit();
      if (item) return removeItems([item.id]);
      return cantDo("Select a unit or classwork first.");
    },
    reuseUnit: () => reuseTheUnit(),
    editLarge: () => (item ? editLarge(item.id) : unit ? editUnitLarge(unit.id) : cantDo("Open a unit or classwork first (click it in the list or on the timeline).")),
    editScoring: () => (itemEditor ? itemEditor.editScoring() : cantDo("Open a classwork item first (click it on the timeline or in the list).")),
    schedule: () => (unit ? scheduleUnitFlow() : item ? scheduleStandaloneFlow() : cantDo("Open a unit or classwork first.")),
    // Shift+P: one sheet (two slips) of each selected do-now or exit ticket.
    printSlips: async () => {
      await flushAll(); // print what was just typed
      // The open classwork's editor holds the newest copy of it.
      const latest = (id) => (item?.id === id ? item : unitItems.find((i) => i.id === id));
      const picked = unit && itemSel.size ? itemSel.list().map(latest).filter(Boolean) : item ? [item] : [];
      const slips = picked.filter((i) => SLIP_TYPES.includes(i.type));
      if (!slips.length)
        return cantDo(picked.length ? "Slips are for do-nows and exit tickets. Select one on the timeline first." : "Select a do-now or exit ticket first (click it on the timeline or in the list).");
      printSlips(slips.map((i) => slipFor(i, targets)));
    },
    addToFolder: () => addToFolderFlow(),
    armLabel,
  };
}

const NO_UNIT_TO_REUSE = "Open a unit first: click it in the Units list, then press {key:classwork-reuse-unit} to copy it for another grade.";
const NO_UNIT = "Open a unit first (or {key:classwork-new-standalone} for classwork not in a unit).";

export const classworkPage = {
  path: "classwork",
  cheatSheet: [
    {
      title: "Making",
      rows: [
        { ids: ["classwork-new-unit"], text: "New unit" },
        { ids: ["classwork-add-item"], text: "Add classwork to the open unit" },
        { ids: ["classwork-add-objective"], text: "Add an objective to the open unit" },
        { ids: ["classwork-new-standalone"], text: "New classwork, not in a unit" },
        { ids: ["classwork-reuse-unit"], text: "Reuse the open unit for another grade (a copy that remembers its original)" },
      ],
    },
    {
      title: "The selected item",
      rows: [
        { ids: ["classwork-edit-large"], text: "Edit everything at once, in a big window (or double-click it on the timeline)" },
        { ids: ["classwork-edit-scoring"], text: "Edit its rubric or scale" },
        { ids: ["classwork-schedule"], text: "Schedule it for classes" },
        { ids: ["classwork-print-slips"], text: "Print a do-now or exit ticket as slips (two half pages on a sheet)" },
        { ids: ["classwork-add-to-folder"], text: "Put it in folders (it stays where it is too)" },
        { ids: ["classwork-label"], text: "Color label: L, then the label’s number (several selected: all of them)" },
        { ids: ["classwork-delete-item"], text: "Delete it (the highlighted classwork; with none highlighted, the selected folder or the whole unit)" },
      ],
    },
    {
      title: "Timeline",
      rows: [
        { ids: ["classwork-prev-item", "classwork-next-item"], text: "Previous / next item" },
        { ids: ["classwork-extend-up", "classwork-extend-down"], text: "Select the previous / next item too" },
        { ids: ["classwork-earlier", "classwork-later"], text: "Move a day earlier / later" },
        { ids: ["classwork-row-up", "classwork-row-down"], text: "Move up / down among classwork starting the same day" },
        { ids: ["classwork-shorter", "classwork-longer"], text: "A day shorter / longer" },
      ],
    },
  ],
  aliases: ["assignments"], // the tab's old name
  title: "Plans",
  glyph: "✎",
  shortcut: "p",
  actions: [
    { id: "classwork-new-unit", key: "n", label: "+ New unit", description: "New unit", run: () => view?.newUnit() },
    { id: "classwork-add-item", key: "i", label: "+ Add classwork", description: "Add classwork to the open unit", run: () => view?.addItem() },
    { id: "classwork-add-objective", key: "o", label: "+ Add objective", description: "Add an objective to the open unit", run: () => view?.addObjective(), toolbar: false },
    { id: "classwork-new-standalone", key: "Shift+N", label: "+ Classwork", description: "New classwork, not in a unit", run: () => view?.newStandalone() },
    { id: "classwork-reuse-unit", key: "Shift+R", label: "Reuse for another grade…", description: "Copy the open unit and its classwork for another grade", run: () => view?.reuseUnit(), toolbar: false },
    { id: "classwork-add-to-folder", key: "f", label: "Add to folder…", description: "Add the selected (or open) unit or classwork to folders", run: () => view?.addToFolder() },
    { id: "classwork-schedule", key: "Shift+S", label: "Schedule…", description: "Schedule the open unit (or classwork) for classes", run: () => view?.schedule() },
    { id: "classwork-print-slips", key: "Shift+P", label: "Print slips…", description: "Print the selected do-now or exit ticket as half-page slips", run: () => view?.printSlips() },
    { id: "classwork-label", key: "l", label: "Color label", description: "Color label: L, then the label’s number", run: () => view?.armLabel(), toolbar: false },
    { id: "classwork-edit-large", key: "Shift+E", label: "Edit all…", description: "Edit the open classwork (or unit) with every field at once", run: () => view?.editLarge(), toolbar: false },
    { id: "classwork-edit-scoring", key: "e", label: "Edit rubric", description: "Edit the selected classwork’s rubric or scale", run: () => view?.editScoring() },
    { id: "classwork-next-item", key: "ArrowDown", description: "Next item on the timeline", run: () => view?.stepItem(1), toolbar: false },
    { id: "classwork-prev-item", key: "ArrowUp", description: "Previous item on the timeline", run: () => view?.stepItem(-1), toolbar: false },
    { id: "classwork-row-up", key: "Alt+ArrowUp", description: "Move the item up among classwork starting the same day", run: () => view?.moveRow(-1), toolbar: false },
    { id: "classwork-row-down", key: "Alt+ArrowDown", description: "Move the item down among classwork starting the same day", run: () => view?.moveRow(1), toolbar: false },
    { id: "classwork-later", key: "ArrowRight", description: "Move the item a day later", run: () => view?.nudge({ start: 1 }), toolbar: false },
    { id: "classwork-earlier", key: "ArrowLeft", description: "Move the item a day earlier", run: () => view?.nudge({ start: -1 }), toolbar: false },
    { id: "classwork-longer", key: "Shift+ArrowRight", description: "Make the item a day longer", run: () => view?.nudge({ length: 1 }), toolbar: false },
    { id: "classwork-shorter", key: "Shift+ArrowLeft", description: "Make the item a day shorter", run: () => view?.nudge({ length: -1 }), toolbar: false },
    { id: "classwork-extend-down", key: "Shift+ArrowDown", description: "Add the next item to the selection", run: () => view?.stepItem(1, true), toolbar: false },
    { id: "classwork-extend-up", key: "Shift+ArrowUp", description: "Add the previous item to the selection", run: () => view?.stepItem(-1, true), toolbar: false },
    { id: "classwork-delete-item", key: "Backspace", description: "Delete the selected items, the selected folder, or the open unit", run: () => view?.removeSelected(), toolbar: false },
  ],
  render: ({ showDetail }) => {
    view?.flushAll(); // save anything left from a previous visit
    view = createView(showDetail);
    view.refresh();
    return {
      leftTitle: "Classwork",
      left: view.leftBox,
      main: view.main,
      rightTitle: "Details",
      right: h("p", { class: "muted" }, "Select a unit or classwork."),
    };
  },
};
