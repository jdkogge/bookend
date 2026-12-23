// Guides (wizards) for new units and classwork. They open on their own
// for every new unit or classwork (unless turned off in Settings), and
// save as they go, so skipping keeps whatever was entered.

import { h, fill } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { openWizard, openAllSteps } from "../../ui/wizard.js";
import { gradeRangeLabel } from "../../data/grades.js";
import { gradeRangeControl } from "./grade-range.js";
import { listStandards, listPacks } from "../../data/standards.js";
import { listClasses } from "../../data/classes.js";
import { loadSchedule } from "../../data/schedule.js";
import { formatRange } from "../../data/dates.js";
import {
  ITEM_TYPES,
  isQuick,
  getUnit,
  saveUnit,
  newObjective,
  getItem,
  saveItem,
  createItem,
  deleteItems,
  listItems,
  listTargets,
  itemName,
  unitName,
  unitLength,
} from "../../data/classwork.js";
import { hasBlueprint } from "../../data/blueprint.js";
import { scoringMode, chooseScoring, QUICK_PRESETS, OLD_QUICK_PRESETS, RANGE_LIMIT, quickScoring, rangeScoring, rubricScoring, scoringFor, describeScoring } from "../../data/rubrics.js";
import { listPlacements, scheduleUnit, scheduleItem, unitDates, defaultStart, removePlacement } from "../../data/scheduling.js";
import { confirmAction } from "../../ui/confirm.js";
import { renderStandardsField } from "./standards-field.js";
import { renderTargetsField } from "./targets-field.js";
import { renderTimeline } from "./timeline.js";
import { openRubricEditor } from "./rubric-editor.js";
import { openScheduleDialog } from "./schedule-dialog.js";

// Guides on/off is a preference for this computer (like the theme).
// A small "Unschedule…" button for a class in a guide's Schedule step, so a
// class chosen by mistake can come off again (asks first; the plan stays).
function unscheduleButton(p, c, what, redraw) {
  const name = c ? (c.room ? `${c.name} (${c.room})` : c.name) : "this class";
  return h(
    "button",
    {
      type: "button",
      class: "small-button",
      "aria-label": `Unschedule for ${name}`,
      onclick: async () => {
        const ok = await confirmAction({
          title: `Unschedule for ${name}?`,
          message: [`${what} comes off ${name}’s calendar. The plan itself stays.`],
          confirmLabel: "Remove from calendar",
        });
        if (ok) {
          await removePlacement(p.id);
          redraw();
        }
      },
    },
    "Unschedule…",
  );
}

export function guidesOn() {
  try {
    return localStorage.getItem("guidesOff") !== "1";
  } catch {
    return true;
  }
}

// The page-tool key hints beside the page in Grades (Pages view).
export function pageKeysOn() {
  try {
    return localStorage.getItem("pageKeysOff") !== "1";
  } catch {
    return true;
  }
}

export function setPageKeysOn(on) {
  try {
    if (on) localStorage.removeItem("pageKeysOff");
    else localStorage.setItem("pageKeysOff", "1");
  } catch {
    // can't remember; fine
  }
}

export function setGuidesOn(on) {
  try {
    if (on) localStorage.removeItem("guidesOff");
    else localStorage.setItem("guidesOff", "1");
  } catch {
    // can't remember; fine
  }
}

// Tell open pages that records changed behind their back, so editors
// rebuild from the saved data.
function announceEdited() {
  document.dispatchEvent(new CustomEvent("recordsreplaced"));
}

const row = (id, label, control, hint) =>
  h("div", { class: "form-row" }, h("label", { for: id }, label, hint ? h("span", { class: "muted small" }, ` (${hint})`) : null), control);


