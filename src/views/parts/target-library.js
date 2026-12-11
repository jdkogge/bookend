// Choosing learning targets (or success criteria) from the library, and
// taking one out of it.
//
// The library shows only targets tied to the given standards, grouped by
// standard. Hidden targets (retired) aren't offered, unless already chosen.
// Each has a × that asks how it should go (Jesse, 2026-12-11):
//   Rewrite it…        new wording in the folders and classwork using it
//                      (all of them, or the ones ticked)
//   Delete everywhere  out of the library and everything that uses it
//   Hide it            kept where it's used, no longer offered here
// Each is one Undo step.

import { h, fill, autoGrow, enterSaves } from "../../ui/dom.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { swapTargetIn, targetUses, rewriteTarget, deleteTargetEverywhere, hideTarget, unitName, itemName, listUnits } from "../../data/classwork.js";
import { words } from "../../data/target-words.js";

// mine: the standards to show ([{ id, code }]). targets: the library (kept
// up to date in place). record: the folder or classwork open on screen,
// changed in place when a target is rewritten or deleted. Answers the
// chosen target ids, or null.
export function chooseTargets({ mine, targets, selected, record, title, intro }) {
  const w = words();
  const items = [];
  for (const s of mine) {
    const theirs = targets
      .filter((t) => t.standardIds?.includes(s.id) && (!t.retired || selected.includes(t.id)))
      .sort((a, b) => a.text.localeCompare(b.text));
    for (const t of theirs) {
      // A target tied to several of these standards (from before targets
      // had one standard each) is listed once, under the first.
      if (items.some((i) => i.id === t.id)) continue;
      items.push({ id: t.id, label: t.text, group: s.code, standardId: s.id, searchText: `${t.text} ${s.code}` });
    }
  }
  return openPickDialog({
    title: title ?? `Choose ${w.many}`,
    intro: intro ?? `Only the ${w.many} that belong to ${mine.length === 1 ? "this standard" : "these standards"}. × takes one out of your library.`,
    items,
    filter: mine.length > 1
      ? {
          label: "Standard",
          options: [{ value: "", label: "All of these" }, ...mine.map((s) => ({ value: s.id, label: s.code }))],
          value: "",
          test: (item, value) => !value || item.standardId === value,
        }
      : null,
    selected,
    emptyText: `None in your library for ${mine.length === 1 ? "this standard" : "these standards"} yet. Write one to start.`,
    removeLabel: (item) => `Take out of the library: ${item.label}`,
    onRemoveItem: async (item) => {
      const target = targets.find((t) => t.id === item.id);
      if (!target) return null;
      const answer = await removeFromLibrary(target, targets, record);
      if (!answer) return null;
      return { replace: answer.replace ? { ...item, id: answer.replace.id, label: answer.replace.text, searchText: `${answer.replace.text} ${item.group}` } : null };
    },
  });
}

// Asks how a target should leave the library, and does it. Answers null
// (cancelled), { replace: null } or { replace: newTarget }. targets (the
// open page's copy of the library) and record (the folder or classwork open
// on screen, if any) are updated in place.
export async function removeFromLibrary(target, targets, record = null) {
  const w = words();
  const uses = await targetUses(target.id);
  const used = uses.units.length + uses.items.length;
  // Worked out first, so the second dialog opens the moment the first
  // closes (a wait between them would put focus back on the ×).
  const lines = await placeLines(uses);
  const choice = await ask(target, lines);
  if (!choice) return null;
  // The page reloads its copy of the library after each save, so targets
  // are found again by id, never by the object in hand.
  const drop = (id) => {
    const at = targets.findIndex((t) => t.id === id);
    if (at >= 0) targets.splice(at, 1);
  };
  const retire = (id) => {
    const t = targets.find((x) => x.id === id);
    if (t) t.retired = true;
  };
  if (choice === "hide") {
    await hideTarget(target);
    retire(target.id);
    return { replace: null };
  }
  if (choice === "delete") {
    await deleteTargetEverywhere(target.id);
    if (record) swapTargetIn(record, target.id, null);
    drop(target.id);
    return { replace: null };
  }
  // Rewrite: which places, and the new wording.
  const answer = await rewriteDialog(target, lines, w);
  if (!answer) return null;
  const fresh = await rewriteTarget(target, answer.text, answer);
  if (!targets.some((t) => t.id === fresh.id)) targets.push(fresh);
  if (record && [...answer.unitIds, ...answer.itemIds].includes(record.id)) swapTargetIn(record, target.id, fresh.id);
  const kept = answer.unitIds.length + answer.itemIds.length < used;
  if (kept) retire(target.id);
  else drop(target.id);
  return { replace: fresh };
}

