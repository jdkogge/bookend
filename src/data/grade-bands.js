// Grade bands: the teacher's own names for groups of grades, like
// "Primary" (K–2nd) or "Middle school" (6th–8th). Schools split grades
// differently, so the list starts empty. Optional.
//
// Kept in one data setting (part of backups): "gradeBands" =
//   [{ id, name, from, to }]   from/to: grade ids from grades.js
// Bands never overlap, so each grade is in at most one band. They are
// listed in grade order. Units and classwork keep their own grade range;
// a band is a quick way to fill one in, so deleting a band changes
// nothing else.

import { getSetting, setDataSetting, newId } from "./db.js";
import { GRADES, gradeOrder, gradesOf, gradeRangeLabel, gradeGroups } from "./grades.js";

// Grades that can be in a band ("Mixed / other" has no place in the order).
export const BAND_GRADES = GRADES.filter((g) => g.id !== "other");
const ids = BAND_GRADES.map((g) => g.id);

export async function listBands() {
  const bands = (await getSetting("gradeBands", [])) ?? [];
  return [...bands].sort((a, b) => gradeOrder(a.from) - gradeOrder(b.from));
}

const save = (bands) => setDataSetting("gradeBands", bands);

// The grade ids in a band, e.g. ["6", "7", "8"].
export const bandGrades = (band) => gradesOf({ grade: band.from, gradeTo: band.to });

// "6th–8th grade" for a band's grades.
export const bandRangeText = (band) => gradeRangeLabel({ grade: band.from, gradeTo: band.to });

// The band whose grades are exactly a unit's or classwork's, if any.
export function matchingBand(record, bands) {
  const mine = gradesOf(record).join(" ");
  return mine ? bands.find((b) => bandGrades(b).join(" ") === mine) ?? null : null;
}

// Does a unit's or classwork's whole range fit inside the band?
export function fitsBand(record, band) {
  const mine = gradesOf(record);
  const its = band ? bandGrades(band) : [];
  return mine.length > 0 && mine.every((g) => its.includes(g));
}

// "Middle school · 6th–8th grade" when the grades are exactly a named
// band's; otherwise "6th–8th grade", "7th grade" or "No grade set".
export function gradeText(record, bands = []) {
  const band = matchingBand(record, bands);
  const range = gradeRangeLabel(record);
  return band?.name ? `${band.name} · ${range}` : range;
}

// Heading for a band in the Classes list: "Middle school · 6–8" (short, so
// it fits the narrow panel), or "6th–8th grade" for a band with no name.
const shortGrade = (id) => GRADES.find((g) => g.id === id)?.short ?? id;
export function bandHeading(band) {
  if (!band.name) return bandRangeText(band);
  const grades = band.from === band.to ? shortGrade(band.from) : `${shortGrade(band.from)}–${shortGrade(band.to)}`;
  return `${band.name} · ${grades}`;
}

// Classes grouped for the Classes list: grades in a band sit together
// under the band ({ band, label, grades: [gradeGroup...] }); other grades
// are a group of their own ({ band: null, label, grades: [gradeGroup] }).
// Grade order is kept, so the list reads the same top to bottom.
export function classGroups(classes, bands) {
  const groups = [];
  for (const grade of gradeGroups(classes)) {
    const band = bandOf(grade.id, bands);
    const last = groups[groups.length - 1];
    if (band && last?.band === band) last.grades.push(grade);
    else groups.push({ band, label: band ? bandHeading(band) : grade.label, grades: [grade] });
  }
  return groups;
}

// The band a grade is in, if any.
export const bandOf = (gradeId, bands) => bands.find((b) => bandGrades(b).includes(gradeId)) ?? null;

// Grades no band has yet (other than the one being edited).
function takenBy(bands, exceptId) {
  return new Set(bands.filter((b) => b.id !== exceptId).flatMap(bandGrades));
}

// The first grades a band could start on, and the last grades it could
// end on after a given start, without running into another band.
export function startChoices(bands, band) {
  const taken = takenBy(bands, band?.id);
  return BAND_GRADES.filter((g) => !taken.has(g.id));
}
export function endChoices(bands, band) {
  const taken = takenBy(bands, band.id);
  const out = [];
  for (const id of ids.slice(ids.indexOf(band.from))) {
    if (taken.has(id)) break;
    out.push(BAND_GRADES.find((g) => g.id === id));
  }
  return out;
}

// A new band on the first grade no band has (null if every grade has one).
export async function addBand() {
  const bands = await listBands();
  const free = startChoices(bands, null)[0];
  if (!free) return null;
  const band = { id: newId(), name: "", from: free.id, to: free.id };
  await save([...bands, band]);
  return band;
}

// Change a band's name or grades. A new start keeps the end if it still
// fits; otherwise the band becomes that one grade.
export async function updateBand(id, changes) {
  const bands = await listBands();
  const band = bands.find((b) => b.id === id);
  if (!band) return;
  const next = { ...band, ...changes };
  if (!endChoices(bands, next).some((g) => g.id === next.to)) next.to = next.from;
  await save(bands.map((b) => (b.id === id ? next : b)));
}

export async function deleteBand(id) {
  await save((await listBands()).filter((b) => b.id !== id));
}
