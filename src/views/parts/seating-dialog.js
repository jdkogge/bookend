// A class's seating chart: assigned seats on or off, and each student's
// table and seat. Only needed so table jobs can name who sits in that seat
// at each table; classes that choose their own seats leave it off.
// Opened from Setup → Seating charts.

import { h, fill } from "../../ui/dom.js";
import { announce } from "../../ui/toolbar.js";
import { saveSeating } from "../../data/classes.js";
import { seatInfo } from "../../data/jobs.js";

export function openSeatingDialog(klass, students, seats) {
  const on = h("input", { type: "checkbox", id: "seating-on", checked: Boolean(klass.seated) });
  const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const inputs = sorted.map((s) => {
    const table = h("input", {
      type: "number", min: "1", max: "99", inputmode: "numeric", class: "seat-table-input",
      value: Number.isInteger(s.table) ? String(s.table) : "", "aria-label": `${s.name}: table`,
    });
    const seat = h(
      "select",
      { "aria-label": `${s.name}: seat` },
      h("option", { value: "" }, "—"),
      Array.from({ length: seats.count }, (_, i) => h("option", { value: String(i), selected: s.seat === i || null }, seatInfo(i, seats).name)),
    );
    return { student: s, table, seat };
  });
  const grid = h(
    "table",
    { class: "seat-chart" },
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Student"), h("th", { scope: "col" }, "Table"), h("th", { scope: "col" }, "Seat"))),
    h("tbody", {}, inputs.map(({ student, table, seat }) => h("tr", {}, h("th", { scope: "row" }, student.name), h("td", {}, table), h("td", {}, seat)))),
  );
  const clash = h("p", { class: "muted small", role: "status" });
  // Two students in the same seat at the same table: say so (allowed, to fix later).
  const check = () => {
    const seen = new Map();
    const same = [];
    for (const { student, table, seat } of inputs) {
      if (!table.value || !seat.value) continue;
      const key = `${table.value}|${seat.value}`;
      if (seen.has(key)) same.push(`${seen.get(key)} and ${student.name} (Table ${table.value}, ${seatInfo(Number(seat.value), seats).name})`);
      else seen.set(key, student.name);
    }
    fill(clash, same.length ? `Same seat: ${same.join("; ")}.` : "");
  };
  const toggle = () => {
    grid.hidden = !on.checked;
    check();
  };
  on.addEventListener("change", toggle);
  grid.addEventListener("change", check);
  const cancel = h("button", { type: "button" }, "Cancel");
  const save = h("button", { type: "button", class: "button-strong" }, "Save");
  const dialog = h(
    "dialog",
    { class: "export-dialog seat-dialog", "aria-labelledby": "seat-dialog-title" },
    h("h2", { id: "seat-dialog-title" }, `Seating chart · ${klass.name}`),
    h("p", {}, h("label", { class: "check-label", for: "seating-on" }, on, " This class has assigned seats")),
    h("p", { class: "muted small" }, "With assigned seats, table jobs also name who sits in that seat at each table. Leave it off if students choose their own seats; table jobs still work."),
    grid,
    clash,
    h("div", { class: "dialog-actions" }, cancel, save),
  );
  toggle();
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  save.addEventListener("click", async () => {
    const chart = Object.fromEntries(
      inputs.map(({ student, table, seat }) => {
        const t = Math.round(Number(table.value));
        return [student.id, table.value && seat.value && t >= 1 ? { table: t, seat: Number(seat.value) } : null];
      }),
    );
    await saveSeating(klass.id, on.checked, chart);
    dialog.close();
    announce(on.checked ? "Seating chart saved." : "Assigned seats off for this class.");
  });
  document.body.append(dialog);
  dialog.showModal();
  on.focus();
}
