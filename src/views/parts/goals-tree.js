// A folder's learning goals as a tree (Jesse, 2026-12-11): planning goes
// standard → objectives → learning targets (or success criteria).
//
//   VA:Cr1.1.5  Combine ideas…            ×
//   │ Students will plan a coil pot…     ×
//   │   ✓ I can sketch three ideas…      ×
//   │   [ I can… ]  Library…
//   │ + Objective for VA:Cr1.1.5
//
// Choose standards… (chooseButton) sits in the header above the tree,
// wherever the page puts it.
//
// Each objective comes from one standard, and each target goes with one
// objective. Another standard starts another tree. Every box grows with
// its text, so everything can be read and changed in place. The tree is in
// the folder's Learning goals window (folder-windows.js).
//
// Targets live in the library: changing one's wording here changes it
// wherever it's used (Library… has a × for rewriting it only in some places).
//
// Stored as before (unit.standardIds, unit.targetIds, unit.objectives with
// one standard each), so printing, slides, rubrics and grading read it as
// they always have. Older objectives with no standard, and targets with no
// objective, show in "Not placed yet" until moved.
//
// Objectives and targets are tiles that can be dragged by their ⠿ handle
// (Jesse, 2026-12-13; replaces the "Put under" and "From standard" menus):
// a target onto another objective or between targets, an objective onto
// another standard or between objectives. The keyboard does the same with
// the timeline's move up / down keys (classwork-row-up / -down), one step
// at a time, from the tile's box or its handle.

import { h, fill, autoGrow, enterSaves } from "../../ui/dom.js";
import { cantDo, announce } from "../../ui/toolbar.js";
import { keyFor, keyName } from "../../ui/keyboard.js";
import { keyText, keyCaps } from "../../ui/dom.js";
import { confirmAction } from "../../ui/confirm.js";
import { newObjective, saveTarget, saveUnit, saveUnitWithNewTarget } from "../../data/classwork.js";
import { newId } from "../../data/db.js";
import { words } from "../../data/target-words.js";
import { chooseStandards } from "./standards-field.js";
import { chooseTargets } from "./target-library.js";

// Whether the mouse button is down: clicking off a "new target" box adds the
// target once the click is finished, because adding it redraws the tree and
// what was being clicked would be lost.
let pointerDown = false;
document.addEventListener("pointerdown", () => (pointerDown = true), true);
for (const name of ["pointerup", "dragend"]) document.addEventListener(name, () => (pointerDown = false), true);
function afterClick(run) {
  if (!pointerDown) return setTimeout(run, 0);
  const events = ["pointerup", "dragend"]; // a drag ends with dragend instead
  const done = () => {
    for (const name of events) document.removeEventListener(name, done, true);
    setTimeout(run, 0);
  };
  for (const name of events) document.addEventListener(name, done, true);
}

