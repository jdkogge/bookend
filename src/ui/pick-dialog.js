// A dialog for choosing several items from a long list, with search and
// optional filters (like grade level) in one row at the top.
//
//   const ids = await openPickDialog({
//     title: "Choose standards",
//     items: [{ id, label, detail, group, searchText }],
//     selected: ["id1"],
//     filter: { label: "Grade", options: [{ value, label }], value, test: (item, value) => bool },
//     // or several: filters: [{ label, options, value, test }, ...]
//   });
//   // ids is the new selection, or null if cancelled.
//
// onRemoveItem(item): optional. Each item then has a × (on hover or focus)
// that calls it; it answers null (nothing changed), { replace: null } (the
// item is gone) or { replace: newItem } (newItem takes its place).
//
// check(ids): optional. Answers a message to show instead of closing (like
// "Pick 5 at most"), or "" when the choice is fine.
//
// Checked items stay checked even when a filter hides them.

import { h, fill } from "./dom.js";

let count = 0;

export function openPickDialog({ title, intro = null, items, selected = [], filter = null, filters = null, searchPlaceholder = "Search", emptyText = "Nothing matches.", check = null, onRemoveItem = null, removeLabel = (item) => `Remove ${item.label}` }) {
  items = [...items];
  const allFilters = filters ?? (filter ? [filter] : []);
  return new Promise((resolve) => {
    const n = ++count;
    const chosen = new Set(selected);
    let result = null;

    const search = h("input", { type: "search", id: `pick-search-${n}`, placeholder: searchPlaceholder, autocomplete: "off" });
    const selects = allFilters.map((f, i) =>
      h(
        "select",
        { id: i ? `pick-filter-${n}-${i}` : `pick-filter-${n}` },
        f.options.map((o) => h("option", { value: o.value, selected: o.value === f.value }, o.label)),
      ),
    );
    const status = h("p", { class: "muted small", role: "status" });
    const problem = h("p", { class: "form-message form-error", role: "alert" });
    const list = h("div", { class: "pick-list" });

    function render() {
      const words = search.value.trim().toLowerCase();
      const visible = items.filter(
        (item) =>
          allFilters.every((f, i) => f.test(item, selects[i].value)) &&
          (!words || (item.searchText ?? `${item.label} ${item.detail ?? ""}`).toLowerCase().includes(words)),
      );
      status.textContent = `${chosen.size} chosen · ${visible.length} shown`;
      if (!visible.length) {
        fill(list, h("p", { class: "muted" }, emptyText));
        return;
      }
      const groups = new Map();
      for (const item of visible) {
        const key = item.group ?? "";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      fill(list,
        ...[...groups].map(([group, groupItems]) =>
          h(
            "fieldset",
            { class: "pick-group" },
            group ? h("legend", { class: "label" }, group) : null,
            groupItems.map((item) => {
              const box = h("input", { type: "checkbox", id: `pick-${n}-${item.id}`, checked: chosen.has(item.id) });
              box.addEventListener("change", () => {
                if (box.checked) chosen.add(item.id);
                else chosen.delete(item.id);
                problem.textContent = "";
                status.textContent = `${chosen.size} chosen · ${visible.length} shown`;
              });
              return h(
                "div",
                { class: "pick-item" },
                box,
                h(
                  "label",
                  { for: `pick-${n}-${item.id}` },
                  h("span", { class: "pick-label" }, item.label),
                  item.detail ? h("span", { class: "pick-detail" }, item.detail) : null,
                ),
                onRemoveItem ? h("button", { type: "button", class: "note-delete pick-remove", "aria-label": removeLabel(item), title: removeLabel(item), onclick: () => removeItem(item) }, "×") : null,
              );
            }),
          ),
        ),
      );
    }
    async function removeItem(item) {
      const answer = await onRemoveItem(item);
      if (!answer) return;
      const at = items.indexOf(item);
      const was = chosen.delete(item.id);
      if (answer.replace) {
        items.splice(at, 1, answer.replace);
        if (was) chosen.add(answer.replace.id);
      } else items.splice(at, 1);
      render();
      search.focus();
    }
    search.addEventListener("input", render);
    for (const select of selects) select.addEventListener("change", render);

    const cancel = h("button", { type: "button" }, "Cancel");
    const done = h("button", { type: "button", class: "button-strong" }, "Done");
    const dialog = h(
      "dialog",
      { class: "pick-dialog", "aria-labelledby": `pick-title-${n}` },
      h("h2", { id: `pick-title-${n}` }, title),
      intro ? h("p", { class: "muted small" }, intro) : null,
      h(
        "div",
        { class: "filter-row" },
        allFilters.map((f, i) => h("label", { for: selects[i].id }, `${f.label} `, selects[i])),
        h("label", { for: `pick-search-${n}` }, "Search ", search),
      ),
      status,
      list,
      check ? problem : null,
      h("div", { class: "dialog-actions" }, cancel, done),
    );

    cancel.addEventListener("click", () => dialog.close());
    done.addEventListener("click", () => {
      const message = check?.([...chosen]);
      if (message) return void (problem.textContent = message);
      result = [...chosen];
      resolve(result); // answer right away; the browser reports "close" a moment later
      dialog.close();
    });
    // Enter in the search box means Done, not "submit a form".
    search.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        done.click();
      }
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });

    render();
    document.body.append(dialog);
    dialog.showModal();
    search.focus();
  });
}
