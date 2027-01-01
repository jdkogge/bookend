// A folder's outline (2026-12-27): an optional first draft, on its timeline,
// of where classwork will go and how many days a project might take. Only a
// guide: nothing else reads it (not the Calendar, Teach or scheduling).
//
// unit.outline: [{ id, name, start, days, description }], in class days
// (1 = the folder's first), earliest first. description may be missing. Parts never overlap; gaps are fine.

import { newId } from "./db.js";

export const outlineOf = (unit) => unit.outline ?? [];
export const partEnd = (part) => part.start + part.days - 1;
export const partName = (part) => part.name.trim() || "Untitled";
export const outlineLength = (parts) => Math.max(0, ...parts.map(partEnd));
export const newPart = (start, days = 1) => ({ id: newId(), name: "", start, days });

export const byStart = (parts) => [...parts].sort((a, b) => a.start - b.start);

// The free days a part drawn from one day to another covers, stopping at
// its neighbors: { start, days }, or null if it began on another part.
export function drawSpan(parts, from, to) {
  if (parts.some((p) => p.start <= from && partEnd(p) >= from)) return null;
  let first = Math.max(1, Math.min(from, to));
  let last = Math.max(from, to);
  for (const p of parts) {
    if (p.start > from) last = Math.min(last, p.start - 1);
    else first = Math.max(first, partEnd(p) + 1);
  }
  return { start: first, days: last - first + 1 };
}

// Move a part, or change its length. Later parts slide along just enough
// not to overlap; earlier parts stay put, so one can be in the way.
// Returns { parts } (new objects) or { inTheWay: part }.
export function placePart(parts, id, { start, days }) {
  const part = parts.find((p) => p.id === id);
  const others = byStart(parts.filter((p) => p !== part));
  let last = start + days - 1;
  const inTheWay = others.find((p) => p.start < part.start && p.start <= last && partEnd(p) >= start);
  if (inTheWay) return { inTheWay };
  const placed = [{ ...part, start, days }];
  for (const p of others) {
    if (p.start < part.start) {
      placed.push(p);
      continue;
    }
    const moved = { ...p, start: Math.max(p.start, last + 1) };
    last = partEnd(moved);
    placed.push(moved);
  }
  return { parts: byStart(placed) };
}