// unit: the folder (changed in place). standards, packs, targets: lists
// (targets is the library, kept up to date by the page). autosave: the
// folder's. checkFor(targetId): the newest class check on a target,
// { text, title } or null, shown beside it. Returns { element, chooseButton, render, reload, addObjective, flush }.
export function goalsTree({ unit, standards, packs, targets, autosave, checkFor = () => null }) {
  const element = h("div", { class: "goals-tree" });
  const pending = new Map(); // target id → wording typed but not saved yet
  const timers = new Map();
  // The "new target" boxes are kept across redraws, so letters typed while
  // the last one is saved aren't lost.
  const newBoxes = new Map(); // objective id → its box
  let shapeKey = null;

  // Adding, removing and moving are each their own Undo step (label), apart
  // from typing (the autosave's).
  let steps = Promise.resolve();
  const changed = (focusId = null, label = "Learning goals") => {
    shapeKey = null; // the shape changed: draw it again
    render();
    steps = Promise.all([steps, autosave.flush()]).then(() => saveUnit({ ...unit }, { label }));
    if (focusId) document.getElementById(focusId)?.focus();
  };

  // After Undo put the folder back: draw everything again from it.
  function reload() {
    for (const t of timers.values()) clearTimeout(t);
    pending.clear();
    newBoxes.clear();
    shapeKey = null;
    render();
  }

  // Backspace in an empty box takes the objective or target away. (Not while
  // the key is held down: that's still emptying the box.) remove() gets the
  // wording from before it was emptied, to keep, so Undo brings it all back.
  function emptyRemoves(box, remove) {
    let before = box.value;
    box.addEventListener("focus", () => (before = box.value));
    box.addEventListener("keydown", (e) => {
      if (!["Backspace", "Delete"].includes(e.key) || box.value || e.repeat || e.isComposing) return;
      e.preventDefault();
      const boxes = [...element.querySelectorAll("textarea:not(.goals-new)")];
      const at = boxes.indexOf(box);
      const nextId = (boxes[at - 1] ?? boxes[at + 1])?.id;
      remove(before, () => {
        const el = document.getElementById(nextId);
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
    });
  }

  const std = (id) => standards.find((s) => s.id === id);
  const tgt = (id) => targets.find((t) => t.id === id);
  const textOf = (t) => pending.get(t.id) ?? t.text;
  const unitStandards = () => unit.standardIds.map(std).filter(Boolean);
  const placed = () => new Set(unit.objectives.flatMap((o) => o.targetIds));
  // Where an unplaced target belongs: its own standard, if the folder has it.
  const homeOf = (t) => t.standardIds?.find((id) => unit.standardIds.includes(id)) ?? null;

  // ── Drawing ──
  // The tree is drawn again only when its shape changes (a standard,
  // objective or target added, moved or removed). A save while typing
  // only refreshes the wording of boxes not being typed in, so the cursor
  // stays put.
  function render() {
    const key = JSON.stringify([unit.standardIds, unit.targetIds, unit.objectives.map((o) => [o.id, o.standardIds, o.targetIds]), unit.targetIds.map((id) => Boolean(tgt(id))), unit.targetIds.map((id) => checkFor(id)?.text ?? "")]);
    if (key === shapeKey) return refreshText();
    shapeKey = key;
    const active = document.activeElement;
    const focusId = element.contains(active) ? active.id : null;
    const sel = focusId && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
    const loose = unit.targetIds.filter((id) => !placed().has(id)).map(tgt).filter(Boolean);
    const homeless = unit.objectives.filter((o) => !o.standardIds.length);
    const strays = loose.filter((t) => !homeOf(t));
    fill(
      element,
      unitStandards().length
        ? h("ol", { class: "goals-standards" }, unitStandards().map((s) => standardBranch(s, loose.filter((t) => homeOf(t) === s.id))))
        : h("p", { class: "muted" }, "Start with a standard, then write objectives for it."),
      homeless.length || strays.length ? notPlaced(homeless, strays) : null,
    );
    if (focusId) {
      const el = document.getElementById(focusId);
      el?.focus({ preventScroll: true });
      if (sel && el?.setSelectionRange) el.setSelectionRange(...sel);
    }
  }

  function refreshText() {
    for (const box of element.querySelectorAll("textarea[data-objective]")) {
      const o = unit.objectives.find((x) => x.id === box.dataset.objective);
      if (o && box !== document.activeElement && box.value !== o.text) box.value = o.text;
    }
    for (const box of element.querySelectorAll("textarea[data-target]")) {
      const t = tgt(box.dataset.target);
      if (t && box !== document.activeElement && box.value !== textOf(t)) box.value = textOf(t);
    }
  }

  function standardBranch(s, loose) {
    const objectives = unit.objectives.filter((o) => o.standardIds[0] === s.id);
    return h(
      "li",
      { class: "goals-standard", "data-standard": s.id },
      h(
        "div",
        { class: "goals-row goals-standard-head" },
        h("p", {}, h("strong", { class: "goals-code" }, s.code), " ", h("span", { class: "goals-standard-text" }, s.text)),
        removeButton(`Remove standard ${s.code}`, () => removeStandard(s)),
      ),
      h(
        "ol",
        { class: "goals-objectives" },
        objectives.map(objectiveBranch),
        h("li", { class: "goals-add" }, h("button", { type: "button", class: "small-button", "aria-label": `+ Objective for ${s.code}`, onclick: () => addObjective(s.id) }, "+ Objective ", keyCaps("classwork-add-objective"))),
      ),
      loose.length
        ? h(
            "div",
            { class: "goals-loose", "data-loose": s.id },
            h("p", { class: "label" }, `${words().Shorts} not under an objective`),
            objectives.length ? null : h("p", { class: "small muted goals-place" }, `Add an objective for ${s.code} to put it under.`),
            h("ul", { class: "goals-targets" }, loose.map((t) => targetLeaf(t, null))),
          )
        : null,
    );
  }

  function objectiveBranch(o) {
    const box = autoGrow(h("textarea", { id: `goal-obj-${o.id}`, rows: 1, "data-objective": o.id, placeholder: "Students will…", "aria-label": "Objective" }));
    box.value = o.text;
    box.addEventListener("input", () => {
      o.text = box.value;
      autosave.changed();
    });
    box.addEventListener("change", () => autosave.flush());
    emptyRemoves(box, async (before, focusNext) => {
      if (o.targetIds.length && !(await confirmRemoveObjective(o))) return;
      if (before !== o.text) {
        o.text = before;
        await autosave.save();
      }
      dropObjective(o);
      focusNext();
    });
    // Enter moves on to the objective's targets (Shift+Enter: a new line).
    enterSaves(box, () => {
      autosave.flush();
      document.getElementById(`goal-new-${o.id}`)?.focus();
    });
    return h(
      "li",
      { class: "goals-objective", "data-objective-tile": o.id },
      h("div", { class: "goals-row goals-tile" }, handle("objective", o.id, "Move objective"), box, removeButton("Remove objective", () => removeObjective(o))),
      h("ul", { class: "goals-targets" }, o.targetIds.map(tgt).filter(Boolean).map((t) => targetLeaf(t, o)), o.standardIds.length ? newTargetRow(o) : null),
    );
  }

  // The newest class check on a target: "60% · Dec 9" (Got it).
  function checked(t) {
    const c = checkFor(t.id);
    return c ? h("span", { class: "goals-got num muted small", title: c.title }, h("span", { class: "visually-hidden" }, "Got it "), c.text) : null;
  }

  function targetLeaf(t, o) {
    const box = autoGrow(h("textarea", { id: `goal-tgt-${o?.id ?? "loose"}-${t.id}`, rows: 1, "data-target": t.id, "aria-label": words().One }));
    box.value = textOf(t);
    box.addEventListener("input", () => {
      pending.set(t.id, box.value);
      clearTimeout(timers.get(t.id));
      timers.set(t.id, setTimeout(() => saveWording(t.id), 400));
    });
    box.addEventListener("change", () => saveWording(t.id));
    emptyRemoves(box, async (before, focusNext) => {
      clearTimeout(timers.get(t.id));
      pending.delete(t.id);
      const now = tgt(t.id);
      if (now && before.trim() && now.text !== before) {
        now.text = before; // the library keeps its whole wording
        await saveTarget(now);
      }
      removeTarget(t);
      focusNext();
    });
    box.addEventListener("blur", () => {
      if (!box.value.trim()) box.value = tgt(t.id)?.text ?? t.text; // never saved empty
    });
    enterSaves(box, () => {
      saveWording(t.id);
      document.getElementById(o ? `goal-new-${o.id}` : box.id)?.focus();
    });
    return h(
      "li",
      { class: "goals-target", "data-target-tile": t.id, "data-in": o?.id ?? "" },
      h(
        "div",
        { class: "goals-row goals-tile" },
        handle("target", t.id, `Move ${words().short}`),
        box,
        checked(t),
        removeButton(`Remove ${words().short} from this folder`, () => removeTarget(t)),
      ),
    );
  }

  function newTargetRow(o) {
    if (!newBoxes.has(o.id)) newBoxes.set(o.id, makeNewBox(o));
    return h(
      "li",
      { class: "goals-target goals-target-new" },
      h("div", { class: "goals-row" }, h("span", { class: "goals-check", "aria-hidden": "true" }, "+"), newBoxes.get(o.id), h("button", { type: "button", class: "small-button goals-library", onclick: () => fromLibrary(o) }, "Library…")),
    );
  }

  function makeNewBox(o) {
    const w = words();
    const box = autoGrow(h("textarea", { id: `goal-new-${o.id}`, rows: 1, class: "goals-new", placeholder: "I can…", "aria-label": `New ${w.short} for this objective (Enter adds it)` }));
    enterSaves(box, () => addTyped(o));
    // Clicking off (or Tab, or Esc) adds it too. Not when the box still has
    // the keyboard: that's a redraw, or another window or tab in front.
    box.addEventListener("blur", () =>
      afterClick(() => {
        if (box.isConnected && document.activeElement !== box) addTyped(o);
      }),
    );
    return box;
  }

  // Add what's typed in an objective's "new target" box.
  let adding = Promise.resolve();
  function addTyped(o) {
    const box = newBoxes.get(o.id);
    const text = box?.value.trim();
    if (!text) return adding;
    box.value = "";
    box.fit?.();
    adding = adding.then(async () => {
      await Promise.all([steps, autosave.flush()]);
      const saved = { id: newId(), text, standardIds: [...o.standardIds] };
      targets.push(saved);
      unit.targetIds = [...unit.targetIds, saved.id];
      o.targetIds = [...o.targetIds, saved.id];
      // Ready for the next one, unless the keyboard left the box meanwhile.
      const save = saveUnitWithNewTarget({ ...unit }, saved);
      shapeKey = null;
      render();
      await save;
    });
    return adding;
  }

  function notPlaced(homeless, strays) {
    return h(
      "div",
      { class: "goals-loose goals-unplaced" },
      h("p", { class: "label" }, "Not placed yet"),
      homeless.length ? h("ol", { class: "goals-objectives" }, homeless.map(objectiveBranch)) : null,
      strays.length ? h("ul", { class: "goals-targets" }, strays.map((t) => targetLeaf(t, null))) : null,
    );
  }

  const removeButton = (label, onclick) => h("button", { type: "button", class: "note-delete goals-remove", "aria-label": label, title: label, onclick }, "×");
  const short = (text) => (text.trim().length > 60 ? `${text.trim().slice(0, 57)}…` : text.trim());

  // ── Changes ──
  async function saveWording(id) {
    clearTimeout(timers.get(id));
    const text = pending.get(id);
    const t = tgt(id);
    if (text === undefined || !t) return;
    if (!text.trim()) return; // left as it was (see blur)
    t.text = text;
    await saveTarget(t);
    if (pending.get(id) === text) pending.delete(id);
  }

  // Before leaving the page: wording still waiting is saved, and a target
  // typed but not added yet is added (not when only switching to another tab
  // or window, which may be in the middle of a sentence).
  async function flush() {
    if (document.visibilityState !== "hidden") for (const o of [...unit.objectives]) addTyped(o);
    await Promise.all([adding, ...[...pending.keys()].map(saveWording)]);
    await steps;
    await autosave.flush();
  }

  function addStandards() {
    chooseStandards({ record: unit, standards, packs, onChange: () => changed(null, "Choose standards") });
  }

  // O, or "+ Objective for …": under the standard the keyboard is in, or
  // the first one.
  function addObjective(standardId = null) {
    const here = document.activeElement?.closest?.(".goals-standard")?.dataset.standard;
    const sid = standardId ?? (element.contains(document.activeElement) ? here : null) ?? unit.standardIds[0];
    if (!sid) return cantDo("Choose a standard first: each objective comes from one. Use “Choose standards…” at the top of the learning goals.");
    const o = newObjective();
    o.standardIds = [sid];
    unit.objectives.push(o);
    changed(`goal-obj-${o.id}`, "Add objective");
  }

  async function fromLibrary(o) {
    await addTyped(o); // what's typed is added first, so it's ticked in the list
    const mine = o.standardIds.map(std).filter(Boolean);
    const picked = await chooseTargets({
      mine,
      targets,
      selected: o.targetIds,
      record: unit,
      title: `${words().Many} for this objective`,
      intro: `From your library, for ${mine.map((s) => s.code).join(", ")}. Ticking one that’s under another objective moves it here. × takes one out of your library.`,
    });
    if (picked) {
      const gone = o.targetIds.filter((id) => !picked.includes(id));
      for (const other of unit.objectives) if (other !== o) other.targetIds = other.targetIds.filter((id) => !picked.includes(id));
      // Kept in their order (a rewritten one keeps its place); new ones last.
      o.targetIds = [...o.targetIds.filter((id) => picked.includes(id)), ...picked.filter((id) => !o.targetIds.includes(id))];
      unit.targetIds = [...unit.targetIds.filter((id) => !gone.includes(id)), ...picked.filter((id) => !unit.targetIds.includes(id))];
    }
    changed(`goal-new-${o.id}`); // also after one was taken out of the library
  }

  async function removeStandard(s) {
    const objectives = unit.objectives.filter((o) => o.standardIds[0] === s.id);
    const ids = objectives.flatMap((o) => o.targetIds);
    if (objectives.length) {
      const ok = await confirmAction({
        title: `Take ${s.code} off this folder?`,
        message: `Its ${objectives.length === 1 ? "objective" : `${objectives.length} objectives`}${ids.length ? ` and ${words().count(ids.length)}` : ""} go too. ({key:undo} brings them back.)`,
        confirmLabel: "Remove",
      });
      if (!ok) return;
    }
    unit.standardIds = unit.standardIds.filter((id) => id !== s.id);
    unit.objectives = unit.objectives.filter((o) => !objectives.includes(o));
    unit.targetIds = unit.targetIds.filter((id) => !ids.includes(id));
    changed(null, "Remove standard");
  }

  const confirmRemoveObjective = (o) =>
    confirmAction({
      title: "Remove this objective?",
      message: o.targetIds.length
        ? `Its ${words().count(o.targetIds.length)} stay in the folder, under “${words().Shorts} not under an objective”. ({key:undo} brings it back.)`
        : "({key:undo} brings it back.)",
      confirmLabel: "Remove",
    });
  async function removeObjective(o) {
    if ((o.text.trim() || o.targetIds.length) && !(await confirmRemoveObjective(o))) return;
    dropObjective(o);
  }
  function dropObjective(o) {
    unit.objectives = unit.objectives.filter((x) => x.id !== o.id);
    changed(null, "Remove objective");
  }

  // Off this folder only; it stays in the library (Library… has its ×).
  function removeTarget(t) {
    unit.targetIds = unit.targetIds.filter((id) => id !== t.id);
    for (const o of unit.objectives) o.targetIds = o.targetIds.filter((id) => id !== t.id);
    changed(null, "Remove target");
  }

  // ── Moving tiles: drag by the handle, or the move up / down keys ──
  const DRAG_TYPE = "application/x-bookended-goal";
  let drag = null; // { kind: "objective" | "target", id }
  let spotShown = null;

  const handleId = (kind, id) => `goal-handle-${kind}-${id}`;
  function handle(kind, id, label) {
    const tip = `${label}: drag it, or ${keyText("classwork-row-up")} / ${keyText("classwork-row-down")}`;
    const button = h("button", { type: "button", id: handleId(kind, id), class: "goals-handle", draggable: "true", "aria-label": tip, title: tip }, "⠿");
    button.addEventListener("dragstart", (e) => {
      drag = { kind, id };
      e.dataTransfer.setData(DRAG_TYPE, id);
      e.dataTransfer.effectAllowed = "move";
      const tile = button.closest(".goals-tile");
      if (tile) e.dataTransfer.setDragImage(tile, 8, 8);
      // After the drag has begun (changing the source at dragstart can cancel it in Chrome).
      setTimeout(() => drag && tile?.classList.add("is-dragging"), 0);
    });
    button.addEventListener("dragend", () => {
      drag = null;
      showSpot(null);
      element.querySelector(".is-dragging")?.classList.remove("is-dragging");
    });
    return button;
  }

  // Where a drop at this point would put the dragged tile:
  // { el, where: "before" | "after" | "into", ... } or null.
  function dropSpot(e) {
    const at = e.target instanceof Element ? e.target : null;
    if (!at || !drag) return null;
    const half = (el) => (e.clientY < el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 ? "before" : "after");
    if (drag.kind === "target") {
      const leaf = at.closest("[data-target-tile]");
      if (leaf) {
        if (leaf.dataset.targetTile === drag.id) return null;
        return { el: leaf, where: half(leaf), objectiveId: leaf.dataset.in || null, nextTo: leaf.dataset.targetTile };
      }
      const branch = at.closest("[data-objective-tile]");
      if (branch) return { el: branch, where: "into", objectiveId: branch.dataset.objectiveTile };
      const loose = at.closest(".goals-loose");
      if (loose) return { el: loose, where: "into", objectiveId: null };
      return null;
    }
    const moving = unit.objectives.find((o) => o.id === drag.id);
    const branch = at.closest("[data-objective-tile]");
    if (branch) {
      const o = unit.objectives.find((x) => x.id === branch.dataset.objectiveTile);
      if (!o || o === moving || !o.standardIds.length) return null;
      return { el: branch, where: half(branch.querySelector(".goals-row")), standardId: o.standardIds[0], nextTo: o.id };
    }
    const standard = at.closest(".goals-standard");
    if (standard) return { el: standard, where: "into", standardId: standard.dataset.standard };
    return null;
  }

  function showSpot(spot) {
    if (spotShown) spotShown.classList.remove("drop-before", "drop-after", "drop-into");
    spotShown = spot?.el ?? null;
    spotShown?.classList.add(`drop-${spot.where}`);
  }

  element.addEventListener("dragover", (e) => {
    if (!drag) return;
    const spot = dropSpot(e);
    showSpot(spot);
    if (!spot) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  });
  element.addEventListener("dragleave", (e) => {
    if (drag && !element.contains(e.relatedTarget)) showSpot(null);
  });
  element.addEventListener("drop", (e) => {
    if (!drag) return;
    e.preventDefault(); // never drop text into a box
    const spot = dropSpot(e);
    const { kind, id } = drag;
    showSpot(null);
    if (!spot) return;
    if (kind === "target") {
      const list = spot.objectiveId ? unit.objectives.find((o) => o.id === spot.objectiveId)?.targetIds.filter((x) => x !== id) ?? [] : [];
      const at = spot.nextTo && spot.objectiveId ? list.indexOf(spot.nextTo) + (spot.where === "after" ? 1 : 0) : list.length;
      putTarget(id, spot.objectiveId, at);
    } else {
      const list = unit.objectives.filter((o) => o.standardIds[0] === spot.standardId && o.id !== id);
      const at = spot.nextTo ? list.findIndex((o) => o.id === spot.nextTo) + (spot.where === "after" ? 1 : 0) : list.length;
      putObjective(id, spot.standardId, at);
    }
  });

  // A target under an objective (null: under none), at place `at` in its list.
  function putTarget(id, objectiveId, at, focusId = null) {
    for (const o of unit.objectives) o.targetIds = o.targetIds.filter((x) => x !== id);
    const o = unit.objectives.find((x) => x.id === objectiveId);
    if (o) o.targetIds = [...o.targetIds.slice(0, at), id, ...o.targetIds.slice(at)];
    changed(focusId, "Move target");
  }

  // An objective under a standard, at place `at` among that standard's objectives.
  function putObjective(id, standardId, at, focusId = null) {
    const o = unit.objectives.find((x) => x.id === id);
    const rest = unit.objectives.filter((x) => x !== o);
    o.standardIds = [standardId];
    const theirs = rest.filter((x) => x.standardIds[0] === standardId);
    const index = at < theirs.length ? rest.indexOf(theirs[at]) : theirs.length ? rest.indexOf(theirs.at(-1)) + 1 : rest.length;
    rest.splice(index, 0, o);
    unit.objectives = rest;
    changed(focusId, "Move objective");
  }

  // The objectives in the order they're shown, with the loose targets'
  // places between them: [{ o } | { loose: standard id or null }].
  function shownOrder() {
    const seq = [];
    for (const s of unitStandards()) {
      for (const o of unit.objectives.filter((x) => x.standardIds[0] === s.id)) seq.push({ o });
      seq.push({ loose: s.id });
    }
    for (const o of unit.objectives.filter((x) => !x.standardIds.length)) seq.push({ o });
    seq.push({ loose: null });
    return seq;
  }

  // One step up (-1) or down (1): within its list, then into the next one.
  function moveTargetBy(id, step, fromHandle) {
    const seq = shownOrder();
    const t = tgt(id);
    const here = seq.findIndex((x) => x.o?.targetIds.includes(id));
    const focusIn = (oid) => (fromHandle ? handleId("target", id) : `goal-tgt-${oid}-${id}`);
    if (here >= 0) {
      const list = seq[here].o.targetIds;
      const to = list.indexOf(id) + step;
      if (to >= 0 && to < list.length) return putTarget(id, seq[here].o.id, to, focusIn(seq[here].o.id));
    }
    const from = here >= 0 ? here : seq.findIndex((x) => "loose" in x && x.loose === (t && homeOf(t)));
    let i = from + step;
    while (i >= 0 && i < seq.length && !seq[i].o) i += step;
    const next = seq[i]?.o;
    if (!next) return cantDo(`Already the ${step < 0 ? "first" : "last"} ${words().short} in the learning goals.`);
    putTarget(id, next.id, step < 0 ? next.targetIds.length : 0, focusIn(next.id));
    announce(`Moved under “${short(next.text) || "an objective"}”.`);
  }

  function moveObjectiveBy(id, step, fromHandle) {
    const o = unit.objectives.find((x) => x.id === id);
    const all = unitStandards();
    const focusId = fromHandle ? handleId("objective", id) : `goal-obj-${id}`;
    if (!all.length) return cantDo("Choose a standard first: each objective comes from one. Use “Choose standards…” at the top of the learning goals.");
    const sid = o.standardIds[0];
    const s = all.findIndex((x) => x.id === sid);
    if (s < 0) {
      if (step > 0) return cantDo("Already last. Move it up onto a standard, or drag it onto one.");
      return putObjective(id, all.at(-1).id, Infinity, focusId);
    }
    const list = unit.objectives.filter((x) => x.standardIds[0] === sid);
    const to = list.indexOf(o) + step;
    if (to >= 0 && to < list.length) return putObjective(id, sid, to, focusId);
    const other = all[s + step];
    if (!other) return cantDo(`Already the ${step < 0 ? "first" : "last"} objective in the learning goals.`);
    putObjective(id, other.id, step < 0 ? Infinity : 0, focusId);
    announce(`Moved to ${other.code}.`);
  }

  element.addEventListener("keydown", (e) => {
    const name = keyName(e);
    const step = name === keyFor("classwork-row-up") ? -1 : name === keyFor("classwork-row-down") ? 1 : 0;
    if (!step) return;
    const el = e.target;
    const fromHandle = el.classList?.contains("goals-handle");
    const objectiveId = el.dataset?.objective ?? (fromHandle ? el.closest("[data-objective-tile]")?.dataset.objectiveTile : null);
    const targetId = el.dataset?.target ?? (fromHandle ? el.closest("[data-target-tile]")?.dataset.targetTile : null);
    if (!objectiveId && !targetId) return;
    e.preventDefault(); // the page's own move keys (the timeline's) stay out of it
    autosave.flush();
    if (targetId) {
      saveWording(targetId);
      moveTargetBy(targetId, step, fromHandle);
    } else moveObjectiveBy(objectiveId, step, fromHandle);
  });

  render();
  const chooseButton = h("button", { type: "button", class: "small-button goals-choose", onclick: addStandards }, "Choose standards…");
  return { element, chooseButton, render, reload, addObjective: () => addObjective(), flush };
}
