// Calendar: what every class has, day by day. Week, Month or Day (V
// cycles them; remembered). One class's day opens in Teach (the Class
// view was retired in PLANS-REWORK step 5).
//
// Week:  Mon–Fri across, your periods down. Each cell is one class on one
//        day: its unit ("Coil pots · day 3 of 8"), that day's classwork,
//        standalone do-nows and exit tickets, a day note, and sub days.
// Month: a compact month; click a day to open its week.
// Day:   one school day, a short line per class (views/parts/day-view.js);
//        a class's name opens it in Teach.
//
// Left panel:  which classes to show.
// Right panel: the selected day (for one class) or piece of classwork.
// Drag classwork to another day of the same class to move it there.
//
// Keys: ←/→ previous/next week, month or day · N today ("now") ·
//       V week/month/day · Shift+D sub day · Shift+P Print day… (the
//       Roadmap) · Shift+W / Shift+M print the week / month · Esc clear
//       the selection

import { h, whileConnected, fill } from "../ui/dom.js";
import { announce, cantDo } from "../ui/toolbar.js";
import { goTo } from "../ui/navigate.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { openPickDialog } from "../ui/pick-dialog.js";
import { getSetting, setSetting } from "../data/db.js";
import { addDays, mondayOf, todayIso, formatShort, formatWithWeekday, toDate, isWeekend } from "../data/dates.js";
import { loadSchedule, rotationOn, scheduleWords } from "../data/schedule.js";
import { listClasses, classLabel } from "../data/classes.js";
import { gradeGroups, coversGrade } from "../data/grades.js";
import { listUnits, listAllItems, onTimeline, unitName, itemName, typeLabel, isQuick, createItem, saveItem } from "../data/classwork.js";
import { listPlacements, savePlacement, scheduleUnit, scheduleItem, shiftItem, meetingDays } from "../data/scheduling.js";
import { dayEntries, listDayNotes, setDayNote } from "../data/calendar.js";
import { editSubDay } from "./parts/sub-days.js";
import { dayItinerary, printItinerary, choosePrint, classNow } from "./parts/day-view.js";
import { printGrid } from "./parts/grid-print.js";
import { listLabels, labelsOf } from "../data/labels.js";
import { labelMarks } from "../ui/label-mark.js";
import { loadItineraryExtras, classDay, byPeriod } from "../data/itinerary.js";
import { isSchoolDay } from "../data/schedule.js";
import { openTeach } from "./teach.js";

let view = null;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

