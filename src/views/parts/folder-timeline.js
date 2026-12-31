// An open folder's timeline (2026-12-08): a column per class day, with
// "Week N" every 5 days. Main classwork are bars; bars that overlap stack
// into lanes. Do-nows, routines and exit tickets get their own rows below
// (in that order), each check filling its day, so a month of daily
// checks doesn't crowd the bars.
// Below those, Class checks: a small circle on each day one is planned or
// was taken (empty, half or full: no, some or all classes took it).
// Clicking an empty day there plans one.
// Above the bars, when it's turned on: the Outline, a first draft of the
// folder's days (data/outline.js). Quiet words over a thin line, no boxes.
// Dragging across empty days there draws a part.
// Classwork with no day yet isn't on the timeline (it waits in the folder).
//
// A bar is a button: click selects (Shift/⌘ for several), double-click or
// Enter opens the classwork full page. Drag a bar (or a quick check) and a
// ghost follows the pointer while a dashed outline shows the day it lands
// on (2026-12-11). Hold Option/Alt to drop a copy there instead (a
// repeat); drop it off the timeline to take it off (it stays in the
// folder). Drag a bar's right edge to change its length. Esc cancels a
// drag. A bar too narrow for its title shows its first letter (and "…"
// when that fits); the full title is its label.
//
//   renderFolderTimeline(box, { items, isSelected, onClick(id, event),
//     onOpen(id), onMove(id, { startDay, days }), onCopy(id, startDay),
//     onUnplace(id), offZone: () => element lit while a drop would take
//     classwork off, staysOff(id): it waits in the folder then (a day of
//     repeated classwork is removed instead), labels, checks, outline })
//     checks: { marks (timelineChecks), selected: day or null, label(mark),
//       onClick(day), onPlan(day), onMove(from, to), onRemove(day) }
//     outline: null while hidden, or { parts, selected: id or null,
//       naming: { id, box } or null (the part being named and its text box),
//       onClick(id), onRename(id), onDraw({ start, days }),
//       onPlace(id, { start, days }), onStopNaming() }
//   timelineTarget(box): for drags that start elsewhere (the folder's
//     sheets): { dayAt(x, y), show(day, span, quick, text), hide() }.
//   ghostDrag(el, pointerdown event, { text, onOver(ev), onDrop(ev), onEnd() })

import { h, fill, keyed } from "../../ui/dom.js";
import { typeLabel, isQuick, itemName, unitLength, timelineOrder, onTimeline } from "../../data/classwork.js";
import { labelsOf } from "../../data/labels.js";
import { checkState } from "../../data/class-checks.js";
import { checkMark } from "../../ui/check-mark.js";
import { labelMarks } from "../../ui/label-mark.js";
import { drawSpan, outlineLength, partEnd, partName } from "../../data/outline.js";

const WEEK = 5; // class days in a week, for the week lines
const OUTLINE_DAYS = 15; // at least this many show with the outline on, for room to draw
const QUICK = { "do-now": ["D", "Do-now"], routine: ["R", "Routine"], "exit-ticket": ["E", "Exit ticket"] };
const quickLetter = (type) => QUICK[type][0];
const quickPrefix = (type) => QUICK[type][1];

