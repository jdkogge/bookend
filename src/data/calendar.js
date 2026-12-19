// What each class has on each day, for the Calendar.
//
// dayEntries(dates, ctx) -> Map(date -> [entry])
//   entry: { classId, period (or null), units: [...], items: [...],
//            standalone: [...], note, sub }
//     units      [{ unit, placement, day, total, paused }]  day 3 of 8;
//                paused = a sub day pushed this class's work off today
//     items      [{ item, unit, placement, day, of }]      unit classwork today
//     standalone [{ item, placement, movedFrom }]          standalone today
//     note       this class's day note (or null)
//     sub        { absence, effect: "push" | "keep" } if you're out
//
// ctx: { schedule, classes, units, itemsByUnit, standaloneItems,
//        placements, dayNotes, onlyClassIds (Set or null) }

import { getAll, put, remove } from "./db.js";
import { classesOn, isSchoolDay, loadSchedule } from "./schedule.js";
import { unitDates, effectiveDate, hasSchedule, meetsOn, listPlacements } from "./scheduling.js";
import { absencesFor } from "./absences.js";
import { listClasses } from "./classes.js";
import { addDays } from "./dates.js";
import { periodDates, periodStart } from "./jobs.js";
import { listUnits, listAllItems, onTimeline } from "./classwork.js";

// ── Day notes ──────────────────────────────

export const listDayNotes = () => getAll("dayNotes");

// Save (or, when empty, remove) the note for one class on one day.
export async function setDayNote(existing, classId, date, text) {
  const clean = text.trim();
  if (!clean) {
    if (existing) await remove("dayNotes", existing.id, { label: "Delete day note" });
    return null;
  }
  return put("dayNotes", { ...existing, classId, date, text: clean }, { label: "Day note" });
}

// ── Entries ────────────────────────────────

export function dayEntries(dates, ctx) {
  const { schedule, placements } = ctx;
  const wanted = (classId) => !ctx.onlyClassIds || ctx.onlyClassIds.has(classId);
  const unitById = new Map(ctx.units.map((u) => [u.id, u]));
  const itemById = new Map(ctx.standaloneItems.map((i) => [i.id, i]));

  // Work out each unit placement's dates once.
  const unitPlacements = placements
    .filter((p) => p.kind === "unit" && unitById.has(p.unitId) && wanted(p.classId))
    .map((p) => {
      const items = ctx.itemsByUnit.get(p.unitId) ?? [];
      return { p, unit: unitById.get(p.unitId), items, dates: unitDates(p, items, schedule) };
    });
  const itemPlacements = placements
    .filter((p) => p.kind === "item" && itemById.has(p.itemId) && wanted(p.classId))
    .map((p) => ({ p, item: itemById.get(p.itemId), eff: effectiveDate(p, schedule) }));

  const result = new Map();
  for (const date of dates) {
    const entries = new Map(); // classId -> entry
    const entryFor = (classId, period = null) => {
      if (!entries.has(classId)) {
        entries.set(classId, { classId, period, units: [], items: [], standalone: [], note: null, sub: null });
      }
      return entries.get(classId);
    };
    if (isSchoolDay(date, schedule.closed)) {
      // Every class that meets today (in its period).
      for (const { period, classId } of classesOn(date, schedule)) if (wanted(classId)) entryFor(classId, period);
    }
    for (const { p, unit, items, dates: d } of unitPlacements) {
      const index = d.days.indexOf(date);
      if (index >= 0) {
        const e = entryFor(p.classId);
        e.units.push({ unit, placement: p, day: index + 1, total: d.days.length, paused: false });
        for (const item of items) {
          const info = d.items.get(item.id);
          const at = info?.dates.indexOf(date) ?? -1;
          if (at >= 0) e.items.push({ item, unit, placement: p, day: at + 1, of: info.dates.length });
        }
      } else if (d.start && date > d.start && date < d.end && meetsOn(p.classId, date, schedule)) {
        // The class meets, but a sub day pushed the unit's work off today.
        entryFor(p.classId).units.push({ unit, placement: p, day: null, total: d.days.length, paused: true });
      }
    }
    for (const { p, item, eff } of itemPlacements) {
      if (eff.date === date) entryFor(p.classId).standalone.push({ item, placement: p, movedFrom: eff.movedFrom });
    }
    for (const n of ctx.dayNotes) if (n.date === date && wanted(n.classId)) entryFor(n.classId).note = n;
    for (const e of entries.values()) {
      const [absence] = absencesFor(e.classId, date, schedule);
      if (absence) e.sub = { absence, effect: absence.effects[e.classId] };
      // Classes with no class schedule: no period, but still shown.
      if (!e.period && hasSchedule(e.classId, schedule)) {
        e.period = classesOn(date, schedule).find((x) => x.classId === e.classId)?.period ?? null;
      }
      e.items.sort((a, b) => (a.item.startDay ?? 0) - (b.item.startDay ?? 0));
    }
    result.set(date, [...entries.values()]);
  }
  return result;
}

