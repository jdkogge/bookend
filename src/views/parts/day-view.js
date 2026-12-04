// Schedule → Day: one school day as an itinerary, class by class in bell
// order. Also printed: a full letter page, or two days as half pages.

import { h } from "../../ui/dom.js";
import { formatTime, formatLong } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { itemName, unitName, typeLabel } from "../../data/classwork.js";

const time = (p) => (p ? `${formatTime(p.start)}–${formatTime(p.end)}` : "");

// One class's block. onOpen(classId): select the class's day (screen only).
export function classBlock(c, date, { onOpen = null } = {}) {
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
                  itemName(w.item),
                  h("span", { class: "muted" }, ` · ${typeLabel(w.item.type)}${w.part ? ` (${w.part})` : ""}`),
                  w.item.prompt?.trim() ? h("div", { class: "it-question" }, `“${w.item.prompt.trim()}”`) : null,
                ),
              ),
            )
          : h("span", { class: "muted" }, "Nothing planned"),
      ),
      c.materials.length ? row("Materials", c.materials.join("; ")) : null,
      c.note ? row("Note", c.note) : null,
      c.jobs.length ? row("Jobs", c.jobs.map((r) => `${r.job.name}: ${r.students.map((s) => s.name).join(", ")}`).join(" · ")) : null,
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

export function dayItinerary(date, classDays, { closed = null, onOpen = null } = {}) {
  return h(
    "div",
    { class: "itinerary" },
    h("h2", { class: "it-date" }, formatLong(date)),
    closed
      ? h("p", { class: "muted" }, `No school: ${closed}`)
      : classDays.length
        ? classDays.map((c) => classBlock(c, date, { onOpen }))
        : h("p", { class: "muted" }, "No classes meet this day."),
  );
}

// Print: pages = [[date, classDays, closed]...]; half = two days per page.
export function printItinerary(days, { half }) {
  const sheet = h("div", { class: `print-area itinerary-print${half ? " is-half" : ""}` });
  const blocks = days.map(([date, list, closed]) => h("div", { class: "it-print-day" }, dayItinerary(date, list, { closed })));
  if (half) for (let i = 0; i < blocks.length; i += 2) sheet.append(h("div", { class: "it-page" }, blocks[i], blocks[i + 1] ?? null));
  else for (const b of blocks) sheet.append(h("div", { class: "it-page" }, b));
  document.body.append(sheet);
  document.body.classList.add("printing");
  const done = () => {
    document.body.classList.remove("printing");
    sheet.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
}

// Ask how to print: "full" or "half" (or null if cancelled).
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
      ),
      h("div", { class: "dialog-actions" }, cancel, print),
    );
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
