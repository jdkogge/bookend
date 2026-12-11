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

// The ids of the units (not paused) and classwork a class has on any of
// the dates, e.g. to tell which jobs it needs that week.
export function workIdsFor(classId, dates, ctx) {
  const ids = new Set();
  for (const entries of dayEntries(dates, { ...ctx, onlyClassIds: new Set([classId]) }).values()) {
    for (const e of entries) {
      for (const u of e.units) if (!u.paused) ids.add(u.unit.id);
      for (const i of e.items) ids.add(i.item.id);
      for (const s of e.standalone) ids.add(s.item.id);
    }
  }
  return ids;
}
