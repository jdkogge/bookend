// A dialog for choosing several items from a long list, with search and
// one optional filter (like grade level).
//
//   const ids = await openPickDialog({
//     title: "Choose standards",
//     items: [{ id, label, detail, group, searchText }],
//     selected: ["id1"],
//     filter: { label: "Grade", options: [{ value, label }], value, test: (item, value) => bool },
//   });
//   // ids is the new selection, or null if cancelled.
//
// Checked items stay checked even when a filter hides them.

import { h, fill } from "./dom.js";

let count = 0;

export function openPickDialog({ title, intro = null, items, selected = [], filter = null, searchPlaceholder = "Search", emptyText = "Nothing matches." }) {
  return new Promise((resolve) => {
    const n = ++count;
    const chosen = new Set(selected);
    let result = null;

    const search = h("input", { type: "search", id: `pick-search-${n}`, placeholder: searchPlaceholder, autocomplete: "off" });
    const filterSelect = filter
      ? h(
          "select",
          { id: `pick-filter-${n}` },
          filter.options.map((o) => h("option", { value: o.value, selected: o.value === filter.value }, o.label)),
        )
      : null;
    const status = h("p", { class: "muted small", role: "status" });
    const list = h("div", { class: "pick-list" });

    function render() {
      const words = search.value.trim().toLowerCase();
      const visible = items.filter(
        (item) =>
          (!filter || filter.test(item, filterSelect.value)) &&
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
              );
            }),
          ),
        ),
      );
    }
    search.addEventListener("input", render);
    filterSelect?.addEventListener("change", render);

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
        filter ? h("label", { for: `pick-filter-${n}` }, `${filter.label} `, filterSelect) : null,
        h("label", { for: `pick-search-${n}` }, "Search ", search),
      ),
      status,
      list,
      h("div", { class: "dialog-actions" }, cancel, done),
    );

    cancel.addEventListener("click", () => dialog.close());
    done.addEventListener("click", () => {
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