// A scoring chooser + "Edit rubric…" for one item, used by several steps.
function scoringRow(item, targetOptions, onChange) {
  const box = h("div", { class: "guide-scoring" });
  const covered = () => targetOptions.filter((t) => item.targetIds?.includes(t.id));
  function draw() {
    const sc = scoringFor(item, covered());
    const mode = scoringMode(sc);
    const select = h(
      "select",
      { "aria-label": `How ${itemName(item)} is scored` },
      [
        ["none", "Not graded"],
        ...QUICK_PRESETS.map((p) => [`quick:${p.id}`, p.label]),
        ...OLD_QUICK_PRESETS.filter((p) => mode === `quick:${p.id}`).map((p) => [`quick:${p.id}`, p.label]),
        ["rubric", "Rubric"],
        ...(hasBlueprint(item) || sc.kind === "questions" ? [["questions", "By question"]] : []),
      ].map(([v, l]) => h("option", { value: v, selected: v === mode }, l)),
    );
    // Simple range: "From [0] to [4]".
    const end = (key, label) => {
      const input = h("input", { type: "number", class: "range-input num", min: "0", max: String(RANGE_LIMIT), step: "1", value: String(sc[key]), "aria-label": `${label}, ${itemName(item)}` });
      input.addEventListener("change", async () => {
        item.scoring = rangeScoring(key === "min" ? input.value : sc.min, key === "max" ? input.value : sc.max);
        await onChange();
        draw();
      });
      return input;
    };
    select.addEventListener("change", async () => {
      const v = select.value;
      item.scoring = chooseScoring(item, v, covered());
      await onChange();
      draw();
    });
    fill(
      box,
      h("p", {}, h("strong", {}, itemName(item)), " ", select),
      h("p", { class: "muted small" }, describeScoring(sc)),
      sc.preset === "range" ? h("p", { class: "range-row" }, "From ", end("min", "Lowest score"), " to ", end("max", "Highest score")) : null,
      sc.kind !== "none" && sc.kind !== "questions" && sc.preset !== "range"
        ? h(
            "button",
            {
              type: "button",
              class: "small-button",
              onclick: async () => {
                const result = await openRubricEditor({ title: `${sc.kind === "rubric" ? "Rubric" : "Scale"}: ${itemName(item)}`, scoring: sc, targetOptions });
                if (!result) return;
                item.scoring = result;
                await onChange();
                draw();
              },
            },
            sc.kind === "rubric" ? "Edit rubric…" : "Edit scale…",
          )
        : null,
    );
  }
  draw();
  return box;
}

// ── New unit ───────────────────────────────

