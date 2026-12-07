// A unit's timeline: one row per classwork item, a column per class day.
// Each row is a button (its name says the days, for screen readers);
// the bar is drawn alongside it. One-day do-nows and exit tickets show
// as ◆; everything else as a bar across its days. Items may overlap.

import { h, fill } from "../../ui/dom.js";
import { typeLabel, isQuick, itemName } from "../../data/classwork.js";
import { labelsOf } from "../../data/labels.js";
import { labelMarks } from "../../ui/label-mark.js";

// isSelected(id): whether a row is selected. onClick(id, event): a click
// (the event carries Shift/⌘ for multi-select). labels: the color labels
// list, so each row shows its item's labels. onOpen(id): a double-click,
// to edit the item in a bigger view.
// dragIds(id): the ids to drag when a row is dragged (onto a folder or
// another unit); onDragStart(ids) / onDragEnd() say a drag began and ended.
// reorder: { canDrop(id), drop(id, after) } lets a row dragged within the
// timeline be dropped above (after false) or below (after true) row id;
// a line shows where it will go.
// Returns { dayAt(x), markDay(day) } for dropping classwork onto it:
// which class day is under the pointer (over the names column, or an
// empty timeline: after the last day), and highlighting that day's heading.
export function renderTimeline(box, { items, length, isSelected, onClick, onOpen, dragIds, onDragStart, onDragEnd, reorder, labels = [] }) {
  if (!items.length) {
    fill(box, h("p", { class: "muted timeline-empty" }, "No classwork yet. Add the first item, or drag classwork here from the left panel."));
    return { dayAt: () => 1, markDay: () => {} };
  }
  const columns = Math.max(length, 5);
  const grid = h("div", {
    class: "timeline-grid",
    style: `grid-template-columns: minmax(9rem, 16rem) repeat(${columns}, minmax(2rem, 1fr));`,
  });

  // Day numbers across the top.
  grid.append(h("div", { class: "timeline-corner", "aria-hidden": "true" }));
  for (let d = 1; d <= columns; d++) {
    grid.append(h("div", { class: "timeline-day num", "aria-hidden": "true", style: `grid-column: ${d + 1};` }, `D${d}`));
  }

  // Dragging a row over another: a line above or below it (by which half
  // the pointer is in), and dropping puts it there.
  const clearLine = () => grid.querySelectorAll(".drop-before, .drop-after").forEach((el) => el.classList.remove("drop-before", "drop-after"));
  const below = (label, event) => {
    const r = label.getBoundingClientRect();
    return event.clientY > r.top + r.height / 2;
  };
  const rowDrops = (el, item, label) => {
    if (!reorder) return;
    for (const type of ["dragenter", "dragover"]) {
      el.addEventListener(type, (event) => {
        if (!reorder.canDrop(item.id)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const after = below(label(), event);
        clearLine();
        label().classList.add(after ? "drop-after" : "drop-before");
      });
    }
    el.addEventListener("dragleave", (event) => {
      if (!el.contains(event.relatedTarget)) clearLine();
    });
    el.addEventListener("drop", (event) => {
      if (!reorder.canDrop(item.id)) return;
      event.preventDefault();
      event.stopPropagation();
      clearLine();
      reorder.drop(item.id, below(label(), event));
    });
  };

  items.forEach((item, i) => {
    const row = i + 2;
    const last = item.startDay + item.days - 1;
    const when = item.days > 1 ? `days ${item.startDay} to ${last}` : `day ${item.startDay}`;
    const selected = isSelected(item.id);
    const parts = [
      h(
        "button",
        {
          type: "button",
          class: "timeline-label",
          style: `grid-row: ${row};`,
          "data-id": item.id,
          "aria-pressed": String(selected),
          "aria-label": [itemName(item), typeLabel(item.type), when, ...labelsOf(item, labels).map((l) => l.name)].join(", "),
          onclick: (event) => {
            event.currentTarget.focus({ preventScroll: true }); // Safari doesn't focus on click
            onClick(item.id, event);
          },
          ondblclick: () => onOpen?.(item.id),
          draggable: dragIds ? "true" : null,
          ondragstart: (event) => {
            const ids = dragIds(item.id);
            event.dataTransfer.setData("application/x-classwork", JSON.stringify(ids));
            event.dataTransfer.effectAllowed = "copyMove"; // copy onto folders and units, move within the timeline
            onDragStart?.(ids);
          },
          ondragend: () => {
            clearLine();
            onDragEnd?.();
          },
        },
        h("span", { class: "timeline-name" }, itemName(item), labelMarks(item, labels)),
        h("span", { class: "timeline-type" }, typeLabel(item.type).split(" /")[0]),
      ),
      h(
        "div",
        {
          class: `timeline-bar${isQuick(item.type) && item.days === 1 ? " timeline-mark" : ""}${selected ? " selected" : ""}`,
          "aria-hidden": "true",
          style: `grid-row: ${row}; grid-column: ${item.startDay + 1} / span ${item.days};`,
          onclick: (event) => onClick(item.id, event),
          ondblclick: () => onOpen?.(item.id),
        },
        isQuick(item.type) && item.days === 1 ? "◆" : "",
      ),
    ];
    for (const el of parts) rowDrops(el, item, () => parts[0]);
    grid.append(...parts);
  });

  const lastDay = Math.max(0, ...items.map((i) => i.startDay + i.days - 1));
  // Which day the pointer is over: the day heading straight above it.
  const dayAt = (x) => {
    const heads = [...grid.querySelectorAll(".timeline-day")];
    const hit = heads.find((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x < r.right;
    });
    return hit ? heads.indexOf(hit) + 1 : x > (heads.at(-1)?.getBoundingClientRect().right ?? 0) ? columns : lastDay + 1;
  };
  fill(box, h("div", { class: "timeline-wrap" }, grid));
  const markDay = (day) => grid.querySelectorAll(".timeline-day").forEach((head, i) => head.classList.toggle("drop-day", i + 1 === day));
  return { dayAt, markDay };
}
