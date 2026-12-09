// Grades as a spreadsheet (CSV) for a gradebook.
//
//   buildGradebook(data, { classIds, tasks, scores, shape }) -> { csv, students, pieces }
//     tasks:  the graded work to include (from insights' task list)
//     scores: "points" (e.g. 3, out of 4) or "percent" (e.g. 75)
//     shape:  "grid": a row per student, a column per piece of work
//             "long": a row per student per piece of work
//             "category": a row per student, a column per gradebook
//               category (Setup → Gradebook categories): the average
//               percent in it, each piece counting the same (always
//               percent; see data/categories.js)
//
// Missing work is "M" and absent "A" (codes many gradebooks read), unless
// the grading options count missing work as a set percent: then it's that
// number. Curves and a minimum score are applied (data/grading.js). Work
// not graded yet is left blank. Students are listed by name, as typed in
// the roster. With several classes, the first column says which class.

import { classLabel } from "./classes.js";
import { itemName } from "./classwork.js";
import { classStudents, resultGrid } from "./insights.js";
import { categoryScores, categoriesUsed } from "./categories.js";

// One CSV cell: quoted when needed. A cell that starts like a formula
// (= + - @) gets a leading ' so spreadsheets show it as text.
export function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const toCsv = (rows) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n"; // (﻿: so Excel reads accents)

const round1 = (n) => Math.round(n * 10) / 10;

function scoreCell(r, scores, grading) {
  if (!r) return "";
  if (r.status === "missing") {
    if (grading?.missing !== "percent" || r.credit === null) return "M";
    return scores === "percent" ? Math.round(r.credit) : round1((r.credit / 100) * r.max);
  }
  if (r.status === "absent") return "A";
  if (r.percent === null) return "";
  return scores === "percent" ? Math.round(r.percent) : round1(r.points);
}

export function buildGradebook(data, { classIds, tasks, scores = "points", shape = "grid" }) {
  const classes = classIds.map((id) => data.classes.find((k) => k.id === id)).filter(Boolean);
  const several = classes.length > 1;
  // Columns: each piece of work once (the same item in two classes is one
  // column), oldest first.
  const columns = [];
  for (const t of [...tasks].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))) {
    if (!columns.some((c) => c.itemId === t.itemId)) columns.push({ itemId: t.itemId, item: t.item, max: null });
  }

  const rows = [];
  let studentCount = 0;
  if (shape === "category") {
    const cats = categoriesUsed(tasks, data.categories);
    rows.push([...(several ? ["Class"] : []), "Student", ...cats.map((c) => c.name)]);
    rows.push([...(several ? [""] : []), "Out of (%)", ...cats.map(() => 100)]);
    for (const klass of classes) {
      const students = classStudents(data, klass.id);
      const grid = resultGrid(data, students, tasks.filter((t) => t.classId === klass.id));
      studentCount += students.length;
      for (const st of students) {
        const byId = new Map(categoryScores([...grid.get(st.id).values()], data.categories).map((c) => [c.id, c.percent]));
        rows.push([...(several ? [classLabel(klass)] : []), st.name, ...cats.map((c) => (byId.get(c.id) ?? null) === null ? "" : Math.round(byId.get(c.id)))]);
      }
    }
    return { csv: toCsv(rows), students: studentCount, pieces: columns.length, categories: cats.length };
  }
  if (shape === "grid") {
    const header = [...(several ? ["Class"] : []), "Student"];
    for (const c of columns) header.push(itemName(c.item));
    rows.push(header);
    const maxRow = [...(several ? [""] : []), scores === "percent" ? "Out of (%)" : "Out of"];
    const body = [];
    for (const klass of classes) {
      const students = classStudents(data, klass.id);
      const classTasks = tasks.filter((t) => t.classId === klass.id);
      const grid = resultGrid(data, students, classTasks);
      studentCount += students.length;
      for (const st of students) {
        const row = [...(several ? [classLabel(klass)] : []), st.name];
        for (const c of columns) {
          const task = classTasks.find((t) => t.itemId === c.itemId);
          const r = task ? grid.get(st.id).get(task.key) : null;
          if (r && c.max === null) c.max = r.max;
          row.push(scoreCell(r, scores, data.grading));
        }
        body.push(row);
      }
    }
    for (const c of columns) maxRow.push(scores === "percent" ? 100 : c.max ?? "");
    rows.push(maxRow, ...body);
  } else {
    rows.push([...(several ? ["Class"] : []), "Student", "Classwork", "Due", scores === "percent" ? "Percent" : "Score", ...(scores === "points" ? ["Out of"] : [])]);
    for (const klass of classes) {
      const students = classStudents(data, klass.id);
      const classTasks = [...tasks.filter((t) => t.classId === klass.id)].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
      const grid = resultGrid(data, students, classTasks);
      studentCount += students.length;
      for (const st of students) {
        for (const t of classTasks) {
          const r = grid.get(st.id).get(t.key);
          rows.push([...(several ? [classLabel(klass)] : []), st.name, itemName(t.item), t.date ?? "", scoreCell(r, scores, data.grading), ...(scores === "points" ? [r.max] : [])]);
        }
      }
    }
  }
  return { csv: toCsv(rows), students: studentCount, pieces: columns.length };
}

export function downloadCsv(name, csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