function createView(showDetail, setPanels) {
  const left = h("div", {});
  const main = h("div", { class: "calendar" });

  // Data
  let schedule = null;
  let classes = [];
  let units = [];
  let allItems = [];
  let placements = [];
  let dayNotes = [];
  let labels = []; // color labels, shown as marks on classwork

  // What's shown
  let mode = "week"; // or "month" or "day"
  let extras = null; // for the Day view: grades, notes, jobs (see itinerary.js)
  let anchor = todayIso(); // a date in the week/month shown
  let onlyClassIds = null; // Set of class ids, or null for all
  let selected = null; // { kind: "cell" | "item" | "standalone", classId, date, ... }

  const classOf = (id) => classes.find((c) => c.id === id);
  const className = (id) => (classOf(id) ? classLabel(classOf(id)) : "A deleted class");

  function ctx() {
    const itemsByUnit = new Map();
    for (const i of allItems) if (i.unitId && onTimeline(i)) itemsByUnit.set(i.unitId, [...(itemsByUnit.get(i.unitId) ?? []), i]);
    for (const list of itemsByUnit.values()) list.sort((a, b) => a.startDay - b.startDay);
    return {
      schedule,
      classes,
      units,
      itemsByUnit,
      standaloneItems: allItems.filter((i) => !i.unitId),
      placements,
      dayNotes,
      onlyClassIds,
    };
  }

  // ── Navigation ─────────────────────────
  // The next (or previous) school day; a weekend or no-school day moves on.
  function schoolDay(from, direction) {
    let d = from;
    for (let i = 0; i < 30 && !isSchoolDay(d, schedule.closed); i++) d = addDays(d, direction);
    return isSchoolDay(d, schedule.closed) ? d : from;
  }

  function step(direction) {
    if (mode === "day") anchor = schoolDay(addDays(anchor, direction), direction);
    else if (mode === "week") anchor = addDays(mondayOf(anchor), 7 * direction);
    else {
      const d = toDate(anchor);
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + direction);
      anchor = d.toISOString().slice(0, 10);
    }
    render();
  }
  function today() {
    anchor = mode === "day" ? schoolDay(todayIso(), 1) : todayIso();
    render();
  }
  function toggleMode(to = { week: "month", month: "day", day: "week" }[mode]) {
    if (to === "day" && mode !== "day") anchor = schoolDay(anchor === todayIso() || mondayOf(anchor) !== mondayOf(todayIso()) ? anchor : todayIso(), 1);
    mode = to;
    setSetting("calendarView", mode);
    render();
  }

  // ── Left panel: which classes ──────────
  function renderLeft() {
    const showing = (id) => !onlyClassIds || onlyClassIds.has(id);
    const setOnly = (ids) => {
      onlyClassIds = ids && ids.size < classes.length ? ids : null;
      setSetting("calendarClasses", onlyClassIds ? [...onlyClassIds] : null);
      render();
    };
    fill(
      left,
      h("p", { class: "muted small" }, "Show these classes:"),
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", class: "small-button", onclick: () => setOnly(null) }, "All"),
      ),
      classes.length
        ? gradeGroups(classes).map((g) =>
            h(
              "fieldset",
              { class: "plain-fieldset" },
              h("legend", { class: "label" }, g.label),
              g.classes.map((c) => {
                const box = h("input", { type: "checkbox", id: `cal-show-${c.id}`, checked: showing(c.id) });
                box.addEventListener("change", () => {
                  const ids = new Set(onlyClassIds ?? classes.map((x) => x.id));
                  if (box.checked) ids.add(c.id);
                  else ids.delete(c.id);
                  setOnly(ids);
                });
                return h("label", { for: `cal-show-${c.id}`, class: "check-label small" }, box, " ", classLabel(c));
              }),
            ),
          )
        : h("p", { class: "muted small" }, "No classes yet."),
    );
  }

  // ── Pieces of a day cell ───────────────
  // Dragging classwork: { kind: "item" | "standalone", placementId, itemId, classId, from }
  function draggableEntry(button, payload) {
    button.setAttribute("draggable", "true");
    button.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("application/x-calendar", JSON.stringify(payload));
      e.dataTransfer.effectAllowed = "move";
    });
    return button;
  }

  async function dropOn(classId, date, payload) {
    if (payload.classId !== classId) {
      cantDo("Classwork can only move to another day of the same class.");
      return;
    }
    if (payload.from === date) return;
    const p = placements.find((x) => x.id === payload.placementId);
    if (!p) return;
    if (payload.kind === "standalone") {
      await savePlacement({ ...p, date });
      announce(`Moved to ${formatWithWeekday(date)} for ${className(classId)}.`);
      return;
    }
    // Unit classwork: move it by the number of class meetings between the days.
    const days = meetingDays(classId, p.startDate, 400, schedule);
    const a = days.indexOf(payload.from);
    const b = days.indexOf(date);
    if (a < 0 || b < 0) {
      announce("That class doesn’t have class on that day.");
      return;
    }
    await shiftItem(p, payload.itemId, b - a);
    announce(`Moved ${b > a ? "later" : "earlier"} for ${className(classId)} only.`);
  }

  function makeDropTarget(el, classId, date) {
    el.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("application/x-calendar")) return;
      e.preventDefault();
      el.classList.add("drop-target");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-target"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drop-target");
      const payload = JSON.parse(e.dataTransfer.getData("application/x-calendar") || "null");
      if (payload) dropOn(classId, date, payload);
    });
  }

  const isSelected = (kind, match) => selected?.kind === kind && Object.entries(match).every(([k, v]) => selected[k] === v);

  function cellContent(entry, date) {
    const parts = [];
    if (entry.sub) {
      parts.push(
        h(
          "button",
          {
            type: "button",
            class: "cal-sub cal-sub-button",
            "aria-label": `Edit sub day, ${formatWithWeekday(date)} (${entry.sub.effect === "push" ? "work waits" : "sub teaches"})`,
            onclick: (e) => {
              e.stopPropagation();
              editSubDay(entry.sub.absence);
            },
          },
          entry.sub.effect === "push" ? "SUB · work waits" : "SUB · sub teaches",
        ),
      );
    }
    for (const u of entry.units) {
      parts.push(
        h(
          "p",
          { class: "cal-unit" },
          unitName(u.unit),
          h("span", { class: "muted" }, u.paused ? " · paused" : ` · day ${u.day} of ${u.total}`),
        ),
      );
    }
    for (const it of entry.items) {
      const label = isQuick(it.item.type) && it.of === 1 ? `◆ ${itemName(it.item)}` : `${itemName(it.item)}${it.of > 1 ? ` (${it.day}/${it.of})` : ""}`;
      parts.push(
        draggableEntry(
          h(
            "button",
            {
              type: "button",
              class: "cal-item",
              "aria-pressed": String(isSelected("item", { itemId: it.item.id, classId: entry.classId, date })),
              "aria-label": [itemName(it.item), typeLabel(it.item.type), className(entry.classId), formatWithWeekday(date), ...labelsOf(it.item, labels).map((l) => l.name)].join(", "),
              onclick: (e) => {
                e.stopPropagation();
                select({ kind: "item", itemId: it.item.id, unitId: it.unit.id, placementId: it.placement.id, classId: entry.classId, date });
              },
            },
            label,
            labelMarks(it.item, labels),
          ),
          { kind: "item", placementId: it.placement.id, itemId: it.item.id, classId: entry.classId, from: date },
        ),
      );
    }
    for (const s of entry.standalone) {
      parts.push(
        draggableEntry(
          h(
            "button",
            {
              type: "button",
              class: "cal-item",
              "aria-pressed": String(isSelected("standalone", { placementId: s.placement.id })),
              "aria-label": [itemName(s.item), typeLabel(s.item.type), className(entry.classId), formatWithWeekday(date), ...labelsOf(s.item, labels).map((l) => l.name)].join(", "),
              onclick: (e) => {
                e.stopPropagation();
                select({ kind: "standalone", itemId: s.item.id, placementId: s.placement.id, classId: entry.classId, date });
              },
            },
            `${isQuick(s.item.type) ? "◆ " : ""}${itemName(s.item)}`,
            labelMarks(s.item, labels),
            s.movedFrom ? h("span", { class: "muted" }, " (moved by sub day)") : null,
          ),
          { kind: "standalone", placementId: s.placement.id, itemId: s.item.id, classId: entry.classId, from: date },
        ),
      );
    }
    if (entry.note) parts.push(h("p", { class: "cal-note" }, entry.note.text));
    return parts;
  }

  // A whole cell (one class, one day) is a button-like area: click selects it.
  function cell(entry, date) {
    const box = h(
      "div",
      {
        class: `cal-cell${isSelected("cell", { classId: entry.classId, date }) ? " selected" : ""}`,
        "data-class": entry.classId,
        "data-date": date,
      },
      h(
        "button",
        {
          type: "button",
          class: "cal-class",
          "aria-label": `${className(entry.classId)}, ${formatWithWeekday(date)}: open day`,
          onclick: () => select({ kind: "cell", classId: entry.classId, date }),
        },
        className(entry.classId),
      ),
      cellContent(entry, date),
    );
    makeDropTarget(box, entry.classId, date);
    return box;
  }

  // ── Week ───────────────────────────────
  function renderWeek() {
    const monday = mondayOf(anchor);
    const dates = WEEKDAYS.map((_, i) => addDays(monday, i));
    const entries = dayEntries(dates, ctx());
    const periods = schedule.periods;
    const hasOther = dates.some((d) => entries.get(d).some((e) => !e.period));
    const rows = [...periods.map((p) => ({ id: p.id, label: p.name, period: p })), ...(hasOther || !periods.length ? [{ id: "other", label: periods.length ? "Other" : "Classes", period: null }] : [])];
    const today = todayIso();
    const block = rotationOn(monday, schedule.rotations) ?? rotationOn(addDays(monday, 4), schedule.rotations);
    const words = scheduleWords(schedule.settings.kind);

    const grid = h("div", { class: "cal-week", style: `grid-template-columns: minmax(4.5rem, 6rem) repeat(5, minmax(9rem, 1fr));` });
    grid.append(h("div", { class: "cal-corner" }));
    dates.forEach((d, i) => {
      const closed = schedule.closed.get(d);
      const subs = (schedule.absences ?? []).filter((a) => a.date === d);
      grid.append(
        h(
          "div",
          { class: `cal-day-head${d === today ? " today" : ""}`, style: `grid-column: ${i + 2};` },
          h("span", {}, `${WEEKDAYS[i]} ${formatShort(d)}`),
          closed ? h("span", { class: "muted small" }, ` · ${closed}`) : null,
          subs.map((a) =>
            h(
              "button",
              {
                type: "button",
                class: "cal-sub cal-head-sub",
                "aria-label": `Edit sub day, ${formatWithWeekday(d)}`,
                onclick: () => editSubDay(a),
              },
              a.periodIds?.length ? "Sub (part day)" : "Sub day",
            ),
          ),
        ),
      );
    });
    rows.forEach((row, r) => {
      grid.append(h("div", { class: "cal-period", style: `grid-row: ${r + 2};` }, row.label));
      dates.forEach((d, i) => {
        const closed = schedule.closed.get(d);
        const here = entries.get(d).filter((e) => (row.period ? e.period?.id === row.period.id : !e.period));
        const slot = h("div", { class: `cal-slot${closed ? " closed" : ""}${d === today ? " today" : ""}`, style: `grid-row: ${r + 2}; grid-column: ${i + 2};` });
        if (closed) slot.append(r === 0 ? h("p", { class: "muted small" }, closed) : "");
        else here.forEach((e) => slot.append(cell(e, d)));
        grid.append(slot);
      });
    });

    fill(
      main,
      h("h1", { class: "visually-hidden" }, "Calendar"),
      h(
        "div",
        { class: "cal-title" },
        h("h2", {}, `Week of ${formatShort(monday)}`),
        block ? h("span", { class: "muted" }, ` · ${words.block[0].toUpperCase() + words.block.slice(1)} ${block.number}`) : null,
        h("button", { type: "button", class: "small-button it-print-button", onclick: () => printWeek() }, "Print week…"),
      ),
      classes.length ? h("div", { class: "table-wrap" }, grid) : h("p", {}, "Add classes and a schedule to see them here."),
    );
  }

  // ── Month ──────────────────────────────
  function renderMonth() {
    const first = anchor.slice(0, 8) + "01";
    const firstDate = toDate(first);
    const monthName = firstDate.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
    const lastOfMonth = (() => {
      const d = toDate(first);
      d.setUTCMonth(d.getUTCMonth() + 1);
      d.setUTCDate(0);
      return d.toISOString().slice(0, 10);
    })();
    const start = mondayOf(first);
    const dates = [];
    for (let d = start; d <= lastOfMonth || dates.length % 5; d = addDays(d, 1)) if (!isWeekend(d)) dates.push(d);
    const entries = dayEntries(dates, ctx());
    const today = todayIso();

    const grid = h("div", { class: "cal-month" }, WEEKDAYS.map((w) => h("div", { class: "cal-month-head" }, w)));
    for (const d of dates) {
      const inMonth = d.slice(0, 7) === first.slice(0, 7);
      const closed = schedule.closed.get(d);
      const dayEntriesHere = entries.get(d);
      const lines = dayEntriesHere.slice(0, 6).map((e) => {
        const unit = e.units[0];
        const quick = [...e.items, ...e.standalone].filter((x) => isQuick(x.item.type)).length;
        return h(
          "li",
          {},
          h("span", { class: "muted" }, e.period ? `${e.period.name.replace(/^Period\s*/i, "P")} ` : ""),
          classOf(e.classId)?.name ?? "?",
          e.sub ? h("span", { class: "cal-sub" }, " · sub") : null,
          unit ? h("span", { class: "muted" }, ` · ${unitName(unit.unit)}${unit.paused ? "" : ` ${unit.day}/${unit.total}`}`) : null,
          quick ? ` ${"◆".repeat(Math.min(quick, 3))}` : null,
        );
      });
      grid.append(
        h(
          "button",
          {
            type: "button",
            class: `cal-month-day${inMonth ? "" : " outside"}${d === today ? " today" : ""}${closed ? " closed" : ""}`,
            "aria-label": `${formatWithWeekday(d)}: open the week`,
            onclick: () => {
              anchor = d;
              toggleMode("week");
            },
          },
          h("span", { class: "cal-month-date num" }, String(Number(d.slice(8)))),
          closed ? h("span", { class: "muted small" }, closed) : null,
          h("ul", { class: "plain-list" }, lines),
          dayEntriesHere.length > 6 ? h("span", { class: "muted small" }, `+${dayEntriesHere.length - 6} more`) : null,
        ),
      );
    }
    fill(main, h("h1", { class: "visually-hidden" }, "Calendar"), h("div", { class: "cal-title" }, h("h2", {}, monthName), h("button", { type: "button", class: "small-button it-print-button", onclick: () => printMonth() }, "Print month…")), grid);
  }

  // ── Right panel ────────────────────────
  function select(sel) {
    selected = sel;
    render();
  }

  function entryFor(classId, date) {
    return dayEntries([date], ctx()).get(date).find((e) => e.classId === classId) ?? null;
  }

  async function openInClasswork(unitId, itemId) {
    await setSetting("classworkSelection", { unitId: unitId ?? null, itemId: itemId ?? null });
    goTo("classwork");
  }

  async function addQuick(classId, date, type) {
    const values = await openFormDialog({
      title: `${type === "do-now" ? "Do-now" : "Exit ticket"} for ${className(classId)} · ${formatWithWeekday(date)}`,
      fields: [
        { name: "title", label: "Title", value: type === "do-now" ? "Do-now" : "Exit ticket", required: true },
        { name: "prompt", label: "Question", type: "textarea", hint: "what students answer" },
      ],
      submitLabel: "Add",
    });
    if (!values) return;
    const created = await createItem({ type, grade: classOf(classId)?.grade ?? "" });
    await saveItem({ ...created, title: values.title, prompt: values.prompt ?? "" });
    await scheduleItem(created.id, [{ classId, date }]);
    announce(`Added to ${className(classId)} on ${formatWithWeekday(date)}.`);
  }

  async function scheduleUnitHere(classId, date) {
    const options = units.filter((u) => !placements.some((p) => p.kind === "unit" && p.unitId === u.id && p.classId === classId));
    if (!options.length) {
      cantDo("No unscheduled folders for this class. Make one in Plans ({key:go-classwork}, then {key:classwork-new-unit}).");
      return;
    }
    const grade = classOf(classId)?.grade;
    const picked = await openPickDialog({
      title: `Start a folder for ${className(classId)} on ${formatWithWeekday(date)}`,
      intro: "Choose the folder to start here (day 1).",
      items: options.map((u) => ({ id: u.id, label: unitName(u), detail: coversGrade(u, grade) ? "this grade" : "", group: coversGrade(u, grade) ? "This grade" : "Other folders" })),
    });
    if (!picked?.length) return;
    await scheduleUnit(picked[0], [{ classId, date }]);
    announce(`Scheduled ${unitName(units.find((u) => u.id === picked[0]))} for ${className(classId)}.`);
  }

  function renderRight() {
    if (!selected) {
      showDetail(h("p", { class: "muted" }, "Select a class’s day or a piece of classwork."));
      return;
    }
    const { classId, date } = selected;
    const entry = entryFor(classId, date);

    if (selected.kind === "item" || selected.kind === "standalone") {
      const item = allItems.find((i) => i.id === selected.itemId);
      if (!item) {
        selected = null;
        return renderRight();
      }
      const p = placements.find((x) => x.id === selected.placementId);
      const unit = item.unitId ? units.find((u) => u.id === item.unitId) : null;
      const it = entry?.items.find((x) => x.item.id === item.id);
      showDetail(
        h(
          "div",
          {},
          h("h3", { class: "summary-title" }, itemName(item)),
          h(
            "dl",
            { class: "summary" },
            h("dt", {}, "Type"),
            h("dd", {}, typeLabel(item.type)),
            unit ? [h("dt", {}, "Folder"), h("dd", {}, unitName(unit))] : null,
            h("dt", {}, "Class"),
            h("dd", {}, className(classId)),
            h("dt", {}, "When"),
            h("dd", {}, formatWithWeekday(date), it && it.of > 1 ? ` (day ${it.day} of ${it.of})` : ""),
          ),
          item.prompt ? h("p", { class: "small" }, h("strong", {}, "Question: "), item.prompt) : null,
          item.notes ? h("p", { class: "small" }, h("strong", {}, "Lesson notes: "), item.notes) : null,
          h(
            "div",
            { class: "button-row" },
            selected.kind === "item" && p
              ? [
                  h("button", { type: "button", class: "small-button", onclick: () => shiftItem(p, item.id, -1) }, "‹ Earlier"),
                  h("button", { type: "button", class: "small-button", onclick: () => shiftItem(p, item.id, 1) }, "Later ›"),
                ]
              : null,
            selected.kind === "standalone" && p
              ? h(
                  "button",
                  {
                    type: "button",
                    class: "small-button",
                    onclick: async () => {
                      const v = await openFormDialog({ title: "Change date", fields: [{ name: "date", label: "Date", type: "date", value: p.date, required: true }] });
                      if (v) await savePlacement({ ...p, date: v.date });
                    },
                  },
                  "Change date…",
                )
              : null,
            h("button", { type: "button", class: "small-button", onclick: () => openInClasswork(item.unitId, item.id) }, "Open in Plans"),
          ),
          selected.kind === "item" ? h("p", { class: "muted small" }, "Earlier/Later (or dragging) moves it for this class only.") : null,
        ),
      );
      return;
    }

    // A class's day.
    const unitsToday = entry?.units ?? [];
    showDetail(
      h(
        "div",
        {},
        h("h3", { class: "summary-title" }, className(classId)),
        h("p", { class: "small" }, formatWithWeekday(date), entry?.period ? ` · ${entry.period.name}` : ""),
        entry?.sub
          ? h("p", { class: "small cal-sub" }, entry.sub.effect === "push" ? "Sub day: this class’s classwork waits for you." : "Sub day: the sub teaches the plan.", entry.sub.absence.note ? ` (${entry.sub.absence.note})` : "")
          : null,
        unitsToday.map((u) => h("p", { class: "small" }, h("strong", {}, unitName(u.unit)), u.paused ? " · paused by a sub day" : ` · day ${u.day} of ${u.total}`)),
        noteField(classId, date, entry),
        addOnThisDay(classId, date, entry),
      ),
    );
  }

  // The day note for one class on one day (autosaves while typing).
  function noteField(classId, date, entry) {
    const note = entry?.note ?? null;
    const noteBox = h("textarea", { id: "day-note", rows: 4, placeholder: "Just for this class, this day" }, note?.text ?? "");
    let timer = null;
    const saveNote = () => {
      clearTimeout(timer);
      timer = null;
      setDayNote(entryFor(classId, date)?.note ?? null, classId, date, noteBox.value);
    };
    noteBox.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(saveNote, 600);
    });
    noteBox.addEventListener("change", saveNote);
    return h("div", { class: "form-row" }, h("label", { for: "day-note" }, "Day note"), noteBox);
  }

  function addOnThisDay(classId, date, entry) {
    return [
      h("h4", { class: "label" }, "Add on this day"),
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", class: "small-button", onclick: () => addQuick(classId, date, "do-now") }, "+ Do-now…"),
        h("button", { type: "button", class: "small-button", onclick: () => addQuick(classId, date, "exit-ticket") }, "+ Exit ticket…"),
        h("button", { type: "button", class: "small-button", onclick: () => scheduleUnitHere(classId, date) }, "Start a folder here…"),
        entry?.sub
          ? h("button", { type: "button", class: "small-button", onclick: () => editSubDay(entry.sub.absence) }, "Edit sub day…")
          : h("button", { type: "button", class: "small-button", onclick: () => editSubDay(null, { date }) }, "Sub day…"),
      ),
    ];
  }

  // ── Drawing ────────────────────────────
  function render() {
    if (!schedule) return;
    renderLeft();
    showModeButtons();
    if (mode === "week") renderWeek();
    else if (mode === "month") renderMonth();
    else renderDay();
    renderRight();
  }

  // No right panel on the Day view (a class's name opens it in Teach).
  function showModeButtons() {
    setPanels?.({ left: true, right: mode !== "day" });
  }

  // ── Day: the itinerary ─────────────────
  function classDaysOn(date) {
    if (!extras) return [];
    const c = ctx();
    return (dayEntries([date], c).get(date) ?? []).map((e) => classDay(e, date, extras, c)).sort(byPeriod);
  }

  function renderDay() {
    const date = anchor;
    fill(
      main,
      h("h1", { class: "visually-hidden" }, "Calendar"),
      h(
        "div",
        { class: "cal-title" },
        h("h2", {}, "Day"),
        h("span", { class: "muted" }, date === todayIso() ? " · today" : ""),
        h("button", { type: "button", class: "small-button it-print-button", onclick: () => printDays() }, "Print…"),
      ),
      classes.length
        ? dayItinerary(date, classDaysOn(date), {
            closed: schedule.closed.get(date) ?? null,
            onOpen: (id) => openTeach(id, date),
            now: date === todayIso() ? classNow(classDaysOn(date), { onlyNow: true })?.classId : null,
            labels,
          })
        : h("p", {}, "Add classes and a schedule to see them here."),
    );
  }

  // Print day…: the shown day's Roadmap (or the selected / today's day in
  // Week and Month): a full page, two school days as half pages, or
  // receipt paper. Slides and slips are made in Teach, one class at a time.
  async function printDays() {
    const first = mode === "day" ? anchor : selected?.date ?? schoolDay(todayIso(), 1);
    const saved = await getSetting("itineraryLayout");
    if (!extras) extras = await loadItineraryExtras();
    const layout = await choosePrint({
      intro: `${formatWithWeekday(first)}: a roadmap of each class (time, classwork, materials, notes, jobs, who to check in with). Slides and slips are made in Teach ({key:teach-print}), one class at a time.`,
      nextLabel: formatWithWeekday(schoolDay(addDays(first, 1), 1)),
      layout: ["full", "half", "receipt"].includes(saved) ? saved : "full",
    });
    if (!layout) return;
    setSetting("itineraryLayout", layout);
    const dates = layout === "half" ? [first, schoolDay(addDays(first, 1), 1)] : [first];
    printItinerary(dates.map((d) => [d, classDaysOn(d), schedule.closed.get(d) ?? null]), { layout, labels });
  }

  // Print week… / Print month…: classes × days on landscape letter
  // (views/parts/grid-print.js). The week or month shown; from the Month
  // view, Print week… takes the selected day's week (else today's, else the
  // month's first).
  function shownDate() {
    if (mode !== "month") return anchor;
    if (selected?.date) return selected.date;
    const today = todayIso();
    return today.slice(0, 7) === anchor.slice(0, 7) ? today : anchor.slice(0, 8) + "01";
  }
  function weekOf(monday, month = null) {
    return {
      title: `Week of ${formatShort(monday)}`,
      days: WEEKDAYS.map((_, i) => {
        const date = addDays(monday, i);
        return { date, closed: schedule.closed.get(date) ?? null, list: classDaysOn(date), outside: month ? date.slice(0, 7) !== month : false };
      }),
    };
  }
  async function printWeek() {
    if (!schedule) return;
    if (!classes.length) return cantDo("Add classes and a schedule first, then print the week.");
    if (!extras) extras = await loadItineraryExtras();
    printGrid([weekOf(mondayOf(shownDate()))]);
  }
  async function printMonth() {
    if (!schedule) return;
    if (!classes.length) return cantDo("Add classes and a schedule first, then print the month.");
    if (!extras) extras = await loadItineraryExtras();
    const month = shownDate().slice(0, 7);
    const weeks = [];
    // Every week with a weekday in the month (the first may start in the
    // month before; its outside days print gray).
    for (let monday = mondayOf(month + "-01"); monday.slice(0, 7) <= month; monday = addDays(monday, 7))
      if (WEEKDAYS.some((_, i) => addDays(monday, i).slice(0, 7) === month)) weeks.push(weekOf(monday, month));
    const heading = toDate(month + "-01").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
    printGrid(weeks, { heading });
  }

  // A class's meetings in the week ahead: the school days from date
  // through the next six days on which the class meets.
  function weekAhead(classId, date) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(date, i);
      if (!isSchoolDay(d, schedule.closed)) continue;
      const day = classDaysOn(d).find((c) => c.classId === classId);
      if (day) week.push({ date: d, day });
    }
    return week;
  }

  let loading = null;
  let again = false;
  let loaded = false;
  // A shortcut pressed while the page is still loading waits for the
  // saved view (week, month or day) instead of acting on the default one.
  const whenLoaded = (fn) => (...args) => (loaded ? fn(...args) : (loading ?? refresh()).then(() => fn(...args)));
  function refresh() {
    if (loading) {
      again = true;
      return loading;
    }
    loading = (async () => {
      do {
        again = false;
        await load();
      } while (again);
      loading = null;
    })();
    return loading;
  }

  async function load() {
    let savedMode;
    let savedClasses;
    [schedule, classes, units, allItems, placements, dayNotes, savedMode, savedClasses, labels] = await Promise.all([
      loadSchedule(),
      listClasses(),
      listUnits(),
      listAllItems(),
      listPlacements(),
      listDayNotes(),
      getSetting("calendarView"),
      getSetting("calendarClasses"),
      listLabels(),
    ]);
    // "class" was the Class view, retired for Teach.
    if (savedMode) mode = savedMode === "class" ? "day" : savedMode;
    extras = await loadItineraryExtras();
    loaded = true;
    onlyClassIds = savedClasses ? new Set(savedClasses.filter((id) => classes.some((c) => c.id === id))) : null;
    // Don't redraw the day note while it's being typed in.
    const typingNote = document.activeElement?.id === "day-note";
    // Keep keyboard focus on a ticked checkbox (or button) across the redraw.
    const focusId = document.activeElement?.id;
    if (typingNote) {
      renderLeft();
      if (mode === "week") renderWeek();
      else if (mode === "month") renderMonth();
      else if (mode === "day") renderDay();
    } else {
      render();
      if (focusId && document.activeElement === document.body) document.getElementById(focusId)?.focus();
    }
  }

  whileConnected(main, "datachange", refresh);
  whileConnected(main, "settingschange", (e) => {
    if (e.detail?.name === "all") refresh();
  });

  return {
    left,
    main,
    refresh,
    step: whenLoaded(step),
    today: whenLoaded(today),
    toggleMode: whenLoaded(toggleMode),
    printDays: whenLoaded(printDays),
    printWeek: whenLoaded(printWeek),
    printMonth: whenLoaded(printMonth),
    clear: () => select(null),
  };
}

