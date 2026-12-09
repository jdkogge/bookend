// Settings section: grade bands. The teacher's names for groups of grades
// ("Primary" = K–2nd, "Middle school" = 6th–8th). In Plans, a band is a
// quick pick in the grade field that fills in its range.

import { h, fill, whileConnected } from "../ui/dom.js";
import { announce } from "../ui/toolbar.js";
import { listBands, addBand, updateBand, deleteBand, startChoices, endChoices, bandRangeText } from "../data/grade-bands.js";

export function gradeBandsSection() {
  const list = h("ol", { class: "plain-list flag-list", "aria-label": "Grade bands" });
  const addButton = h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add grade band");
  const section = h(
    "section",
    { class: "panel", id: "grade-bands", "aria-labelledby": "grade-bands-heading" },
    h("h2", { class: "label", id: "grade-bands-heading" }, "Grade bands"),
    h(
      "p",
      { class: "small" },
      "Optional names for groups of grades, like “Primary” for K–2nd or “Middle school” for 6th–8th. In Plans, pick a band in a folder’s grade level to fill in its grades. A grade can be in only one band.",
    ),
    list,
    h("div", { class: "button-row" }, addButton),
  );

  let bands = [];
  let focusId = null; // a new band's name box, focused once it's drawn

  async function refresh() {
    bands = await listBands();
    // Never rebuilt while a name is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    // Redraws (each save sends change events) keep focus on the same control.
    const keep = focusId ?? (list.contains(document.activeElement) ? document.activeElement.id : null);
    addButton.disabled = !startChoices(bands, null).length;
    fill(
      list,
      !bands.length ? h("li", { class: "muted small" }, "No grade bands yet.") : null,
      bands.map((band, i) => {
        const label = band.name || bandRangeText(band);
        const name = h("input", {
          type: "text",
          id: `band-name-${band.id}`,
          value: band.name,
          placeholder: "Name, e.g. Primary",
          "aria-label": `Grade band ${i + 1} name`,
          class: "flag-name-input",
          autocomplete: "off",
        });
        name.addEventListener("change", () => updateBand(band.id, { name: name.value.trim() }));
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));

        const from = h(
          "select",
          { id: `band-from-${band.id}`, "aria-label": `${label}: first grade` },
          startChoices(bands, band).map((g) => h("option", { value: g.id, selected: g.id === band.from }, g.label)),
        );
        from.addEventListener("change", () => updateBand(band.id, { from: from.value }));
        const to = h(
          "select",
          { id: `band-to-${band.id}`, "aria-label": `${label}: last grade` },
          endChoices(bands, band).map((g) => h("option", { value: g.id, selected: g.id === band.to }, g.label)),
        );
        to.addEventListener("change", () => updateBand(band.id, { to: to.value }));

        return h(
          "li",
          { class: "flag-row band-row" },
          name,
          from,
          h("span", { class: "muted" }, "to"),
          to,
          h("button", { type: "button", class: "small-button", "aria-label": `Delete ${label}`, onclick: () => remove(band, label) }, "Delete"),
        );
      }),
    );
    const again = keep && list.querySelector(`#${CSS.escape(keep)}`);
    if (again) {
      again.focus();
      if (again.id === focusId) focusId = null;
    }
  }

  async function add() {
    const band = await addBand();
    if (!band) return;
    focusId = `band-name-${band.id}`;
    await refresh();
  }

  // Nothing else changes (units keep their grades), so no confirm box.
  async function remove(band, label) {
    await deleteBand(band.id);
    announce(`Deleted the grade band “${label}”. Folders and classwork keep their grades. {key:undo} brings it back.`);
  }

  whileConnected(section, "datachange", () => refresh());
  whileConnected(section, "settingschange", () => refresh());
  refresh();
  return section;
}