// allAtOnce: every step but the last on one page, to edit an existing
// unit in a big window (double-click it in the Plans list).
export async function openUnitGuide(unitId, { allAtOnce = false } = {}) {
  const unit = await getUnit(unitId);
  if (!unit) return;
  const [standards, packs, targets, classes, schedule] = await Promise.all([listStandards(), listPacks(), listTargets(), listClasses(), loadSchedule()]);
  const saveUnitNow = () => saveUnit({ ...unit });

  // Timeline rows: existing items plus new ones; saved when leaving the step.
  let rows = (await listItems(unit.id)).map((i) => ({ ...i }));
  const removed = [];
  const GRADED_BY_DEFAULT = ["project-work", "quiz", "critique", "reading-response", "other"];

  const steps = [
    {
      title: "Name and grade",
      hint: "What’s the folder called, who is it for, and what will students learn across it?",
      render(box) {
        const title = h("input", { type: "text", id: "g-title", class: "wide-input", value: unit.title, autocomplete: "off", placeholder: "e.g. Coil pots" });
        const grade = gradeRangeControl("g-grade", unit, () => {});
        // The unit's first objective; more can be added on the unit page.
        const objective = h("textarea", { id: "g-objective", rows: 3, placeholder: "Students will…" }, unit.objectives[0]?.text ?? "");
        title.addEventListener("input", () => (unit.title = title.value));
        objective.addEventListener("input", () => {
          if (!unit.objectives.length) unit.objectives.push(newObjective());
          unit.objectives[0].text = objective.value;
        });
        box.append(row("g-title", "Title", title), row("g-grade", "Grade level", grade, "filters the standards"), row("g-objective", "Objective", objective, "add more on the folder’s cover"));
      },
      async leave({ check }) {
        if (check && !unit.title.trim()) return "Give the folder a title.";
        // A box typed in and then emptied leaves no blank objective behind.
        const first = unit.objectives[0];
        if (first && !first.text.trim() && !first.standardIds.length && !first.targetIds.length) unit.objectives.shift();
        await saveUnitNow();
      },
    },
    {
      title: `Standards and ${words().shorts}`,
      hint: `Pick the standards this folder addresses, then write “I can…” ${words().many} for each (or reuse ones from your library).`,
      render(box) {
        const std = h("div", {});
        const tgt = h("div", {});
        const draw = () => {
          renderStandardsField(std, { record: unit, standards, packs, onChange: () => { draw(); saveUnitNow(); } });
          renderTargetsField(tgt, { record: unit, targets, standards, inputId: "g-new-target", onChange: () => { draw(); saveUnitNow(); } });
        };
        draw();
        box.append(h("h4", { class: "label" }, "Standards"), std, h("h4", { class: "label" }, words().Many), tgt);
      },
      async leave() {
        await saveUnitNow();
      },
    },
    {
      title: "Timeline",
      hint: "Lay out the classwork in class days. Items can overlap; a do-now and a lesson can share day 1.",
      render(box) {
        const list = h("div", { class: "guide-rows" });
        const preview = h("div", { class: "guide-preview" });
        const lastDay = () => rows.reduce((m, r) => Math.max(m, r.startDay + r.days - 1), 0);
        const add = (type) => {
          const quick = ITEM_TYPES.find((t) => t.id === type)?.quick;
          const sameDay = quick ? Math.max(lastDay(), 1) : lastDay() + 1;
          rows.push({ unitId: unit.id, title: "", type, startDay: sameDay, days: type === "project-work" ? 4 : 1, prompt: "", notes: "", standardIds: [], targetIds: [], grade: "" });
          draw(rows.length - 1);
        };
        function draw(focusRow) {
          fill(
            list,
            rows.length
              ? h(
                  "div",
                  { class: "guide-table" },
                  h("div", { class: "guide-head" }, h("span", {}, "Title"), h("span", {}, "Type"), h("span", {}, "Day"), h("span", {}, "Days"), h("span", {})),
                  rows.map((r, i) => {
                    const t = h("input", { type: "text", value: r.title, "aria-label": `Item ${i + 1} title`, placeholder: ITEM_TYPES.find((x) => x.id === r.type)?.label });
                    const type = h("select", { "aria-label": `Item ${i + 1} type` }, ITEM_TYPES.map((x) => h("option", { value: x.id, selected: x.id === r.type }, x.label)));
                    const start = h("input", { type: "number", min: 1, value: r.startDay, "aria-label": `Item ${i + 1} first day`, class: "num-input" });
                    const days = h("input", { type: "number", min: 1, value: r.days, "aria-label": `Item ${i + 1} number of days`, class: "num-input" });
                    t.addEventListener("input", () => {
                      r.title = t.value;
                      drawPreview();
                    });
                    type.addEventListener("change", () => {
                      r.type = type.value;
                      drawPreview();
                    });
                    start.addEventListener("input", () => {
                      r.startDay = Math.max(1, Number(start.value) || 1);
                      drawPreview();
                    });
                    days.addEventListener("input", () => {
                      r.days = Math.max(1, Number(days.value) || 1);
                      drawPreview();
                    });
                    const del = h(
                      "button",
                      {
                        type: "button",
                        class: "chip-remove",
                        "aria-label": `Remove item ${i + 1}`,
                        onclick: () => {
                          if (r.id) removed.push(r.id);
                          rows.splice(i, 1);
                          draw();
                        },
                      },
                      "×",
                    );
                    return h("div", { class: "guide-row" }, t, type, start, days, del);
                  }),
                )
              : h("p", { class: "muted small" }, "No classwork yet. Add some below."),
            h(
              "div",
              { class: "button-row" },
              h("button", { type: "button", class: "small-button", onclick: () => add("lesson") }, "+ Lesson"),
              h("button", { type: "button", class: "small-button", onclick: () => add("do-now") }, "+ Do-now"),
              h("button", { type: "button", class: "small-button", onclick: () => add("exit-ticket") }, "+ Exit ticket"),
              h("button", { type: "button", class: "small-button", onclick: () => add("project-work") }, "+ Project work"),
              h("button", { type: "button", class: "small-button", onclick: () => add("critique") }, "+ Feedback"),
              h("button", { type: "button", class: "small-button", onclick: () => add("quiz") }, "+ Quiz"),
            ),
          );
          drawPreview();
          if (focusRow !== undefined) list.querySelectorAll(".guide-row")[focusRow]?.querySelector("input")?.focus();
        }
        function drawPreview() {
          const shown = rows.map((r, i) => ({ ...r, id: r.id ?? `new-${i}` }));
          renderTimeline(preview, { items: shown, length: unitLength(shown), isSelected: () => false, onClick: () => {} });
          preview.prepend(h("p", { class: "muted small" }, `${unitLength(shown)} class days`));
        }
        draw();
        box.append(list, preview);
      },
      async leave() {
        // Save the timeline: new rows become classwork; graded work covers
        // the unit's standards and targets by default (so rubrics start
        // with one criterion per target).
        if (removed.length) await deleteItems(removed.splice(0));
        for (const r of rows) {
          if (!r.id) {
            const created = await createItem({ unitId: unit.id, type: r.type, startDay: r.startDay, days: r.days });
            const covers = GRADED_BY_DEFAULT.includes(r.type) ? { standardIds: [...unit.standardIds], targetIds: [...unit.targetIds] } : {};
            Object.assign(r, { ...created, ...r, ...covers, id: created.id, createdAt: created.createdAt });
          }
          await saveItem({ ...r });
        }
      },
    },
    {
      title: "Rubrics",
      hint: `How is each piece of graded work scored? Do-nows and exit tickets start on a quick scale; project work starts with a rubric built from the folder’s ${words().shorts}.`,
      render(box) {
        const graded = rows.filter((r) => r.id && scoringFor(r).kind !== "none");
        const unitTargets = unit.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
        if (!rows.some((r) => r.id)) {
          box.append(h("p", { class: "muted" }, "Add classwork in the Timeline step first (or skip this step)."));
          return;
        }
        box.append(
          ...(graded.length ? graded : rows.filter((r) => r.id)).map((r) => scoringRow(r, unitTargets, () => saveItem({ ...r }))),
          h("p", { class: "muted small" }, "Lessons aren’t graded by default; change any item in the Plans tab later."),
        );
      },
    },
    {
      title: "Schedule",
      hint: "Which classes will do this folder, starting when? Day 1 is each class’s first meeting on or after its start date.",
      render(box) {
        const list = h("div", {});
        async function draw() {
          const placements = (await listPlacements()).filter((p) => p.kind === "unit" && p.unitId === unit.id);
          const items = rows.filter((r) => r.id);
          const fresh = await loadSchedule();
          fill(
            list,
            placements.length
              ? h(
                  "ul",
                  { class: "plain-list" },
                  placements.map((p) => {
                    const d = unitDates(p, items, fresh);
                    const c = classes.find((x) => x.id === p.classId);
                    return h("li", { class: "small" }, h("strong", {}, c ? (c.room ? `${c.name} (${c.room})` : c.name) : "?"), " · ", d.start ? formatRange(d.start, d.end) : "no dates", " ", unscheduleButton(p, c, unitName(unit), draw));
                  }),
                )
              : h("p", { class: "muted small" }, "Not scheduled yet."),
            h(
              "button",
              {
                type: "button",
                onclick: async () => {
                  const entries = await openScheduleDialog({
                    title: `Schedule ${unitName(unit)}`,
                    classes,
                    already: new Set(placements.map((p) => p.classId)),
                    defaultDate: (id) => defaultStart(id, fresh),
                    preview: (id, date) => {
                      const d = unitDates({ classId: id, startDate: date, shifts: {} }, items, fresh);
                      return d.start ? `${formatRange(d.start, d.end)} · ${d.days.length} class days` : "No meeting days found";
                    },
                    span: (id, date) => unitDates({ classId: id, startDate: date, shifts: {} }, items, fresh).days,
                    exclude: { unitId: unit.id },
                  });
                  if (entries) {
                    await scheduleUnit(unit.id, entries);
                    draw();
                  }
                },
              },
              classes.length ? "Choose classes…" : "Add classes first (Students tab)",
            ),
          );
        }
        draw();
        box.append(list);
      },
    },
    {
      title: "Done",
      required: true,
      render(box) {
        const n = rows.filter((r) => r.id).length;
        box.append(
          h("p", {}, h("strong", {}, unitName(unit)), unit.grade ? ` · ${gradeRangeLabel(unit)}` : ""),
          h("p", { class: "small" }, `${unit.standardIds.length} standards · ${words().count(unit.targetIds.length)} · ${n} pieces of classwork over ${unitLength(rows)} class days.`),
          h("p", { class: "muted small" }, "Everything is saved. You can change any of it in the Plans tab."),
        );
      },
    },
  ];

  if (allAtOnce) await openAllSteps({ title: `Edit: ${unitName(unit)}`, steps: steps.filter((s) => s.title !== "Done") });
  else await openWizard({ title: "New folder", steps, finishLabel: "Finish" });
  announceEdited();
}