export function renderFolderTimeline(box, { items, isSelected, onClick, onOpen, onMove, onCopy, onUnplace, offZone = () => null, staysOff = () => true, labels = [], checks, outline = null }) {
  if (!items.length && !outline) {
    fill(box);
    return;
  }
  const placed = items.filter(onTimeline);
  const length = Math.max(unitLength(placed), WEEK, ...checks.marks.map((m) => m.day), ...(outline ? [OUTLINE_DAYS, outlineLength(outline.parts)] : []));
  const days = length + 1; // one extra column to drag past the last day
  const cols = `5.5rem repeat(${days}, minmax(1.25rem, 1fr))`;
  const newWeek = (day) => day > 1 && (day - 1) % WEEK === 0;
  const sorted = [...placed].sort(timelineOrder);
  const main = sorted.filter((i) => !isQuick(i.type));
  const quick = sorted.filter((i) => isQuick(i.type));
  const when = (i) => (i.days > 1 ? `days ${i.startDay} to ${i.startDay + i.days - 1}` : `day ${i.startDay}`);
  const label = (i) => [itemName(i), typeLabel(i.type), when(i), ...labelsOf(i, labels).map((l) => l.name)].join(", ");

  // Clicks and keys shared by bars and squares.
  const wire = (el, item) => {
    el.addEventListener("click", (event) => {
      if (el.dataset.dragged) return; // the end of a drag isn't a click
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
    const start = item.startDay;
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
        title: `${name}, ${when(item)}. Drag to move (Option/Alt-drag for a copy, off the timeline to take it off); drag the right edge to change its length.`,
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

  // Quick classwork: rows under the bars, do-nows, routines, exit tickets. Each
  // check fills its whole day ("Do-now: title"), since it's what happens
  // that day, not something that starts or ends partway through. A row
  // shows while the folder has any of its kind (placed or not), so there's
  // somewhere to drag one onto. Two on one day stack.
  const check = (q, row) => {
    const prefix = quickPrefix(q.type);
    const title = q.title?.trim();
    const el = h(
      "button",
      {
        type: "button",
        class: `ftl-check${isSelected(q.id) ? " is-selected" : ""}`,
        "data-id": q.id,
        "aria-pressed": String(isSelected(q.id)),
        "aria-label": label(q),
        title: `${prefix}: ${itemName(q)}, ${when(q)}. Drag to another day (Option/Alt-drag for a copy, off the timeline to take it off).`,
        style: `grid-column: ${q.startDay + 1}; grid-row: ${row}`,
      },
      h("span", { class: "ftl-full" }, h("span", { class: "ftl-kind" }, title ? `${prefix}: ` : prefix), title || "", labelMarks(q, labels)),
      h("span", { class: "ftl-initial", "aria-hidden": "true" }, quickLetter(q.type)),
    );
    wire(el, q);
    dragBar(el, q, { quick: true });
    return el;
  };
  const quickRow = (type, name) => {
    if (!items.some((i) => i.type === type)) return null;
    const perDay = {};
    const checks = quick.filter((q) => q.type === type).map((q) => check(q, (perDay[q.startDay] = (perDay[q.startDay] ?? 0) + 1)));
    const rows = Math.max(1, ...Object.values(perDay));
    return h(
      "div",
      { class: "ftl-quick", "data-type": type, style: `grid-template-columns: ${cols}` },
      h("span", { class: "ftl-name", style: `grid-row: 1 / span ${rows}` }, name),
      Array.from({ length: days }, (_, d) => h("span", { class: `ftl-quick-day${newWeek(d + 1) ? " is-week" : ""}`, style: `grid-column: ${d + 2}; grid-row: 1 / span ${rows}`, "aria-hidden": "true" })),
      checks,
    );
  };

  // Class checks: always one row, a mark or a faint + (on hover) per day.
  // The + isn't a Tab stop on every day; the page's shortcut plans one too.
  const checkRow = () => {
    const markOn = new Map(checks.marks.map((m) => [m.day, m]));
    const cell = (day) => {
      const mark = markOn.get(day);
      const at = `grid-column: ${day + 1}; grid-row: 1`;
      if (!mark) {
        const text = `Plan a class check on day ${day}`;
        return h("button", { type: "button", class: "ftl-mark is-empty", tabindex: "-1", "aria-label": text, title: text, style: at, onclick: () => checks.onPlan(day) }, "+");
      }
      const selected = checks.selected === day;
      const el = h(
        "button",
        {
          type: "button",
          class: `ftl-mark${selected ? " is-selected" : ""}`,
          "data-id": `check-${day}`,
          "aria-pressed": String(selected),
          "aria-label": checks.label(mark),
          title: checks.label(mark),
          style: at,
          onclick: () => el.dataset.dragged || checks.onClick(day),
        },
        checkMark(checkState(mark)),
      );
      dragMark(el, day);
      return el;
    };
    return h(
      "div",
      { class: "ftl-quick", "data-type": "class-check", style: `grid-template-columns: ${cols}` },
      h("span", { class: "ftl-name" }, "Class checks"),
      Array.from({ length: days }, (_, d) => h("span", { class: `ftl-quick-day${newWeek(d + 1) ? " is-week" : ""}`, style: `grid-column: ${d + 2}; grid-row: 1`, "aria-hidden": "true" })),
      Array.from({ length }, (_, d) => cell(d + 1)),
    );
  };

  // The outline: one row, drawn on by dragging across its empty days.
  const outlineRow = () => {
    const part = (p) => {
      const at = `grid-column: ${p.start + 1} / span ${p.days}; grid-row: 1`;
      if (outline.naming?.id === p.id) return h("div", { class: `ftl-part is-naming${p.start > days - 5 ? " is-late" : ""}`, style: at }, outline.naming.box);
      const selected = outline.selected === p.id;
      const text = `${partName(p)}, ${p.days > 1 ? `days ${p.start} to ${partEnd(p)}` : `day ${p.start}`}`;
      const el = h(
        "button",
        {
          type: "button",
          class: `ftl-part${selected ? " is-selected" : ""}`,
          "data-id": `part-${p.id}`,
          "aria-pressed": String(selected),
          "aria-label": `Outline: ${text}`,
          title: `${text}. Drag to move, its right edge to change its days; double-click to rename.`,
          style: at,
          onclick: () => el.dataset.dragged || outline.onClick(p.id),
          ondblclick: () => outline.onRename(p.id),
          onkeydown: (event) => {
            if (event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            outline.onRename(p.id);
          },
        },
        `${partName(p)} · ${p.days}`,
        h("span", { class: "ftl-grip", "aria-hidden": "true" }),
      );
      dragPart(el, p);
      return el;
    };
    const row = h(
      "div",
      { class: "ftl-quick", "data-type": "outline", style: `grid-template-columns: ${cols}` },
      h("span", { class: "ftl-name" }, "Outline"),
      Array.from({ length: days }, (_, d) => h("span", { class: `ftl-quick-day${newWeek(d + 1) ? " is-week" : ""}`, style: `grid-column: ${d + 2}; grid-row: 1`, "aria-hidden": "true" })),
      outline.parts.length ? null : h("span", { class: "ftl-hint" }, keyed("Drag across days to sketch a part, or press {key:classwork-outline-add}")),
      outline.parts.map(part),
    );
    row.addEventListener("pointerdown", (event) => drawPart(row, event));
    return row;
  };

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
    outline ? outlineRow() : null,
    track,
    quickRow("do-now", "Do-nows"),
    quickRow("routine", "Routines"),
    quickRow("exit-ticket", "Exit tickets"),
    items.length ? checkRow() : null,
  );
  fill(box, grid);

  // Dragging with the pointer. Moving: a ghost follows the pointer and the
  // outline shows the landing day. Resizing (a bar's right edge): the bar
  // itself grows or shrinks by whole days.
  function dragBar(bar, item, { quick = false } = {}) {
    bar.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (!quick && event.target.classList.contains("ftl-grip")) return resize(bar, item, event, (length) => onMove(item.id, { startDay: item.startDay, days: length }));
      const target = timelineTarget(box);
      const span = item.days ?? 1;
      // Where the pointer grabbed the bar, in days from its first day.
      const grabbed = daysInto(item.startDay, event);
      let drop = null; // { day } on the timeline, { off: true } off it
      // Once the drag starts, the sheets wash with the drop color.
      const lit = (on) => {
        offZone()?.classList.add("is-drop-zone");
        offZone()?.classList.toggle("is-drop-day", !staysOff(item.id));
        offZone()?.classList.toggle("is-drop-off", on);
      };
      ghostDrag(bar, event, {
        text: itemName(item),
        onOver: (ev) => {
          const day = target.dayAt(ev.clientX, ev.clientY);
          if (day === null) {
            drop = { off: true };
            target.hide();
            lit(true);
            return;
          }
          lit(false);
          const start = Math.max(1, Math.min(days, day - (quick ? 0 : Math.max(0, grabbed))));
          drop = { day: start, copy: ev.altKey };
          target.show(start, span, quick && item.type, ev.altKey ? `Copy · day ${start}` : `Day ${start}`);
        },
        onDrop: (ev) => {
          if (!drop) return;
          if (drop.off) return onUnplace(item.id);
          if (ev.altKey) return onCopy(item.id, drop.day);
          if (drop.day !== item.startDay) onMove(item.id, { startDay: drop.day, days: span });
        },
        onEnd: () => {
          target.hide();
          offZone()?.classList.remove("is-drop-zone", "is-drop-off", "is-drop-day");
        },
      });
    });
  }

  // A class check's mark: onto another day, or off the timeline.
  function dragMark(el, from) {
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const target = timelineTarget(box);
      let drop = null; // a day, or "off"
      const lit = (on) => {
        offZone()?.classList.add("is-drop-zone", "is-drop-check");
        offZone()?.classList.toggle("is-drop-off", on);
      };
      ghostDrag(el, event, {
        text: "Class check",
        onOver: (ev) => {
          const day = target.dayAt(ev.clientX, ev.clientY);
          drop = day === null ? "off" : Math.min(length, day);
          lit(day === null);
          if (day === null) target.hide();
          else target.show(drop, 1, "class-check", `Day ${drop}`);
        },
        onDrop: () => {
          if (drop === "off") checks.onRemove(from);
          else if (drop && drop !== from) checks.onMove(from, drop);
        },
        onEnd: () => {
          target.hide();
          offZone()?.classList.remove("is-drop-zone", "is-drop-off", "is-drop-check");
        },
      });
    });
  }

  // How many days past the given day the pointer is.
  function daysInto(day, event) {
    const rect = grid.querySelectorAll(".ftl-day")[day - 1]?.getBoundingClientRect();
    return rect ? Math.floor((event.clientX - rect.left) / rect.width) : 0;
  }

  // A part of the outline: onto other days, or its right edge for its length.
  function dragPart(el, part) {
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || outline.naming) return;
      if (event.target.classList.contains("ftl-grip")) return resize(el, { startDay: part.start, days: part.days }, event, (length) => outline.onPlace(part.id, { start: part.start, days: length }));
      const target = timelineTarget(box);
      const grabbed = Math.max(0, daysInto(part.start, event));
      let start = null;
      ghostDrag(el, event, {
        text: partName(part),
        onOver: (ev) => {
          const day = target.dayAt(ev.clientX, ev.clientY);
          start = day === null ? null : Math.max(1, day - grabbed);
          if (start === null) target.hide();
          else target.show(start, part.days, "outline", `Day ${start}`);
        },
        onDrop: () => {
          if (start !== null && start !== part.start) outline.onPlace(part.id, { start, days: part.days });
        },
        onEnd: () => target.hide(),
      });
    });
  }

  // Drawing a part on the outline's empty days. A plain click draws one
  // day. Esc cancels.
  function drawPart(row, event) {
    if (event.button !== 0 || event.target.closest(".is-naming")) return;
    const onPart = event.target.closest(".ftl-part");
    // Clicking away from a part being named finishes its name first.
    if (outline.naming) {
      event.preventDefault();
      outline.onStopNaming();
      if (onPart) outline.onClick(onPart.dataset.id.slice("part-".length));
      return;
    }
    if (onPart || event.target.closest(".ftl-name")) return;
    const dayAt = (ev) => dayAtX(box.querySelector(".ftl"), ev.clientX); // as drawn now, if it's redrawn meanwhile
    const from = dayAt(event);
    let span = drawSpan(outline.parts, from, from);
    if (!span) return;
    event.preventDefault(); // no text selection
    const sketch = h("div", { class: "ftl-part is-drawing", "aria-hidden": "true" });
    const show = () => {
      sketch.style.gridColumn = `${span.start + 1} / span ${span.days}`;
      sketch.textContent = String(span.days);
    };
    show();
    row.append(sketch);
    const move = (ev) => {
      span = drawSpan(outline.parts, from, dayAt(ev));
      show();
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key, true);
      sketch.remove();
    };
    const up = () => {
      stop();
      outline.onDraw(span);
    };
    const key = (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      stop();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key, true);
  }

  // onLength(days): once let go, if the length changed.
  function resize(bar, item, event, onLength) {
    const dayWidth = grid.querySelector(".ftl-day")?.getBoundingClientRect().width || 24;
    const x0 = event.clientX;
    const days0 = item.days ?? 1;
    let next = days0;
    let moved = false;
    bar.setPointerCapture?.(event.pointerId);
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 4) return;
      moved = true;
      next = Math.max(1, Math.min(days - item.startDay + 1, days0 + Math.round((ev.clientX - x0) / dayWidth)));
      bar.style.gridColumn = `${item.startDay + 1} / span ${next}`;
    };
    const up = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
      if (!moved) return;
      bar.dataset.dragged = "1";
      setTimeout(() => delete bar.dataset.dragged, 0);
      if (next !== days0) onLength(next);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  }
}

