// Star summary (stars are stored as merits): each student's stars for a period, plus the class's,
// ready to copy (e.g. into a message to the homeroom teacher) or print.

import { h, fill, keyed } from "../../ui/dom.js";
import { formatRange } from "../../data/dates.js";
import { meritTotals, listMerits } from "../../data/merits.js";

// Reads the hearts fresh when it opens, so a heart given a moment ago counts.
export async function openHeartsSummary({ classId, className, students, periods, periodId }) {
  const merits = await listMerits(classId);
  const select = h("select", { id: "hearts-period" }, periods.map((p) => h("option", { value: p.id, selected: p.id === periodId }, p.label)));
  const body = h("div", {});
  const status = h("p", { class: "muted small", role: "status" });
  let text = "";

  function render() {
    const period = periods.find((p) => p.id === select.value) ?? periods[0];
    // Each student's count includes the class's stars.
    const { studentTotal, classTotal } = meritTotals(merits, period);
    const when = period.id === "all" ? "All time" : `${period.label}: ${formatRange(period.start, period.end)}`;
    const rows = students.map((s) => [s.name, studentTotal(s.id)]);
    const classLine = "Class stars (counted in each student’s stars)";
    text = [`${className} · Stars · ${when}`, ...rows.map(([name, n]) => `${name}\t${n}`), `${classLine}\t${classTotal}`].join("\n");
    fill(
      body,
      h("p", { class: "small" }, when),
      h(
        "table",
        { class: "data-table hearts-table" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Student"), h("th", { scope: "col", class: "num" }, "Stars"))),
        h(
          "tbody",
          {},
          rows.map(([name, n]) => h("tr", {}, h("th", { scope: "row" }, name), h("td", { class: "num" }, String(n)))),
          h("tr", { class: "total-row" }, h("th", { scope: "row" }, classLine), h("td", { class: "num" }, String(classTotal))),
        ),
      ),
    );
  }
  select.addEventListener("change", render);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Copied. Paste it into a message or spreadsheet.";
    } catch {
      // Clipboard blocked: select the text so ⌘C works.
      const area = h("textarea", { rows: 8, readonly: true, "aria-label": "Summary text" }, text);
      fill(status, keyed(`Copying was blocked here. The text is selected below: press {key:${/Mac|iPhone|iPad/.test(navigator.platform) ? "Meta+c" : "Ctrl+c"}}.`), area);
      area.select();
    }
  }

  function print() {
    // Print just the summary: a light-themed copy is shown only for printing.
    const sheet = h("div", { class: "print-area" }, h("h1", {}, `${className} · Stars`), body.cloneNode(true));
    document.body.append(sheet);
    document.body.classList.add("printing");
    const done = () => {
      document.body.classList.remove("printing");
      sheet.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000); // in case afterprint doesn't fire
  }

  const dialog = h(
    "dialog",
    { class: "hearts-dialog", "aria-labelledby": "hearts-title" },
    h("h2", { id: "hearts-title" }, `Star summary: ${className}`),
    h("div", { class: "filter-row" }, h("label", { for: "hearts-period" }, "Period ", select)),
    body,
    status,
    h(
      "div",
      { class: "dialog-actions" },
      h("button", { type: "button", onclick: copy }, "Copy"),
      h("button", { type: "button", onclick: print }, "Print"),
      h("button", { type: "button", class: "button-strong", onclick: () => dialog.close() }, "Done"),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  render();
  document.body.append(dialog);
  dialog.showModal();
  select.focus();
}
