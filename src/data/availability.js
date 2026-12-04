// When a class meets and what's already planned on those days, for
// choosing dates in the Schedule box (so there's no going back and forth
// to the Schedule tab).
//
//   const ctx = await loadAvailability();
//   busyDays(classId, ctx, { unitId, itemId }) -> Map(date -> ["Coil pots", ...])
//       (the unit or item being scheduled is left out)
//   meetingRuns(classId, ctx.schedule, from) -> [{ start, end, days: [iso] }]
//       stretches of meetings, e.g. one per rotation

import { loadSchedule } from "./schedule.js";
import { listUnits, listAllItems, unitName, itemName } from "./classwork.js";
import { listPlacements, unitDates, effectiveDate, teachesOn } from "./scheduling.js";
import { addDays } from "./dates.js";

const LOOK_AHEAD = 400; // days
const RUN_GAP = 7; // more days than this without a meeting starts a new stretch

export async function loadAvailability() {
  const [schedule, units, allItems, placements] = await Promise.all([loadSchedule(), listUnits(), listAllItems(), listPlacements()]);
  const itemsByUnit = new Map();
  for (const item of allItems) {
    if (!item.unitId) continue;
    if (!itemsByUnit.has(item.unitId)) itemsByUnit.set(item.unitId, []);
    itemsByUnit.get(item.unitId).push(item);
  }
  return {
    schedule,
    units: new Map(units.map((u) => [u.id, u])),
    standalone: new Map(allItems.filter((i) => !i.unitId).map((i) => [i.id, i])),
    itemsByUnit,
    placements,
  };
}

export function busyDays(classId, ctx, exclude = {}) {
  const busy = new Map();
  const add = (date, label) => {
    if (!date) return;
    if (!busy.has(date)) busy.set(date, []);
    busy.get(date).push(label);
  };
  for (const p of ctx.placements) {
    if (p.classId !== classId) continue;
    if (p.kind === "unit" && ctx.units.has(p.unitId) && p.unitId !== exclude.unitId) {
      const days = unitDates(p, ctx.itemsByUnit.get(p.unitId) ?? [], ctx.schedule).days;
      for (const d of days) add(d, unitName(ctx.units.get(p.unitId)));
    } else if (p.kind === "item" && ctx.standalone.has(p.itemId) && p.itemId !== exclude.itemId) {
      add(effectiveDate(p, ctx.schedule).date, itemName(ctx.standalone.get(p.itemId)));
    }
  }
  return busy;
}

export function meetingRuns(classId, schedule, from) {
  const runs = [];
  const last = schedule.settings.yearEnd || addDays(from, LOOK_AHEAD);
  let run = null;
  for (let d = from, i = 0; d <= last && i < LOOK_AHEAD; d = addDays(d, 1), i++) {
    if (!teachesOn(classId, d, schedule)) continue;
    const prev = run?.days[run.days.length - 1];
    if (!run || addDays(prev, RUN_GAP) < d) {
      run = { start: d, end: d, days: [] };
      runs.push(run);
    }
    run.days.push(d);
    run.end = d;
  }
  return runs;
}
