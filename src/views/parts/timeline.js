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
// canDrop(): whether what's being dragged could be dropped here (classwork
// from the left panel); onDropDay(day): it was dropped on that class day
// (over the names column: after the last day).
export function renderTimeline(box, { items, length, isSelected, onClick, onOpen, dragIds, onDragStart, onDragEnd, canDrop, onDropDay, labels = [] }) {
  if (!items.length) {
    const empty = h("p", { class: "muted timeline-empty" }, "No classwork yet. Add the first item to start the timeline", canDrop ? ", or drag classwork here from the left panel." : ".");
    if (canDrop) dropDays(empty, () => 1);
    fill(box, empty);
    return;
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

  items.forEach((item, i) => {
    const row = i + 2;
    const last = item.startDay + item.days - 1;
    const when = item.days > 1 ? `days ${item.startDay} to ${last}` : `day ${item.startDay}`;
    const selected = isSelected(item.id);
    grid.append(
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
            event.dataTransfer.effectAllowed = "copy";
            onDragStart?.(ids);
          },
          ondragend: () => onDragEnd?.(),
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
    );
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
  if (canDrop) dropDays(grid, dayAt);
  fill(box, h("div", { class: "timeline-wrap" }, grid));

  // Make el accept dropped classwork, marking the day it would land on.
  function dropDays(el, dayFor) {
    const mark = (day) => {
      el.classList.toggle("drop-target", day !== null);
      grid.querySelectorAll(".timeline-day").forEach((head, i) => head.classList.toggle("drop-day", i + 1 === day));
      el.dataset.dropDay = day ?? "";
      el.title = day ? `Drop to copy it onto day ${day}` : "";
    };
    const ours = (e) => e.dataTransfer.types.includes("application/x-classwork") && canDrop();
    el.addEventListener("dragover", (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      mark(dayFor(e.clientX));
    });
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget)) mark(null);
    });
    el.addEventListener("drop", (e) => {
      if (!ours(e)) return;
      e.preventDefault();
      const day = dayFor(e.clientX);
      mark(null);
      onDropDay(day);
    });
  }
}
