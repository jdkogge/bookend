// Schedule → Day: one school day as an itinerary, class by class in bell
// order. Also printed (the Roadmap): a full letter page, two days as half
// pages, or receipt paper.

import { h } from "../../ui/dom.js";
import { formatTime, formatLong } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { itemName, unitName, typeLabel } from "../../data/classwork.js";
import { labelMarks } from "../../ui/label-mark.js";
import { seatMark } from "./class-jobs.js";
import { SLIDES } from "./slides.js";
import { cantDo } from "../../ui/toolbar.js";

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
      c.units.length ? row("Folder", c.units.map((u) => `${unitName(u.unit)} · ${u.paused ? "paused" : `day ${u.day} of ${u.total}`}`).join("; ")) : null,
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

// Ask what to make of the day: a printed Roadmap (layout "full", "half"
// or "receipt"), Slides (pictures, views/parts/slides.js), or Slips
// (printed do-nows and exit tickets, views/parts/slips.js).
// Resolves { kind: "roadmap", layout }, { kind: "slides", slides: [ids] }
// or { kind: "slips", copies: "one" | "class" }, or null if cancelled.
export function choosePrint({ intro, nextLabel, kind = "roadmap", layout = "full", slides = SLIDES.map((s) => s.id), copies = "one" }) {
  return new Promise((resolve) => {
    let answer = null;
    const radio = (name, value, label, detail, checked) =>
      h(
        "label",
        { class: "check-label" },
        h("input", { type: "radio", name, value, checked: checked || null }),
        ` ${label}`,
        detail ? h("span", { class: "muted small" }, ` · ${detail}`) : null,
      );
    const roadmap = h(
      "fieldset",
      { class: "export-fieldset", id: "it-roadmap" },
      h("legend", { class: "label" }, "Roadmap layout"),
      radio("it-print", "full", "Full page", "this day on one letter page", layout === "full"),
      radio("it-print", "half", "Two days, half a page each", `this day and ${nextLabel} on one page`, layout === "half"),
      radio("it-print", "receipt", "Receipt paper (80 mm)", "this day in one narrow column, headings above their text", layout === "receipt"),
    );
    const slideBox = h(
      "fieldset",
      { class: "export-fieldset", id: "it-slides" },
      h("legend", { class: "label" }, "Slides for each class"),
      SLIDES.map((s) => h("label", { class: "check-label" }, h("input", { type: "checkbox", name: "it-slide", value: s.id, checked: slides.includes(s.id) || null }), ` ${s.label}`)),
    );
    const slipBox = h(
      "fieldset",
      { class: "export-fieldset", id: "it-slips" },
      h("legend", { class: "label" }, "Slips: two half-page slips on each sheet"),
      radio("it-copies", "one", "One sheet of each", "copy as many as you need", copies === "one"),
      radio("it-copies", "class", "Enough for every student", "one slip per student on each class’s roster", copies === "class"),
    );
    const cancel = h("button", { type: "button" }, "Cancel");
    const go = h("button", { type: "button", class: "button-strong" }, "Print");
    const dialog = h(
      "dialog",
      { "aria-labelledby": "it-print-title" },
      h("h2", { id: "it-print-title" }, "Print the day"),
      h("p", {}, intro),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Make"),
        radio("it-kind", "roadmap", "Roadmap", "the day class by class, printed for you", kind === "roadmap"),
        radio("it-kind", "slides", "Slides", "wide pictures to copy or save for the class, not printed", kind === "slides"),
        radio("it-kind", "slips", "Slips", "the day’s do-nows and exit tickets, lined, with blanks for name, date and class", kind === "slips"),
      ),
      roadmap,
      slideBox,
      slipBox,
      h("div", { class: "dialog-actions" }, cancel, go),
    );
    const chosen = (name) => dialog.querySelector(`input[name="${name}"]:checked`)?.value;
    // Show only the chosen kind's options; the button says what happens next.
    const update = () => {
      const k = chosen("it-kind");
      roadmap.hidden = k !== "roadmap";
      slideBox.hidden = k !== "slides";
      slipBox.hidden = k !== "slips";
      go.textContent = k === "slides" ? "Make slides…" : k === "slips" ? "Print slips" : "Print";
    };
    dialog.addEventListener("change", update);
    update();
    cancel.addEventListener("click", () => dialog.close());
    go.addEventListener("click", () => {
      if (chosen("it-kind") === "slides") {
        const picked = [...dialog.querySelectorAll('input[name="it-slide"]:checked')].map((i) => i.value);
        if (!picked.length) return cantDo("Choose at least one slide to make.");
        answer = { kind: "slides", slides: picked };
      } else if (chosen("it-kind") === "slips") answer = { kind: "slips", copies: chosen("it-copies") ?? "one" };
      else answer = { kind: "roadmap", layout: chosen("it-print") ?? "full" };
      resolve(answer);
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
    go.focus();
  });
}
