// An open folder's timeline (2026-12-08): a column per class day, with
// "Week N" every 5 days. Main classwork are bars; bars that overlap stack
// into lanes. Do-nows and exit tickets sit in their own thin row of
// lettered squares (D, E), so a month of daily checks doesn't crowd the bars.
//
// A bar is a button: click selects (Shift/⌘ for several), double-click or
// Enter opens the classwork full page. Drag a bar to move it; drag its
// right edge to change its length. Quick check squares drag to another
// day (they are always one day long). A bar too narrow for its title shows
// its first letter (and "…" when that fits); the full title is its label.
//
//   renderFolderTimeline(box, { items, isSelected, onClick(id, event),
//     onOpen(id), onMove(id, { startDay, days }), labels })

import { h, fill } from "../../ui/dom.js";
import { typeLabel, isQuick, itemName, unitLength, timelineOrder } from "../../data/classwork.js";
import { labelsOf } from "../../data/labels.js";
import { labelMarks } from "../../ui/label-mark.js";

const WEEK = 5; // class days in a week, for the week lines
const quickLetter = (type) => (type === "exit-ticket" ? "E" : "D");

export function renderFolderTimeline(box, { items, isSelected, onClick, onOpen, onMove, labels = [] }) {
  if (!items.length) {
    fill(box);
    return;
  }
  const length = Math.max(unitLength(items), WEEK);
  const days = length + 1; // one extra column to drag past the last day
  const cols = `5.5rem repeat(${days}, minmax(1.25rem, 1fr))`;
  const newWeek = (day) => day > 1 && (day - 1) % WEEK === 0;
  const sorted = [...items].sort(timelineOrder);
  const main = sorted.filter((i) => !isQuick(i.type));
  const quick = sorted.filter((i) => isQuick(i.type));
  const when = (i) => (i.days > 1 ? `days ${i.startDay} to ${i.startDay + i.days - 1}` : `day ${i.startDay}`);
  const label = (i) => [itemName(i), typeLabel(i.type), when(i), ...labelsOf(i, labels).map((l) => l.name)].join(", ");

  // Clicks and keys shared by bars and squares.
  const wire = (el, item) => {
    el.addEventListener("click", (event) => {
      if (el.dataset.dragged) return void delete el.dataset.dragged; // the end of a drag isn't a click
      el.focus({ preventScroll: true }); // Safari doesn't focus on click
      onClick(item.id, event);
    });
    el.addEventListener("dblclick", () => onOpen(item.id));
    el.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault(); // Enter opens; it doesn't click
      onOpen(item.id);
    });
  };

  // Main classwork: each bar goes in the first lane that's free by its start.
  const lanes = [];
  const track = h("div", { class: "ftl-track", style: `grid-template-columns: ${cols}` });
  for (const item of main) {
    const start = item.startDay ?? 1;
    const span = item.days ?? 1;
    let lane = lanes.findIndex((end) => end < start);
    if (lane === -1) lane = lanes.push(0) - 1;
    lanes[lane] = start + span - 1;
    const name = itemName(item);
    const bar = h(
      "button",
      {
        type: "button",
        class: `ftl-bar${isSelected(item.id) ? " is-selected" : ""}`,
        "data-id": item.id,
        "aria-pressed": String(isSelected(item.id)),
        "aria-label": label(item),
        title: `${name}, ${when(item)}. Drag to move; drag the right edge to change its length.`,
        style: `grid-column: ${start + 1} / span ${span}; grid-row: ${lane + 1}`,
      },
      h("span", { class: "ftl-full" }, name, labelMarks(item, labels)),
      h("span", { class: "ftl-initial", "aria-hidden": "true" }, name[0], h("span", { class: "ftl-dots" }, "…")),
      h("span", { class: "ftl-grip", "aria-hidden": "true" }),
    );
    wire(bar, item);
    dragBar(bar, item);
    track.append(bar);
  }
  track.prepend(h("span", { class: "ftl-name", style: `grid-row: 1 / span ${Math.max(1, lanes.length)}` }, "Classwork"));

  // Quick checks: a square per check, on its first day.
  const quickRow = quick.length
    ? h(
        "div",
        { class: "ftl-quick", style: `grid-template-columns: ${cols}` },
        h("span", { class: "ftl-name" }, "Quick checks"),
        Array.from({ length: days }, (_, d) =>
          h(
            "div",
            { class: `ftl-quick-day${newWeek(d + 1) ? " is-week" : ""}` },
            quick
              .filter((q) => (q.startDay ?? 1) === d + 1)
              .map((q) => {
                const square = h(
                  "button",
                  {
                    type: "button",
                    class: `ftl-square${isSelected(q.id) ? " is-selected" : ""}`,
                    "data-id": q.id,
                    "aria-pressed": String(isSelected(q.id)),
                    "aria-label": label(q),
                    title: `${itemName(q)}, ${when(q)}. Drag to move it to another day.`,
                  },
                  quickLetter(q.type),
                );
                wire(square, q);
                dragBar(square, q, { square: true });
                return square;
              }),
          ),
        ),
      )
    : null;

  const weeks = Math.ceil(length / WEEK);
  const grid = h(
    "div",
    { class: "ftl", role: "group", "aria-label": "Timeline" },
    length > WEEK
      ? h(
          "div",
          { class: "ftl-weeks", style: `grid-template-columns: ${cols}`, "aria-hidden": "true" },
          h("span", { class: "ftl-name" }),
          Array.from({ length: weeks }, (_, w) => h("span", { style: `grid-column: ${w * WEEK + 2} / span ${Math.min(WEEK, length - w * WEEK)}` }, `Week ${w + 1}`)),
        )
      : null,
    h(
      "div",
      { class: "ftl-days num", style: `grid-template-columns: ${cols}`, "aria-hidden": "true" },
      h("span", { class: "ftl-name" }, "Day"),
      Array.from({ length: days }, (_, d) => h("span", { class: `ftl-day${d === length ? " is-extra" : ""}${newWeek(d + 1) ? " is-week" : ""}` }, d === length ? "+" : String(d + 1))),
    ),
    track,
    quickRow,
  );
  fill(box, grid);

  // Dragging with the pointer: a few pixels' move starts it, so a click
  // stays a click. The bar follows by whole days; letting go saves.
  // A quick check's square slides along its row instead (one day long).
  function dragBar(bar, item, { square = false } = {}) {
    bar.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return;
      const resizing = !square && event.target.classList.contains("ftl-grip");
      const dayWidth = grid.querySelector(".ftl-day")?.getBoundingClientRect().width || 24;
      const x0 = event.clientX;
      const start0 = item.startDay ?? 1;
      const days0 = item.days ?? 1;
      let moved = false;
      let next = { startDay: start0, days: days0 };
      bar.setPointerCapture?.(event.pointerId);
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 4) return;
        if (!moved) {
          moved = true;
          bar.classList.add("is-dragging");
        }
        const d = Math.round((ev.clientX - x0) / dayWidth);
        if (square) {
          next = { startDay: Math.min(days, Math.max(1, start0 + d)), days: 1 };
          bar.style.transform = `translateX(${(next.startDay - start0) * dayWidth}px)`;
          return;
        }
        next = resizing ? { startDay: start0, days: Math.max(1, days0 + d) } : { startDay: Math.max(1, start0 + d), days: days0 };
        bar.style.gridColumn = `${next.startDay + 1} / span ${next.days}`;
      };
      const up = () => {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", up);
        if (!moved) return;
        bar.classList.remove("is-dragging");
        bar.style.transform = "";
        bar.dataset.dragged = "1";
        if (next.startDay !== start0 || next.days !== days0) onMove(item.id, next);
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
      bar.addEventListener("pointercancel", up);
    });
  }
}