// ── New classwork (standalone, or inside a unit) ──

// allAtOnce: every step on one page, to edit existing classwork in a
// bigger view than the side panel.
export async function openItemGuide(itemId, { allAtOnce = false } = {}) {
  const item = await getItem(itemId);
  if (!item) return;
  const unit = item.unitId ? await getUnit(item.unitId) : null;
  const [standards, packs, targets, classes] = await Promise.all([listStandards(), listPacks(), listTargets(), listClasses()]);
  const save = () => saveItem({ ...item });
  const unitTargets = unit ? unit.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean) : [];

  const steps = [
    {
      title: "What it is",
      hint: unit ? `Classwork in ${unitName(unit)}.` : "A one-off piece of classwork, like a do-now or a single lesson.",
      render(box) {
        const title = h("input", { type: "text", id: "gi-title", class: "wide-input", value: item.title, autocomplete: "off" });
        const type = h("select", { id: "gi-type" }, ITEM_TYPES.map((t) => h("option", { value: t.id, selected: t.id === item.type }, t.label)));
        title.addEventListener("input", () => (item.title = title.value));
        type.addEventListener("change", () => {
          item.type = type.value;
          item.scoring = undefined; // follow the new type's default
        });
        box.append(row("gi-title", "Title", title), row("gi-type", "Type", type));
        if (unit) {
          const start = h("input", { type: "number", id: "gi-start", min: 1, value: item.startDay, class: "num-input" });
          const days = h("input", { type: "number", id: "gi-days", min: 1, value: item.days, class: "num-input" });
          start.addEventListener("input", () => (item.startDay = Math.max(1, Number(start.value) || 1)));
          days.addEventListener("input", () => (item.days = Math.max(1, Number(days.value) || 1)));
          box.append(h("div", { class: "field-pair" }, row("gi-start", "Starts on day", start), row("gi-days", "Lasts", days, "class days")));
        } else {
          const grade = gradeRangeControl("gi-grade", item, () => {}, { blank: "Any grade" });
          box.append(row("gi-grade", "Grade level", grade));
        }
      },
      async leave({ check }) {
        if (check && !item.title.trim()) return "Give it a title.";
        await save();
      },
    },
    {
      title: "Question and notes",
      hint: "The question students answer (for do-nows and exit tickets), and lesson notes for what happens.",
      render(box) {
        const prompt = h("textarea", { id: "gi-prompt", rows: 2 }, item.prompt ?? "");
        const notes = h("textarea", { id: "gi-notes", rows: 4 }, item.notes ?? "");
        const materials = h("textarea", { id: "gi-materials", rows: 2 }, item.materials ?? "");
        prompt.addEventListener("input", () => (item.prompt = prompt.value));
        notes.addEventListener("input", () => (item.notes = notes.value));
        materials.addEventListener("input", () => (item.materials = materials.value));
        if (isQuick(item.type)) box.append(row("gi-prompt", "Question", prompt, "what students answer"));
        box.append(row("gi-notes", "Lesson notes", notes));
        // Classwork in a folder uses the folder's materials list.
        if (!item.unitId) box.append(row("gi-materials", "Materials and prep", materials, "prints on the day’s Roadmap"));
      },
      async leave() {
        await save();
      },
    },
    {
      title: `Standards and ${words().shorts}`,
      hint: unit ? `Which of the folder’s standards and ${words().shorts} does this cover?` : "Optional for do-nows and exit tickets.",
      render(box) {
        if (unit) {
          const check = (prop, options, label) =>
            options.length
              ? options.map((o) => {
                  const box2 = h("input", { type: "checkbox", id: `gi-${prop}-${o.id}`, checked: item[prop].includes(o.id) });
                  box2.addEventListener("change", () => (item[prop] = box2.checked ? [...item[prop], o.id] : item[prop].filter((x) => x !== o.id)));
                  return h("label", { for: `gi-${prop}-${o.id}`, class: "check-label small" }, box2, " ", label(o));
                })
              : h("p", { class: "muted small" }, "None in the folder yet.");
          const unitStd = unit.standardIds.map((id) => standards.find((s) => s.id === id)).filter(Boolean);
          // (Each list goes in a div: append() would print a list as text.)
          box.append(
            h("h4", { class: "label" }, "Standards"),
            h("div", { class: "check-list" }, check("standardIds", unitStd, (s) => `${s.code} ${s.text}`)),
            h("h4", { class: "label" }, words().Shorts),
            h("div", { class: "check-list" }, check("targetIds", unitTargets, (t) => t.text)),
          );
          return;
        }
        const std = h("div", {});
        const tgt = h("div", {});
        const draw = () => {
          renderStandardsField(std, { record: item, standards, packs, emptyText: "Optional.", onChange: () => { draw(); save(); } });
          renderTargetsField(tgt, { record: item, targets, standards, inputId: "gi-new-target", onChange: () => { draw(); save(); } });
        };
        draw();
        box.append(h("h4", { class: "label" }, "Standards"), std, h("h4", { class: "label" }, words().Many), tgt);
      },
      async leave() {
        await save();
      },
    },
    {
      title: "Scoring",
      hint: "Not graded, a quick scale, or a rubric.",
      render(box) {
        const options = unit ? unitTargets : item.targetIds.map((id) => targets.find((t) => t.id === id)).filter(Boolean);
        box.append(scoringRow(item, options, save));
      },
    },
    ...(unit
      ? []
      : [
          {
            title: "Schedule",
            hint: "Put it on one or more classes on a date.",
            render(box) {
              const list = h("div", {});
              async function draw() {
                const placements = (await listPlacements()).filter((p) => p.kind === "item" && p.itemId === item.id);
                const schedule = await loadSchedule();
                fill(
                  list,
                  placements.length
                    ? h("ul", { class: "plain-list" }, placements.map((p) => {
                        const c = classes.find((x) => x.id === p.classId);
                        return h("li", { class: "small" }, c?.name ?? "?", " · ", p.date, " ", unscheduleButton(p, c, itemName(item), draw));
                      }))
                    : h("p", { class: "muted small" }, "Not scheduled yet."),
                  h(
                    "button",
                    {
                      type: "button",
                      onclick: async () => {
                        const entries = await openScheduleDialog({
                          title: `Schedule ${itemName(item)}`,
                          classes,
                          already: new Set(placements.map((p) => p.classId)),
                          defaultDate: (id) => defaultStart(id, schedule),
                          exclude: { itemId: item.id },
                          dateLabel: "Date",
                        });
                        if (entries) {
                          await scheduleItem(item.id, entries);
                          draw();
                        }
                      },
                    },
                    classes.length ? "Choose classes…" : "Add classes first (Students tab)",
                  ),
                );
              }
              draw();
              box.append(list);
            },
          },
        ]),
  ];

  if (allAtOnce) await openAllSteps({ title: `Edit: ${itemName(item)}`, steps });
  else await openWizard({ title: unit ? `New classwork in ${unitName(unit)}` : "New classwork", steps });
  announceEdited();
}
