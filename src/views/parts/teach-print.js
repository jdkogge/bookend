// Teach → Print…: for the class shown, its script printed as a "program"
// (letter paper, portrait), its slides, or its slips for that day.
//
// The program follows a teacher's own written scripts: the day's title and
// class, an overview of the sections with their minutes (transitions in
// italics), the Documents and Preparation checklists (ticked ones print
// with a ✓), this week's jobs, then each section with its clock times,
// what's on the tables, and its steps (start time and minutes, each line
// with its kind in the margin). An optional Notes column leaves room to
// write. Check-ins and the day note are left off: a script may be left on
// a desk or given to a sub. Always light, like all printing.

import { h } from "../../ui/dom.js";
import { cantDo } from "../../ui/toolbar.js";
import { SLIDES } from "./slides.js";

// Ask what to print. slips: [{ key, label, students, sheets }].
// language: a Language menu for slides and slips (see print-language.js), or null.
// Resolves { kind: "script", notes } / { kind: "slides", slides: [ids] } /
// { kind: "slip", keys: [slip keys] }, or null when cancelled.
export function chooseTeachPrint({ heading, kind = "script", notes = false, slides = SLIDES.map((s) => s.id), slips = [], language = null }) {
  return new Promise((resolve) => {
    let answer = null;
    const radio = (value, label, detail) =>
      h(
        "label",
        { class: "check-label" },
        h("input", { type: "radio", name: "tp-kind", value, checked: kind === value || null }),
        ` ${label}`,
        h("span", { class: "muted small" }, ` · ${detail}`),
      );
    const notesBox = h("input", { type: "checkbox", id: "tp-notes", checked: notes || null });
    const scriptBox = h(
      "fieldset",
      { class: "export-fieldset", "data-for": "script" },
      h("legend", { class: "label" }, "The script"),
      h("label", { class: "check-label", for: "tp-notes" }, notesBox, " A Notes column on the right, to write in"),
    );
    const slideBox = h(
      "fieldset",
      { class: "export-fieldset", "data-for": "slides" },
      h("legend", { class: "label" }, "Slides"),
      SLIDES.map((s) => h("label", { class: "check-label" }, h("input", { type: "checkbox", name: "tp-slide", value: s.id, checked: slides.includes(s.id) || null }), ` ${s.label}`)),
    );
    // Only this class's slips for this day, each with how many sheets
    // give every student one (two slips on a sheet, rounded up).
    const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
    const copies = h("p", { class: "muted small" });
    const slipBox = h(
      "fieldset",
      { class: "export-fieldset", "data-for": "slip" },
      h("legend", { class: "label" }, "Slips to print: two half-page slips on each sheet"),
      slips.length
        ? slips.map((s) =>
            h(
              "label",
              { class: "check-label" },
              h("input", { type: "checkbox", name: "tp-slip", value: s.key, checked: true }),
              ` ${s.label}`,
              h("span", { class: "muted small" }, ` · ${plural(s.students, "student")} → `),
              h("b", { class: "num" }, plural(s.sheets, "sheet")),
            ),
          )
        : h("p", { class: "muted" }, "No slips for this class on this day: no do-now, exit ticket or Feedback, and no standards or criteria."),
      slips.length ? copies : null,
    );
    const cancel = h("button", { type: "button" }, "Cancel");
    const go = h("button", { type: "button", class: "button-strong" }, "Print");
    const dialog = h(
      "dialog",
      { "aria-labelledby": "tp-title" },
      h("h2", { id: "tp-title" }, `Print · ${heading}`),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Make"),
        radio("script", "The script", "a program for this class, on letter paper"),
        radio("slides", "Slides", "wide pictures to copy or save, not printed"),
        radio("slip", "Slips", "with blanks for name, date and class"),
      ),
      scriptBox,
      slideBox,
      slipBox,
      language?.element,
      h("div", { class: "dialog-actions" }, cancel, go),
    );
    const chosen = () => dialog.querySelector('input[name="tp-kind"]:checked')?.value ?? "script";
    const update = () => {
      const k = chosen();
      for (const f of [scriptBox, slideBox, slipBox]) f.hidden = f.dataset.for !== k;
      if (language) language.element.hidden = k === "script";
      go.textContent = k === "slides" ? "Make slides…" : k === "slip" ? "Print slips" : "Print";
      const ticked = slips.filter((x) => dialog.querySelector(`input[name="tp-slip"][value="${CSS.escape(x.key)}"]`)?.checked);
      copies.textContent =
        ticked.length > 1
          ? "Prints one sheet of each. The print window’s Copies number applies to every sheet, so to print each one’s number of sheets, tick one at a time."
          : ticked.length
            ? `Prints one sheet. Type ${ticked[0].sheets} into the print window’s Copies box.`
            : "Tick at least one slip.";
    };
    dialog.addEventListener("change", update);
    update();
    cancel.addEventListener("click", () => dialog.close());
    go.addEventListener("click", () => {
      const k = chosen();
      if (k === "slides") {
        const picked = [...dialog.querySelectorAll('input[name="tp-slide"]:checked')].map((i) => i.value);
        if (!picked.length) return cantDo("Choose at least one slide to make.");
        answer = { kind: "slides", slides: picked };
      } else if (k === "slip") {
        if (!slips.length) return cantDo("No slips for this class on this day. Add a do-now, exit ticket or Feedback in Plans, then print again.");
        const keys = [...dialog.querySelectorAll('input[name="tp-slip"]:checked')].map((i) => i.value);
        if (!keys.length) return cantDo("Tick at least one slip to print.");
        answer = { kind: "slip", keys };
      } else answer = { kind: "script", notes: notesBox.checked };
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

// The printed program.
// p = { title, sub, overview: [{ time, title, min, transition }], total,
//       docs: [{ text, done }], prep: [{ text, done }], jobs: [{ name, who }],
//       sections: [{ title, transition, when, tables, steps: [{ time, min,
//       lines: [{ kind, label, indent, parts }] }] }] }
// parts: the line's words (strings and nodes, e.g. a job holder in bold).
export function printScript(p, { notes = false } = {}) {
  const checks = (list) => (list.length ? h("ul", { class: "sp-box" }, list.map((x) => h("li", { class: x.done ? "done" : null }, x.text))) : h("p", { class: "sp-muted" }, "None"));
  const top = h(
    "div",
    { class: "sp-top" },
    h(
      "div",
      {},
      h("h3", {}, "Overview"),
      h(
        "table",
        { class: "sp-ov num" },
        h(
          "tbody",
          {},
          p.overview.map((o) => h("tr", { class: o.transition ? "tr" : null }, h("td", { class: "t" }, o.time), h("td", { class: "n" }, o.title), h("td", { class: "m" }, `${o.min} min`))),
          h("tr", { class: "total" }, h("td", {}), h("td", {}, "Total"), h("td", { class: "m" }, `${p.total} min`)),
        ),
      ),
    ),
    h(
      "div",
      {},
      h("h3", {}, "Documents"),
      checks(p.docs),
      p.jobs.length ? [h("h3", { class: "sp-jobs" }, "Jobs this week"), p.jobs.map((j, i) => [i ? h("br") : null, `${j.name}: `, j.who ?? h("span", { class: "sp-muted" }, "nobody")])] : null,
    ),
    h("div", {}, h("h3", {}, "Preparation"), checks(p.prep)),
  );
  const sections = p.sections.map((sec) =>
    h(
      "section",
      { class: "sp-sec" },
      // The heading (and table note) in one box that keeps room for the
      // first lines below it, so a heading never sits alone at a page's foot.
      h(
        "div",
        { class: "sp-keep" },
        h("div", { class: `sp-sec-head${sec.transition ? " tr" : ""}` }, h("h2", {}, sec.title), h("span", { class: "t num" }, sec.when)),
        sec.tables ? h("p", { class: "sp-tables" }, sec.tables) : null,
      ),
      sec.steps.map((st) =>
        h(
          "div",
          // A short step stays on one page; a long one may split between lines.
          { class: `sp-step${st.lines.length <= 4 ? " short" : ""}` },
          h("div", { class: "when num" }, st.time ? h("b", {}, st.time) : null, st.min ? `${st.min} min` : "– min"),
          h(
            "div",
            { class: "sp-lines" },
            st.lines.map((l) => h("div", { class: `sp-line kind-${l.kind}`, style: `padding-left:${l.indent * 1.2}em` }, h("span", { class: "k" }, l.label), h("span", { class: "x" }, l.parts))),
          ),
        ),
      ),
    ),
  );
  const sheet = h(
    "div",
    { class: `print-area script-print${notes ? " with-notes" : ""}` },
    h("h1", { class: "sp-title" }, p.title),
    h("p", { class: "sp-sub num" }, p.sub),
    top,
    sections.length ? sections : h("p", { class: "sp-muted" }, "No steps yet."),
  );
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
