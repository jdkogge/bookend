// Settings section: the standards library.
// Packs (sets of standards), browsing and searching, editing, retiring,
// and importing standards from a CSV file or pasted spreadsheet cells.

import { readText } from "../data/read-text.js";
import { h, whileConnected, fill } from "../ui/dom.js";
import { disclosure } from "../ui/collapsible.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { confirmAction } from "../ui/confirm.js";
import { announce } from "../ui/toolbar.js";
import { GRADES } from "../data/grades.js";
import {
  listPacks,
  listStandards,
  saveStandard,
  deleteStandard,
  deletePack,
  addPack,
  addBuiltInAnchors,
  parseGrades,
  parseStandardsText,
} from "../data/standards.js";
import { putMany } from "../data/db.js";
import { deleteStandards, setRetired } from "../data/standards.js";
import { createSelection, attachListKeys, restoreFocus, selectOnClick } from "../ui/selection.js";
import { TARGET_WORD_CHOICES, targetWordChoice, setTargetWordChoice } from "../data/target-words.js";

const PAGE_SIZE = 60;

// "K–2", "9–12", "3" for a list of grade ids.
function gradesText(grades = []) {
  if (!grades.length) return "—";
  if (grades.length === GRADES.length) return "All";
  const ids = GRADES.map((g) => g.id);
  const first = grades[0];
  const last = grades[grades.length - 1];
  const contiguous = ids.indexOf(last) - ids.indexOf(first) === grades.length - 1;
  const short = (id) => GRADES.find((g) => g.id === id)?.short ?? id;
  return contiguous && grades.length > 1 ? `${short(first)}–${short(last)}` : grades.map(short).join(", ");
}

async function editStandard(existing, packs) {
  const values = await openFormDialog({
    title: existing ? "Edit standard" : "Add standard",
    fields: [
      {
        name: "packId",
        label: "Pack",
        type: "select",
        value: existing?.packId ?? packs[0]?.id,
        options: packs.map((p) => ({ value: p.id, label: p.name })),
      },
      { name: "code", label: "Code", hint: "e.g. VA:Cr1.1.3", value: existing?.code, required: true },
      { name: "level", label: "Grade(s)", hint: "e.g. 3, K-2, 9-12, or All", value: existing?.level ?? "", required: true },
      { name: "text", label: "Standard", type: "textarea", value: existing?.text, required: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        value: existing?.retired ? "retired" : "active",
        options: [
          { value: "active", label: "Active: offered when planning" },
          { value: "retired", label: "Retired: kept for old assignments, not offered" },
        ],
      },
    ],
    validate: (v) => (parseGrades(v.level).length ? null : `Couldn’t read the grade “${v.level}”. Try 3, K-2, 9-12, or All.`),
    extraButton: existing ? { id: "delete", label: "Delete standard…" } : null,
  });
  if (!values) return;
  if (values.action === "delete") {
    const ok = await confirmAction({
      title: `Delete ${existing.code}?`,
      message: ["Assignments that use it will lose the link. To keep it for old assignments, retire it instead."],
      confirmLabel: "Delete standard",
    });
    if (ok) await deleteStandard(existing.id);
    return;
  }
  const { status, ...rest } = values;
  await saveStandard({ ...existing, ...rest, grades: parseGrades(values.level), retired: status === "retired" });
  announce(`Saved ${values.code}.`);
}

// Import from a CSV file or pasted rows, into a new or existing pack.
async function importStandards(packs, prefill = "") {
  let parsed = { rows: [], problems: [] };
  const values = await openFormDialog({
    title: "Import standards",
    intro:
      "One standard per line: code, grade(s), then the standard’s text. Paste cells from a spreadsheet " +
      "(three columns) or lines of a CSV file. A header row is skipped.",
    fields: [
      { name: "packName", label: "Pack name", hint: "new or existing, e.g. NGSS Life Science", value: packs[0]?.name ?? "", required: true },
      {
        name: "rows",
        label: "Standards",
        type: "textarea",
        rows: 10,
        value: prefill,
        placeholder: "VA:Cr1.1.3, 3, Elaborate on an imaginative idea.",
        required: true,
      },
    ],
    validate: (v) => {
      parsed = parseStandardsText(v.rows);
      if (parsed.problems.length) return parsed.problems.slice(0, 3).join(" ") + (parsed.problems.length > 3 ? ` (and ${parsed.problems.length - 3} more)` : "");
      if (!parsed.rows.length) return "No standards found.";
      return null;
    },
    submitLabel: "Import",
  });
  if (!values) return;

  const existingPack = packs.find((p) => p.name.toLowerCase() === values.packName.trim().toLowerCase());
  if (!existingPack) {
    await addPack({ name: values.packName.trim(), source: "Imported", attribution: "" }, parsed.rows);
    announce(`Imported ${parsed.rows.length} standards into ${values.packName.trim()}.`);
    return;
  }
  const have = new Set((await listStandards(existingPack.id)).map((s) => s.code));
  const fresh = parsed.rows.filter((r) => !have.has(r.code));
  await putMany("standards", fresh.map((r) => ({ ...r, packId: existingPack.id, retired: false })));
  const skipped = parsed.rows.length - fresh.length;
  announce(`Added ${fresh.length} standards to ${existingPack.name}` + (skipped ? `; skipped ${skipped} already there.` : "."));
}

