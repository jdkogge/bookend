// A folder's learning goals as a tree (Jesse, 2026-12-11): planning goes
// standard → objectives → learning targets (or success criteria).
//
//   VA:Cr1.1.5  Combine ideas…            ×
//   │ Students will plan a coil pot…     ×
//   │   ✓ I can sketch three ideas…      ×
//   │   [ I can… ]  Library…
//   │ + Objective for VA:Cr1.1.5
//   Choose standards…
//
// Each objective comes from one standard, and each target goes with one
// objective. Another standard starts another tree. Every box grows with
// its text, so everything can be read and changed in place. The same tree
// is on the folder's cover and on its Learning goals page.
//
// Targets live in the library: changing one's wording here changes it
// wherever it's used (Library… has a × for rewriting it only in some places).
//
// Stored as before (unit.standardIds, unit.targetIds, unit.objectives with
// one standard each), so printing, slides, rubrics and grading read it as
// they always have. Older objectives with no standard, and targets with no
// objective, show in "Not placed yet" until moved.

import { h, fill, autoGrow, enterSaves } from "../../ui/dom.js";
import { cantDo } from "../../ui/toolbar.js";
import { confirmAction } from "../../ui/confirm.js";
import { newObjective, saveTarget } from "../../data/classwork.js";
import { words } from "../../data/target-words.js";
import { chooseStandards } from "./standards-field.js";
import { chooseTargets } from "./target-library.js";