// Where a target is used, one line each.
async function placeLines(uses) {
  const units = await listUnits();
  const folderOf = (i) => units.find((u) => u.id === i.unitId);
  return [
    ...uses.units.map((u) => ({ kind: "unit", id: u.id, text: `Folder: ${unitName(u)}` })),
    ...uses.items.map((i) => ({ kind: "item", id: i.id, text: `Classwork: ${itemName(i)}${folderOf(i) ? ` (in ${unitName(folderOf(i))})` : ""}` })),
  ];
}

function ask(target, lines) {
  const w = words();
  const used = lines.length;
  return new Promise((resolve) => {
    let answer = null;
    const button = (label, value, strong = false) => {
      const b = h("button", { type: "button", class: strong ? "button-strong" : null }, label);
      b.addEventListener("click", () => {
        answer = value;
        resolve(value);
        dialog.close();
      });
      return b;
    };
    const cancel = h("button", { type: "button" }, "Cancel");
    cancel.addEventListener("click", () => dialog.close());
    const choices = used
      ? [
          [button("Rewrite it…", "rewrite"), `New wording in the places below (all of them, or the ones you tick).`],
          [button("Delete everywhere", "delete"), `Out of your library and out of everything below.`],
          [button("Hide it", "hide"), `Stays where it’s used now; not offered for new plans.`],
        ]
      : [[button("Delete it", "delete"), `Nothing uses it, so it simply goes.`]];
    const dialog = h(
      "dialog",
      { "aria-labelledby": "target-out-title", class: "target-out-dialog" },
      h("h2", { id: "target-out-title" }, `Take this ${w.short} out of your library?`),
      h("p", { class: "target-out-text" }, target.text),
      used
        ? [h("p", { class: "label" }, `Used in ${used === 1 ? "one place" : `${used} places`}`), h("ul", { class: "plain-list small target-out-places" }, lines.map((l) => h("li", {}, l.text)))]
        : h("p", { class: "muted small" }, "Not used in any folder or classwork."),
      h("dl", { class: "target-out-choices" }, choices.map(([b, text]) => [h("dt", {}, b), h("dd", { class: "small muted" }, text)])),
      h("div", { class: "dialog-actions" }, cancel),
    );
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus(); // confirmations start on Cancel
  });
}

function rewriteDialog(target, lines, w) {
  return new Promise((resolve) => {
    let answer = null;
    const text = autoGrow(h("textarea", { id: "target-rewrite-text", rows: 2, class: "wide-input" }));
    text.value = target.text;
    const boxes = lines.map((l) => ({ l, box: h("input", { type: "checkbox", id: `target-rewrite-${l.kind}-${l.id}`, checked: true }) }));
    const cancel = h("button", { type: "button" }, "Cancel");
    const done = h("button", { type: "button", class: "button-strong" }, "Rewrite");
    const status = h("p", { class: "small", role: "status" });
    cancel.addEventListener("click", () => dialog.close());
    const finish = () => {
      const picked = boxes.filter((b) => b.box.checked).map((b) => b.l);
      if (!text.value.trim()) return (status.textContent = `Write the new wording first.`);
      if (!picked.length) return (status.textContent = "Tick at least one place.");
      answer = {
        text: text.value,
        unitIds: picked.filter((l) => l.kind === "unit").map((l) => l.id),
        itemIds: picked.filter((l) => l.kind === "item").map((l) => l.id),
      };
      resolve(answer);
      dialog.close();
    };
    done.addEventListener("click", finish);
    enterSaves(text, finish);
    const dialog = h(
      "dialog",
      { "aria-labelledby": "target-rewrite-title", class: "target-out-dialog" },
      h("h2", { id: "target-rewrite-title" }, `Rewrite this ${w.short}`),
      h("div", { class: "form-row" }, h("label", { for: text.id }, "New wording"), text),
      h(
        "fieldset",
        { class: "check-list" },
        h("legend", { class: "label" }, "Use it in"),
        boxes.map(({ l, box }) => h("label", { class: "check-label", for: box.id }, box, ` ${l.text}`)),
      ),
      h("p", { class: "muted small" }, `Places you untick keep the old wording. The old one leaves your library either way.`),
      status,
      h("div", { class: "dialog-actions" }, cancel, done),
    );
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    text.focus();
    text.select();
  });
}