export const calendarPage = {
  path: "calendar",
  cheatSheet: [
    {
      title: "Moving around",
      rows: [
        { ids: ["calendar-prev", "calendar-next"], text: "Previous / next week, month, or day" },
        { ids: ["calendar-today"], text: "Go to today" },
        { ids: ["calendar-toggle"], text: "Week, month, or day view" },
        { ids: ["calendar-print"], text: "Print the day’s Roadmap (full page, two half pages, or receipt paper)" },
        { ids: ["calendar-print-week"], text: "Print the week: classes × days, landscape" },
        { ids: ["calendar-print-month"], text: "Print the month, week by week: classes × days, landscape" },
        { ids: ["calendar-clear"], text: "Clear the selection" },
      ],
    },
    {
      title: "Adding",
      rows: [
        { ids: ["calendar-sub-day"], text: "Sub day (you’re out)" },
      ],
    },
  ],
  title: "Calendar",
  glyph: "▦",
  shortcut: "c",
  actions: [
    { id: "calendar-prev", key: "ArrowLeft", label: "‹ Previous", description: "Previous week or month", run: () => view?.step(-1) },
    { id: "calendar-today", key: "n", label: "Today", description: "Go to today", run: () => view?.today() },
    { id: "calendar-next", key: "ArrowRight", label: "Next ›", description: "Next week or month", run: () => view?.step(1) },
    { id: "calendar-toggle", key: "v", label: "Week / Month / Day", description: "Switch between week, month, and day", run: () => view?.toggleMode() },
    { id: "calendar-print", key: "Shift+P", label: "Print day…", description: "Print the day’s Roadmap", run: () => view?.printDays() },
    { id: "calendar-print-week", key: "Shift+W", label: "Print week…", description: "Print the week as classes × days, landscape", run: () => view?.printWeek(), toolbar: false },
    { id: "calendar-print-month", key: "Shift+M", label: "Print month…", description: "Print the month week by week as classes × days, landscape", run: () => view?.printMonth(), toolbar: false },
    { id: "calendar-sub-day", key: "Shift+D", label: "+ Sub day", description: "Add a sub day (you’re out)", run: () => editSubDay() },
    { id: "calendar-clear", key: "Escape", description: "Clear the selection", run: () => view?.clear(), toolbar: false },
  ],
  render: ({ showDetail, setPanels }) => {
    view = createView(showDetail, setPanels);
    view.refresh();
    return {
      leftTitle: "Classes",
      left: view.left,
      main: view.main,
      rightTitle: "Day",
      right: h("p", { class: "muted" }, "Select a class’s day or a piece of classwork."),
    };
  },
};

