// Schedule → Day: one school day as an itinerary, class by class in bell
// order. Also printed: a full letter page, or two days as half pages.

import { h } from "../../ui/dom.js";
import { formatTime, formatLong } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { itemName, unitName, typeLabel } from "../../data/classwork.js";
import { labelMarks } from "../../ui/label-mark.js";
import { seatMark } from "./class-jobs.js";

const time = (p) => (p ? `${formatTime(p.start)}–${formatTime(p.end)}` : "");

// One class's block. onOpen(classId): select the class's day (screen only).
export function classBlock(c, date, { onOpen = null, labels = [] } = {}) {
  const name = c.klass ? classLabel(c.klass) : "A deleted class";
  const row = (label, ...content) => h("div", { class: "it-row" }, h("dt", {}, label), h("dd", {}, ...content));
  return h(
    "section",
    { class: "it-class", "aria-label": name },
    h(
      "header",
      { class: "it-head" },
      h("span", { class: "it-time num" }, time(c.period)),
      onOpen ? h("button", { type: "button", class: "it-name link-button", onclick: () => onOpen(c.classId) }, name) : h("span", { class: "it-name" }, name),
      c.period ? h("span", { class: "muted small" }, ` · ${c.period.name}`) : null,
    ),
    c.sub ? h("p", { class: "cal-sub" }, c.sub.effect === "push" ? "SUB · work waits" : "SUB · sub teaches") : null,
    h(
      "dl",
      { class: "it-rows" },
      c.units.length ? row("Unit", c.units.map((u) => `${unitName(u.unit)} · ${u.paused ? "paused" : `day ${u.day} of ${u.total}`}`).join("; ")) : null,
      row(
        "Classwork",
        c.work.length
          ? h(
              "ul",
              { class: "plain-list" },
              c.work.map((w) =>
                h(
                  "li",
                  {},
                  // The type first, so you can see what's coming: "Exit ticket: What did you learn?"
                  h("strong", { class: "it-type" }, typeLabel(w.item.type)),
                  w.part ? h("span", { class: "muted" }, ` (${w.part})`) : null,
                  w.item.prompt?.trim()
                    ? [": ", h("span", { class: "it-question" }, w.item.prompt.trim()), w.item.title?.trim() ? h("span", { class: "muted" }, ` · ${w.item.title.trim()}`) : null]
                    : `: ${itemName(w.item)}`,
                  labelMarks(w.item, labels),
                ),
              ),
            )
          : h("span", { class: "muted" }, "Nothing planned"),
      ),
      c.materials.length ? row("Materials", c.materials.join("; ")) : null,
      c.note ? row("Note", c.note) : null,
      c.jobs.length ? row("Jobs", c.jobs.map((r, i) => [i ? " · " : "", `${r.job.name}: `, r.job.perTable ? seatMark(r.seat, c.seats) : r.students.map((s) => s.name).join(", ")])) : null,
      c.checkIns.length
        ? row(
            "Check in",
            h(
              "ul",
              { class: "plain-list" },
              c.checkIns.map((x) => h("li", {}, h("strong", {}, x.student.name), h("span", { class: "muted" }, ` (${x.reasons.join("; ")})`))),
            ),
          )
        : null,
    ),
  );
}

export function dayItinerary(date, classDays, { closed = null, onOpen = null, labels = [] } = {}) {
  return h(
    "div",
    { class: "itinerary" },
    h("h2", { class: "it-date" }, formatLong(date)),
    closed
      ? h("p", { class: "muted" }, `No school: ${closed}`)
      : classDays.length
        ? classDays.map((c) => classBlock(c, date, { onOpen, labels }))
        : h("p", { class: "muted" }, "No classes meet this day."),
  );
}

// Print: pages = [[date, classDays, closed]...].
// layout: "full" (a letter page per day), "half" (two days per page), or
// "receipt" (80 mm receipt paper, one narrow column).
export function printItinerary(days, { layout = "full", labels = [] } = {}) {
  const half = layout === "half";
  const sheet = h("div", { class: `print-area itinerary-print is-${layout}` });
  // Receipt paper needs its own page size, only for this print.
  const pageSize = layout === "receipt" ? h("style", {}, "@page { size: 80mm 297mm; margin: 3mm 4mm; }") : null;
  if (pageSize) document.head.append(pageSize);
  const blocks = days.map(([date, list, closed]) => h("div", { class: "it-print-day" }, dayItinerary(date, list, { closed, labels })));
  if (half) for (let i = 0; i < blocks.length; i += 2) sheet.append(h("div", { class: "it-page" }, blocks[i], blocks[i + 1] ?? null));
  else for (const b of blocks) sheet.append(h("div", { class: "it-page" }, b));
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    pageSize?.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
}

// Ask how to print: "full", "half", "receipt", or "slides" (the jobs
// picture, views/parts/jobs-image.js); null if cancelled.
export function choosePrint({ intro, nextLabel, current = "full" }) {
  return new Promise((resolve) => {
    let answer = null;
    const radio = (value, label, detail) =>
      h(
        "label",
        { class: "check-label" },
        h("input", { type: "radio", name: "it-print", value, checked: value === current || null }),
        ` ${label}`,
        h("span", { class: "muted small" }, ` · ${detail}`),
      );
    const cancel = h("button", { type: "button" }, "Cancel");
    const print = h("button", { type: "button", class: "button-strong" }, "Print");
    const dialog = h(
      "dialog",
      { "aria-labelledby": "it-print-title" },
      h("h2", { id: "it-print-title" }, "Print the day"),
      h("p", {}, intro),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Layout"),
        radio("full", "Full page", "this day on one letter page"),
        radio("half", "Two days, half a page each", `this day and ${nextLabel} on one page`),
        radio("receipt", "Receipt paper (80 mm)", "this day in one narrow column, headings above their text"),
        radio("slides", "Jobs picture for slides", "a wide picture of each class’s jobs to copy or save, not printed"),
      ),
      h("div", { class: "dialog-actions" }, cancel, print),
    );
    // The jobs picture isn't printed, so the button says what happens next.
    const label = () => (print.textContent = dialog.querySelector('input[name="it-print"]:checked')?.value === "slides" ? "Make picture…" : "Print");
    dialog.addEventListener("change", label);
    label();
    cancel.addEventListener("click", () => dialog.close());
    print.addEventListener("click", () => {
      answer = dialog.querySelector('input[name="it-print"]:checked')?.value ?? "full";
      resolve(answer);
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    print.focus();
  });
}
