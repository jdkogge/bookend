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
export function renderTimeline(box, { items, length, isSelected, onClick, onOpen, labels = [] }) {
  if (!items.length) {
    fill(box, h("p", { class: "muted" }, "No classwork yet. Add the first item to start the timeline."));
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

  fill(box, h("div", { class: "timeline-wrap" }, grid));
}