// The day at this x (left of day 1 counts as day 1, past the last column
// as the last).
function dayAtX(grid, x) {
  const cells = [...grid.querySelectorAll(".ftl-day")];
  const i = cells.findIndex((c) => x < c.getBoundingClientRect().right);
  return i === -1 ? cells.length : i + 1;
}

// Where a drag over the timeline would land. Reads the timeline as drawn
// now, so it still works if the timeline redraws during the drag.
export function timelineTarget(box) {
  const grid = () => box.querySelector(".ftl");
  return {
    // The day under the pointer, or null when it's off the timeline.
    dayAt(x, y) {
      const g = grid();
      if (!g) return null;
      const r = g.getBoundingClientRect();
      const slack = 6;
      if (x < r.left - slack || x > r.right + slack || y < r.top - slack || y > r.bottom + slack) return null;
      return dayAtX(g, x);
    },
    // A dashed outline over the days the drop would cover, on the bars'
    // rows (or, for a quick check, its kind's row: quick is its type),
    // with a short note in it.
    show(day, span, quick, text) {
      const g = grid();
      if (!g) return;
      const cells = [...g.querySelectorAll(".ftl-day")];
      const first = cells[day - 1];
      const last = cells[Math.min(cells.length, day + span - 1) - 1];
      const row = g.querySelector(quick ? `.ftl-quick[data-type="${quick}"]` : ".ftl-track");
      if (!first || !last || !row) return;
      const gr = g.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      let landing = g.querySelector(".ftl-landing");
      if (!landing) {
        landing = h("div", { class: "ftl-landing", "aria-hidden": "true" });
        g.append(landing);
      }
      Object.assign(landing.style, {
        left: `${first.getBoundingClientRect().left - gr.left}px`,
        width: `${last.getBoundingClientRect().right - first.getBoundingClientRect().left}px`,
        top: `${rr.top - gr.top}px`,
        height: `${rr.height}px`,
      });
      landing.textContent = text;
    },
    hide() {
      grid()?.querySelector(".ftl-landing")?.remove();
    },
  };
}

