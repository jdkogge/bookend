// Grade levels for classes: Pre-K through 12th, plus "Mixed / other"
// for multi-grade, adult, or ungraded classes.

export const GRADES = [
  { id: "PK", label: "Pre-K", short: "PK" },
  { id: "K", label: "Kindergarten", short: "K" },
  { id: "1", label: "1st grade", short: "1" },
  { id: "2", label: "2nd grade", short: "2" },
  { id: "3", label: "3rd grade", short: "3" },
  { id: "4", label: "4th grade", short: "4" },
  { id: "5", label: "5th grade", short: "5" },
  { id: "6", label: "6th grade", short: "6" },
  { id: "7", label: "7th grade", short: "7" },
  { id: "8", label: "8th grade", short: "8" },
  { id: "9", label: "9th grade", short: "9" },
  { id: "10", label: "10th grade", short: "10" },
  { id: "11", label: "11th grade", short: "11" },
  { id: "12", label: "12th grade", short: "12" },
  { id: "other", label: "Mixed / other", short: "Other" },
];

// Grade ids from an earlier version, still shown correctly if saved.
const OLD_GRADES = {
  HSI: "High school I",
  HSII: "High school II",
  HSIII: "High school III",
};

export function gradeLabel(id) {
  return GRADES.find((g) => g.id === id)?.label ?? OLD_GRADES[id] ?? "No grade set";
}

// For sorting: Pre-K first, "Mixed / other" last.
export function gradeOrder(id) {
  const index = GRADES.findIndex((g) => g.id === id);
  if (index !== -1) return index;
  return id in OLD_GRADES ? GRADES.length - 1 : GRADES.length;
}

// Grade groups for the class list, including any old ids in use.
export function gradeGroups(classes) {
  const ids = [...GRADES.map((g) => g.id), ...Object.keys(OLD_GRADES)];
  return ids
    .map((id) => ({ id, label: gradeLabel(id), classes: classes.filter((c) => c.grade === id) }))
    .filter((group) => group.classes.length);
}

// Grade ranges on units and classwork: record.grade is the first grade
// and the optional record.gradeTo the last (e.g. 6th to 8th). With no
// gradeTo (or "Mixed / other", which has no order) it is one grade.
const ORDERED = GRADES.filter((g) => g.id !== "other").map((g) => g.id);

// The grade ids a unit or classwork covers, e.g. ["6", "7", "8"].
export function gradesOf(record) {
  const from = ORDERED.indexOf(record?.grade);
  const to = ORDERED.indexOf(record?.gradeTo);
  if (from !== -1 && to > from) return ORDERED.slice(from, to + 1);
  return record?.grade ? [record.grade] : [];
}

export const coversGrade = (record, id) => gradesOf(record).includes(id);

// Is there a range (more than one grade)?
export const isRange = (record) => gradesOf(record).length > 1;

// "6th–8th grade", "K–2nd grade", "Pre-K–K", "7th grade", or "No grade set".
export function gradeRangeLabel(record) {
  const grades = gradesOf(record);
  if (grades.length < 2) return gradeLabel(record?.grade);
  const name = (id) => (id === "K" ? "K" : gradeLabel(id).replace(/ grade$/, ""));
  const last = grades[grades.length - 1];
  return `${name(grades[0])}–${name(last)}${last === "K" ? "" : " grade"}`;
}

// The "to" grades that can follow a first grade (none for "Mixed / other").
export function laterGrades(from) {
  const at = ORDERED.indexOf(from);
  return at === -1 ? [] : GRADES.filter((g) => ORDERED.indexOf(g.id) > at);
}