function chooseCsvFile(onText) {
  const input = h("input", { type: "file", accept: ".csv,.tsv,.txt,text/csv,text/plain", hidden: true });
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.remove();
    if (file) onText(await readText(file));
  });
  document.body.append(input);
  input.click();
}

// What to call the "I can…" statements tied to standards. Same data either
// way; every label in the app follows (data/target-words.js).
function targetWordField() {
  const field = h(
    "fieldset",
    { class: "plain-fieldset" },
    h("legend", { class: "small" }, "Call the “I can…” statements tied to standards"),
    TARGET_WORD_CHOICES.map((c) =>
      h("label", { class: "check-label" }, h("input", { type: "radio", name: "target-word", value: c.value, checked: c.value === targetWordChoice() }), ` ${c.label}`),
    ),
    h("p", { class: "muted small" }, "Only the wording changes. Each one belongs to a standard and is kept in your library for reuse."),
  );
  field.addEventListener("change", (event) => setTargetWordChoice(event.target.value));
  // Undo or an imported backup can change it.
  whileConnected(field, "targetwordschange", () => {
    for (const input of field.querySelectorAll("input")) input.checked = input.value === targetWordChoice();
  });
  return field;
}

export function standardsSection() {
  const packsList = h("div", {});
  const browse = h("div", {});
  // The list itself can be long, so it folds away ("Browse standards (120)").
  const browseBox = disclosure({ id: "standards-browse", label: "Browse standards", content: browse });
  const filters = { packId: "", grade: "", search: "", limit: PAGE_SIZE };

  const element = h(
    "section",
    { class: "panel", id: "standards", "aria-labelledby": "standards-heading" },
    h("h2", { class: "label", id: "standards-heading" }, "Standards"),
    h(
      "p",
      { class: "muted small" },
      "Standards you pick from when planning assignments. Import your state’s or district’s standards for any subject.",
    ),
    packsList,
    browseBox,
    targetWordField(),
  );

  let packs = [];
  let standards = [];

  function renderPacks() {
    // The free anchor standards are offered only to a teacher with no
    // standards yet; once you have your own, the button goes away.
    const count = (packId) => standards.filter((s) => s.packId === packId).length;
    fill(packsList,
      packs.length
        ? h(
            "ul",
            { class: "plain-list pack-list" },
            packs.map((p) =>
              h(
                "li",
                {},
                h("p", {}, h("strong", {}, p.name), h("span", { class: "muted small num" }, ` · ${count(p.id)} standards `), h(
                  "button",
                  {
                    type: "button",
                    class: "small-button",
                    "aria-label": `Delete pack ${p.name}`,
                    onclick: async () => {
                      const ok = await confirmAction({
                        title: `Delete ${p.name}?`,
                        message: [`This deletes the pack and its ${count(p.id)} standards.`],
                        confirmLabel: "Delete pack",
                      });
                      if (ok) await deletePack(p.id);
                    },
                  },
                  "Delete…",
                )),
                p.attribution ? h("p", { class: "muted small attribution" }, p.attribution) : null,
              ),
            ),
          )
        : h("p", { class: "muted" }, "No standards yet."),
      h(
        "div",
        { class: "button-row" },
        packs.length
          ? null
          : h("button", { type: "button", onclick: async () => { await addBuiltInAnchors(); announce("Added the NCAS anchor standards."); } }, "+ Add the NCAS anchor standards (free, all arts)"),
        h("button", { type: "button", onclick: () => importStandards(packs) }, "Paste standards…"),
        h("button", { type: "button", onclick: () => chooseCsvFile((text) => importStandards(packs, text)) }, "Import a CSV file…"),
        packs.length ? h("button", { type: "button", onclick: () => editStandard(null, packs) }, "+ Add one standard") : null,
      ),
    );
  }

  // Filters are built once; typing in Search redraws only the results.
  const packSelect = h("select", { id: "std-pack" });
  const gradeSelect = h(
    "select",
    { id: "std-grade" },
    h("option", { value: "" }, "All grades"),
    GRADES.map((g) => h("option", { value: g.id }, g.label)),
  );
  const searchInput = h("input", { type: "search", id: "std-search", placeholder: "Code or words" });
  const count = h("p", { class: "muted small", role: "status" });
  const bulkBar = h("div", {});
  const results = h("div", {});

  // Checkbox selection: click checks one; Shift-click checks the range
  // from the last one clicked. Only rows that are shown can be selected.
  let shownIds = [];
  const sel = createSelection({ order: () => shownIds, onChange: () => renderResults() });
  attachListKeys(results, sel, {
    onDelete: (ids) => removeStandards(ids),
    onEnter: (id) => editStandard(standards.find((s) => s.id === id), packs),
  });

  async function removeStandards(ids) {
    const ok = await confirmAction({
      title: `Delete ${ids.length} ${ids.length === 1 ? "standard" : "standards"}?`,
      message: ["Assignments that use them will lose the link. To keep them for old assignments, retire them instead."],
      confirmLabel: "Delete",
    });
    if (!ok) return;
    await deleteStandards(ids);
    sel.clear();
    announce(`Deleted ${ids.length} ${ids.length === 1 ? "standard" : "standards"}.`);
  }

  async function retire(ids, retired) {
    await setRetired(ids, retired);
    announce(`${retired ? "Retired" : "Restored"} ${ids.length} ${ids.length === 1 ? "standard" : "standards"}.`);
  }
  const onFilter = () => {
    filters.packId = packSelect.value;
    filters.grade = gradeSelect.value;
    filters.search = searchInput.value;
    filters.limit = PAGE_SIZE;
    renderResults();
  };
  packSelect.addEventListener("change", onFilter);
  gradeSelect.addEventListener("change", onFilter);
  searchInput.addEventListener("input", onFilter);
  browse.append(
    h(
      "div",
      { class: "filter-row" },
      h("label", { for: "std-pack" }, "Pack ", packSelect),
      h("label", { for: "std-grade" }, "Grade ", gradeSelect),
      h("label", { for: "std-search" }, "Search ", searchInput),
    ),
    count,
    bulkBar,
    results,
  );

  function renderPackOptions() {
    fill(packSelect,
      h("option", { value: "" }, "All packs"),
      ...packs.map((p) => h("option", { value: p.id, selected: p.id === filters.packId }, p.name)),
    );
  }

  function renderResults() {
    browseBox.hidden = !standards.length;
    browseBox.setLabel(`Browse standards (${standards.length})`);
    const search = filters.search.trim().toLowerCase();
    const matches = standards.filter(
      (s) =>
        (!filters.packId || s.packId === filters.packId) &&
        (!filters.grade || s.grades?.includes(filters.grade)) &&
        (!search || s.code.toLowerCase().includes(search) || s.text.toLowerCase().includes(search)),
    );
    const shown = matches.slice(0, filters.limit);
    shownIds = shown.map((s) => s.id);
    sel.prune();
    count.textContent = `${matches.length} of ${standards.length} standards`;

    const n = sel.size;
    fill(bulkBar,
      !n && shown.length
        ? h("p", { class: "muted small selection-hint" }, "Click a standard to select it; Shift-click selects a range. Double-click to edit.")
        : null,
      n
        ? h(
            "p",
            { class: "selection-bar" },
            h("span", { class: "small" }, `${n} selected`),
            h("button", { type: "button", class: "small-button", onclick: () => retire(sel.list(), true) }, "Retire"),
            h("button", { type: "button", class: "small-button", onclick: () => retire(sel.list(), false) }, "Restore"),
            h("button", { type: "button", class: "small-button", onclick: () => removeStandards(sel.list()) }, "Delete…"),
            h("button", { type: "button", class: "small-button", onclick: () => sel.all() }, `Select all ${shown.length}`),
            h("button", { type: "button", class: "small-button", onclick: () => sel.clear() }, "Clear"),
          )
        : null,
    );

    const hadFocus = results.contains(document.activeElement);
    // Each standard is a tile: click selects it, Shift-click a range,
    // ⌘-click adds or removes one. Double-click (or Enter) edits it.
    fill(results,
      h(
        "ul",
        { class: "std-tiles", "aria-label": "Standards" },
        shown.map((s) =>
          h(
            "li",
            { class: ["std-tile-row", s.retired ? "retired" : "", sel.has(s.id) ? "selected" : ""].join(" ") },
            h(
              "button",
              {
                type: "button",
                class: "std-tile",
                "data-id": s.id,
                "aria-pressed": String(sel.has(s.id)),
                onclick: selectOnClick(sel, s.id),
                ondblclick: () => editStandard(s, packs),
              },
              h("span", { class: "std-code" }, s.code),
              h("span", { class: "std-grade num" }, gradesText(s.grades)),
              h("span", { class: "std-text" }, s.text, s.retired ? h("span", { class: "muted" }, " (retired)") : null),
            ),
            h("button", { type: "button", class: "small-button std-edit", "aria-label": `Edit ${s.code}`, onclick: () => editStandard(s, packs) }, "Edit"),
          ),
        ),
      ),
      matches.length > shown.length
        ? h("button", { type: "button", onclick: () => { filters.limit = Infinity; renderResults(); } }, `Show all ${matches.length}`)
        : null,
    );
    if (hadFocus) restoreFocus(results, sel);
  }

  async function refresh() {
    [packs, standards] = await Promise.all([listPacks(), listStandards()]);
    if (filters.packId && !packs.some((p) => p.id === filters.packId)) filters.packId = "";
    renderPacks();
    renderPackOptions();
    renderResults();
  }
  whileConnected(element, "datachange", refresh);
  refresh();
  return element;
}

export { gradesText };