// A drag that a small "ghost" follows, fixed to the window so the
// timeline's scrolling box can't clip it. It starts after the pointer
// moves a few pixels, so a click stays a click. Esc cancels it.
export function ghostDrag(el, event, { text, onOver, onDrop, onEnd }) {
  const x0 = event.clientX;
  const y0 = event.clientY;
  const rect = el.getBoundingClientRect();
  const dx = Math.min(x0 - rect.left, 200);
  const dy = Math.min(y0 - rect.top, 12); // the ghost is one line tall
  let ghost = null;
  let last = { clientX: x0, clientY: y0 }; // the pointer, for Option/Alt pressed mid-drag
  const place = (ev) => {
    ghost.style.left = `${ev.clientX - dx}px`;
    ghost.style.top = `${ev.clientY - dy}px`;
  };
  const move = (ev) => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      ghost = h("div", { class: "drag-ghost", "aria-hidden": "true", style: `width: ${Math.min(rect.width, 240)}px` }, text);
      document.body.append(ghost);
      document.body.classList.add("is-ghost-dragging"); // no text selection while dragging
      el.classList.add("is-dragging");
    }
    last = { clientX: ev.clientX, clientY: ev.clientY };
    place(ev);
    onOver(ev);
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("keyup", key, true);
    if (!ghost) return false;
    ghost.remove();
    document.body.classList.remove("is-ghost-dragging");
    el.classList.remove("is-dragging");
    // The click that ends a drag isn't a click on the bar or sheet.
    el.dataset.dragged = "1";
    setTimeout(() => delete el.dataset.dragged, 0);
    onEnd?.();
    return true;
  };
  const up = (ev) => {
    if (stop()) onDrop(ev);
  };
  const cancel = () => stop();
  const key = (ev) => {
    // Option/Alt pressed or let go mid-drag: copy or move.
    if (ev.key === "Alt" && ghost) return onOver({ ...last, altKey: ev.type === "keydown" });
    if (ev.key !== "Escape" || ev.type !== "keydown" || !ghost) return;
    ev.preventDefault();
    ev.stopPropagation(); // Esc cancels the drag; it doesn't close the folder
    stop();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
  window.addEventListener("keyup", key, true);
}
