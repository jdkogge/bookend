// The Blueprint window of a quiz or test (data: data/blueprint.js): one
// row per content area, how many questions at each level of thinking, and
// its weight. Totals follow as you type. Kept plain on purpose (Jesse,
// 2026-12-19): the boxes only show their outline when used, and a linked
// learning target is a ● that opens the choice.
//
//   await openBlueprint({ item, name, autosave, saveStep, linkable, covered });
//     saveStep(label): saves the item now, as its own Undo step
//     linkable, covered: the targets an area can link to, and the ones
//     this quiz covers (offered as a quick start)
//
// Everything saves as you type; Done or Esc closes it.

import { h, fill, autoGrow } from "../../ui/dom.js";
import { openFormDialog } from "../../ui/form-dialog.js";
import { words } from "../../data/target-words.js";
import { THINKING, newArea, typedNumber, areaQuestions, blueprintAreas, blueprintTotals, isFullWeight } from "../../data/blueprint.js";

export function openBlueprint({ item, name: quizName, autosave, saveStep, linkable, covered }) {
  const body = h("div", {});
  const areas = () => blueprintAreas(item);
  const boxAt = (row, column) => body.querySelector(`[data-row="${row}"][data-column="${column}"]`);
  const targetName = (id) => linkable.find((t) => t.id === id)?.text ?? `a ${words().short} no longer listed here`;

  // Adds or deletes areas: change(list) answers the new list. Its own Undo
  // step (quick edits are merged into one), so what was just typed is
  // saved first.
  async function setAreas(change, label) {
    await autosave.flush();
    item.blueprint = { ...item.blueprint, areas: change(areas()) };
    draw();
    return saveStep(label);
  }
  async function addArea() {
    await setAreas((list) => [...list, newArea()], "Add content area");
    boxAt(areas().length - 1, "name")?.focus();
  }
  async function addCovered() {
    await setAreas((list) => [...list, ...covered.map(newArea)], "Add content areas");
    boxAt(0, THINKING[0].id)?.focus();
  }
  async function removeArea(area) {
    const index = areas().indexOf(area);
    await setAreas((list) => list.filter((a) => a !== area), "Delete content area");
    (boxAt(Math.min(index, areas().length - 1), "name") ?? body.querySelector("button"))?.focus();
  }
  async function linkTarget(area, index) {
    const linked = area.targetIds[0] ?? "";
    const options = [{ value: "", label: "None" }, ...linkable.map((t) => ({ value: t.id, label: t.text }))];
    if (linked && !linkable.some((t) => t.id === linked)) options.push({ value: linked, label: targetName(linked) });
    const answer = await openFormDialog({
      title: `Link a ${words().one}`,
      fields: [{ name: "target", label: area.name.trim() || `Content area ${index + 1}`, type: "select", options, value: linked }],
      submitLabel: "Done",
    });
    if (answer) {
      area.targetIds = answer.target ? [answer.target] : [];
      if (!area.name.trim() && answer.target) area.name = targetName(answer.target);
      autosave.save();
      draw();
    }
    boxAt(index, "target")?.focus();
  }

  // Enter goes down the column, like a spreadsheet. Under the last row it
  // starts a new area, unless the last one is still blank.
  body.addEventListener("keydown", (event) => {
    const { row, column } = event.target.dataset;
    if (event.key !== "Enter" || event.isComposing || row === undefined || column === "target") return;
    event.preventDefault();
    const below = boxAt(Number(row) + 1, column);
    if (below) {
      below.focus();
      below.select();
    } else if (areas()[row].name.trim()) addArea();
  });

  function draw() {
    const list = areas();
    if (!list.length) {
      fill(
        body,
        h("p", { class: "muted" }, "What will this quiz cover?"),
        h(
          "div",
          { class: "button-row" },
          covered.length ? h("button", { type: "button", onclick: addCovered }, `Start from its ${words().count(covered.length)}`) : null,
          h("button", { type: "button", onclick: addArea }, "+ Add content area"),
        ),
      );
      return;
    }

    // Everything worked out from the boxes; refreshed as you type.
    const rowTotals = list.map(() => h("td", { class: "num blueprint-sum" }));
    const levelTotals = THINKING.map(() => h("td", { class: "num" }));
    const allTotal = h("td", { class: "num blueprint-sum" });
    const weightTotal = h("td", { class: "num" });
    const left = h("p", { class: "muted small blueprint-left", role: "status" });
    function refreshTotals() {
      const t = blueprintTotals(list);
      list.forEach((a, i) => (rowTotals[i].textContent = String(areaQuestions(a))));
      THINKING.forEach((level, i) => (levelTotals[i].textContent = String(t.counts[level.id])));
      allTotal.textContent = String(t.questions);
      weightTotal.textContent = `${t.weight}%`;
      // Only said when there's something to fix.
      const off = Math.round((100 - t.weight) * 100) / 100;
      const text = !t.weight || isFullWeight(t.weight) ? "" : off > 0 ? `${off}% of the weight left to give` : `Weights are ${-off}% over 100%`;
      if (left.textContent !== text) left.textContent = text;
    }

    const numberBox = (row, column, value, limits, save) => {
      const box = h("input", { type: "number", class: "blueprint-number num", placeholder: "–", min: "0", max: String(limits.max), step: limits.whole ? "1" : "any", "data-row": row, "data-column": column });
      box.value = value || "";
      box.addEventListener("input", () => {
        save(typedNumber(box.value, limits));
        refreshTotals();
        autosave.changed();
      });
      box.addEventListener("change", () => {
        box.value = typedNumber(box.value, limits) || ""; // show what was kept
        autosave.flush();
      });
      return box;
    };

    const canLink = linkable.length > 0 || list.some((a) => a.targetIds.length);
    const rows = list.map((area, i) => {
      const called = () => area.name.trim() || `Content area ${i + 1}`;
      const name = autoGrow(h("textarea", { rows: 1, class: "blueprint-name", "data-row": i, "data-column": "name", "aria-label": `Content area ${i + 1}`, placeholder: "Content area" }));
      name.value = area.name;
      name.addEventListener("input", () => {
        area.name = name.value.replace(/\s*\n\s*/g, " "); // pasted line breaks
        autosave.changed();
      });
      name.addEventListener("change", () => {
        autosave.flush();
        labelRow();
      });
      const counts = THINKING.map((level) => numberBox(i, level.id, area.counts[level.id], { max: 500, whole: true }, (n) => (area.counts = { ...area.counts, [level.id]: n ?? 0 })));
      const weight = numberBox(i, "weight", area.weight, { max: 100 }, (n) => (area.weight = n));
      const linked = area.targetIds[0];
      const link = h("button", { type: "button", class: "blueprint-link", "data-row": i, "data-column": "target", title: linked ? targetName(linked) : `Link a ${words().one}`, onclick: () => linkTarget(area, i) }, h("span", { "aria-hidden": "true" }, linked ? "●" : "○"));
      const remove = h("button", { type: "button", class: "note-delete", title: "Delete", onclick: () => removeArea(area) }, h("span", { "aria-hidden": "true" }, "×"));
      // What screen readers hear follows the area's name.
      function labelRow() {
        counts.forEach((box, n) => box.setAttribute("aria-label", `${called()}: ${THINKING[n].label} questions`));
        weight.setAttribute("aria-label", `${called()}: weight, percent`);
        link.setAttribute("aria-label", `${called()}: ${linked ? `linked to ${targetName(linked)}` : `no ${words().one} linked`}. Change`);
        remove.setAttribute("aria-label", `Delete ${called()}`);
      }
      labelRow();
      return h("tr", {}, h("td", {}, name), canLink ? h("td", {}, link) : null, counts.map((box) => h("td", {}, box)), rowTotals[i], h("td", {}, weight), h("td", {}, remove));
    });

    const head = (text, title = null) => h("th", { scope: "col", title }, text);
    fill(
      body,
      h(
        "table",
        { class: "blueprint-table", "aria-labelledby": "blueprint-title" },
        h("thead", {}, h("tr", {}, head("Content area"), canLink ? head(words().Short) : null, THINKING.map((t) => head(t.short, t.label)), head("Questions"), head("Weight %"), h("td", {}))),
        h("tbody", {}, rows),
        h("tfoot", {}, h("tr", {}, h("td", {}, h("button", { type: "button", class: "blueprint-add", onclick: addArea }, "+ Add content area")), canLink ? h("td", {}) : null, levelTotals, allTotal, weightTotal, h("td", {}))),
      ),
      left,
    );
    refreshTotals();
  }

  return new Promise((resolve) => {
    const dialog = h(
      "dialog",
      { class: "blueprint-dialog", "aria-labelledby": "blueprint-title" },
      h("h2", { id: "blueprint-title" }, "Blueprint ", h("span", { class: "muted" }, quizName)),
      body,
      h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done")),
    );
    dialog.addEventListener("close", async () => {
      dialog.remove();
      await autosave.flush();
      resolve();
    });
    document.body.append(dialog);
    dialog.showModal();
    draw();
    (boxAt(0, "name") ?? body.querySelector("button")).focus();
  });
}