// ── What a class works on ──────────────────

// Everything dayEntries needs, loaded fresh (for views other than Schedule).
export async function loadCalendarContext() {
  const [schedule, classes, units, allItems, placements] = await Promise.all([loadSchedule(), listClasses(), listUnits(), listAllItems(), listPlacements()]);
  const itemsByUnit = new Map();
  for (const i of allItems) if (i.unitId && onTimeline(i)) itemsByUnit.set(i.unitId, [...(itemsByUnit.get(i.unitId) ?? []), i]);
  for (const list of itemsByUnit.values()) list.sort((a, b) => a.startDay - b.startDay);
  return { schedule, classes, units, itemsByUnit, standaloneItems: allItems.filter((i) => !i.unitId), placements, dayNotes: [], onlyClassIds: null };
}

// The weeks (or school days, when jobs rotate daily) a class has met this
// school year before the date, then the date's own, met or not:
//   [{ start, workIds }]  (for jobsFor in jobs.js)
// workIds: the units (not paused) and classwork the class had then, to
// tell which jobs it needed.
export function jobPeriods(classId, date, rotate, ctx) {
  const { yearStart } = ctx.schedule.settings;
  // No start date set (or it's later): count from August 1.
  const august = `${Number(date.slice(0, 4)) - (date.slice(5) < "08-01" ? 1 : 0)}-08-01`;
  const last = periodStart(date, rotate);
  const periods = [];
  for (let at = periodStart(yearStart && yearStart <= date ? yearStart : august, rotate); at <= last; at = addDays(at, rotate === "day" ? 1 : 7)) {
    periods.push({ start: at, dates: periodDates(at, rotate) });
  }
  const days = classDays(classId, periods.flatMap((p) => p.dates), ctx);
  return periods
    .filter((p) => p.start === last || p.dates.some((d) => days.get(d).met))
    .map((p) => ({ start: p.start, workIds: new Set(p.dates.flatMap((d) => days.get(d).ids)) }));
}

// date -> { met, ids } for one class. Kept while the same loaded data is
// on screen, since pages ask about many dates.
const dayCache = new WeakMap(); // ctx.schedule -> Map(classId -> Map(date -> …))
function classDays(classId, dates, ctx) {
  if (!dayCache.has(ctx.schedule)) dayCache.set(ctx.schedule, new Map());
  const byClass = dayCache.get(ctx.schedule);
  if (!byClass.has(classId)) byClass.set(classId, new Map());
  const days = byClass.get(classId);
  const missing = dates.filter((d) => !days.has(d));
  for (const [date, entries] of dayEntries(missing, { ...ctx, onlyClassIds: new Set([classId]) })) {
    const ids = entries.flatMap((e) => [...e.units.filter((u) => !u.paused).map((u) => u.unit.id), ...e.items.map((i) => i.item.id), ...e.standalone.map((s) => s.item.id)]);
    days.set(date, { met: meetsOn(classId, date, ctx.schedule), ids });
  }
  return days;
}