// unit: the folder (changed in place). standards, packs, targets: lists
// (targets is the library, kept up to date by the page). autosave: the
// folder's. checkFor(targetId): the newest class check on a target,
// { text, title } or null, shown beside it. Returns { element, render, addObjective }.
export function goalsTree({ unit, standards, packs, targets, autosave, checkFor = () => null }) {
  const element = h("div", { class: "goals-tree" });
  const pending = new Map(); // target id → wording typed but not saved yet
  const timers = new Map();
  // The "new target" boxes are kept across redraws, so letters typed while
  // the last one is saved aren't lost.
  const newBoxes = new Map(); // objective id → its box
  let shapeKey = null;

  const changed = (focusId = null) => {
    shapeKey = null; // the shape changed: draw it again
    render();
    autosave.save();
    if (focusId) document.getElementById(focusId)?.focus();
  };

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
      h("button", { type: "button", class: "small-button", onclick: addStandards }, "Choose standards…"),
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
    // "Put under" menus name objectives by their wording, which may have changed.
    for (const option of element.querySelectorAll("select[data-move] option[value]:not([value=''])")) {
      const o = unit.objectives.find((x) => x.id === option.value);
      if (o) option.textContent = short(o.text) || `Objective ${option.index}`;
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
        h("li", { class: "goals-add" }, h("button", { type: "button", class: "small-button", onclick: () => addObjective(s.id) }, `+ Objective for ${s.code}`)),
      ),
      loose.length ? h("div", { class: "goals-loose" }, h("p", { class: "label" }, `${words().Shorts} not under an objective`), h("ul", { class: "goals-targets" }, loose.map((t) => targetLeaf(t, null)))) : null,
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
    // Enter moves on to the objective's targets (Shift+Enter: a new line).
    enterSaves(box, () => {
      autosave.flush();
      document.getElementById(`goal-new-${o.id}`)?.focus();
    });
    const standardPick = o.standardIds.length ? null : standardMenu(o);
    return h(
      "li",
      { class: "goals-objective" },
      h("div", { class: "goals-row" }, box, removeButton("Remove objective", () => removeObjective(o))),
      standardPick,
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
    box.addEventListener("blur", () => {
      if (!box.value.trim()) box.value = t.text; // never saved empty
    });
    enterSaves(box, () => {
      saveWording(t.id);
      document.getElementById(o ? `goal-new-${o.id}` : box.id)?.focus();
    });
    return h(
      "li",
      { class: "goals-target" },
      h(
        "div",
        { class: "goals-row" },
        h("span", { class: "goals-check", "aria-hidden": "true" }, "✓"),
        box,
        checked(t),
        removeButton(`Remove ${words().short} from this folder`, () => removeTarget(t)),
      ),
      o ? null : moveMenu(t),
    );
  }

  function newTargetRow(o) {
    if (!newBoxes.has(o.id)) newBoxes.set(o.id, makeNewBox(o));
    return h(
      "li",
      { class: "goals-target goals-target-new" },
      h("div", { class: "goals-row" }, h("span", { class: "goals-check", "aria-hidden": "true" }, "+"), newBoxes.get(o.id), h("button", { type: "button", class: "small-button", onclick: () => fromLibrary(o) }, "Library…")),
    );
  }

  function makeNewBox(o) {
    const w = words();
    const box = autoGrow(h("textarea", { id: `goal-new-${o.id}`, rows: 1, class: "goals-new", placeholder: "I can…", "aria-label": `New ${w.short} for this objective (Enter adds it)` }));
    enterSaves(box, async () => {
      const text = box.value.trim();
      if (!text) return;
      box.value = "";
      box.fit?.();
      const saved = await saveTarget({ text, standardIds: [...o.standardIds] });
      if (!targets.some((t) => t.id === saved.id)) targets.push(saved);
      unit.targetIds = [...unit.targetIds, saved.id];
      o.targetIds = [...o.targetIds, saved.id];
      // Ready for the next one, unless the keyboard left the box meanwhile.
      changed(document.activeElement === box ? box.id : null);
    });
    return box;
  }

  // For an objective with no standard yet (from before the tree).
  function standardMenu(o) {
    const id = `goal-std-${o.id}`;
    const select = h("select", { id }, h("option", { value: "" }, "Choose…"), unitStandards().map((s) => h("option", { value: s.id }, s.code)));
    select.addEventListener("change", () => {
      if (!select.value) return;
      o.standardIds = [select.value];
      changed(`goal-obj-${o.id}`);
    });
    return h("p", { class: "small goals-place" }, h("label", { for: id }, "From standard "), select);
  }

  // For a target with no objective: put it under one.
  function moveMenu(t) {
    const id = `goal-move-${t.id}`;
    const home = homeOf(t);
    const options = unit.objectives.filter((o) => !home || o.standardIds[0] === home);
    if (!options.length) return h("p", { class: "small muted goals-place" }, home ? `Add an objective for ${std(home)?.code} to put it under.` : "Add an objective to put it under.");
    const select = h(
      "select",
      { id, "data-move": t.id },
      h("option", { value: "" }, "Choose…"),
      options.map((o, i) => h("option", { value: o.id }, short(o.text) || `Objective ${i + 1}`)),
    );
    select.addEventListener("change", () => {
      const o = unit.objectives.find((x) => x.id === select.value);
      if (!o) return;
      o.targetIds = [...o.targetIds, t.id];
      changed(`goal-tgt-${o.id}-${t.id}`);
    });
    return h("p", { class: "small goals-place" }, h("label", { for: id }, "Put under "), select);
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

  // Before leaving the page: wording still waiting is saved.
  const flush = () => Promise.all([...pending.keys()].map(saveWording));

  function addStandards() {
    chooseStandards({ record: unit, standards, packs, onChange: () => changed() });
  }

  // O, or "+ Objective for …": under the standard the keyboard is in, or
  // the first one.
  function addObjective(standardId = null) {
    const here = document.activeElement?.closest?.(".goals-standard")?.dataset.standard;
    const sid = standardId ?? (element.contains(document.activeElement) ? here : null) ?? unit.standardIds[0];
    if (!sid) return cantDo("Choose a standard first: each objective comes from one. Use “Choose standards…” under the learning goals.");
    const o = newObjective();
    o.standardIds = [sid];
    unit.objectives.push(o);
    changed(`goal-obj-${o.id}`);
  }

  async function fromLibrary(o) {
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
    changed();
  }

  async function removeObjective(o) {
    if (o.text.trim() || o.targetIds.length) {
      const ok = await confirmAction({
        title: "Remove this objective?",
        message: o.targetIds.length
          ? `Its ${words().count(o.targetIds.length)} stay in the folder, under “${words().Shorts} not under an objective”. ({key:undo} brings it back.)`
          : "({key:undo} brings it back.)",
        confirmLabel: "Remove",
      });
      if (!ok) return;
    }
    unit.objectives = unit.objectives.filter((x) => x !== o);
    changed();
  }

  // Off this folder only; it stays in the library (Library… has its ×).
  function removeTarget(t) {
    unit.targetIds = unit.targetIds.filter((id) => id !== t.id);
    for (const o of unit.objectives) o.targetIds = o.targetIds.filter((id) => id !== t.id);
    changed();
  }

  render();
  return { element, render, addObjective: () => addObjective(), flush };
}
