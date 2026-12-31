// The guide (wizard) for new classwork that isn't in a folder. It opens on
// its own (unless turned off in Settings) and saves as it goes, so skipping
// keeps whatever was entered. Also the big edit window (Edit all at once…)
// for a piece of classwork.

import { h, fill } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { openWizard, openAllSteps } from "../../ui/wizard.js";
import { gradeRangeControl } from "./grade-range.js";
import { listStandards, listPacks } from "../../data/standards.js";
import { listClasses } from "../../data/classes.js";
import { loadSchedule } from "../../data/schedule.js";
import {
  ITEM_TYPES,
  asksQuestion,
  getUnit,
  getItem,
  saveItem,
  listTargets,
  itemName,
  unitName,
} from "../../data/classwork.js";
import { hasBlueprint } from "../../data/blueprint.js";
import { scoringMode, chooseScoring, QUICK_PRESETS, OLD_QUICK_PRESETS, RANGE_LIMIT, rangeScoring, scoringFor, describeScoring } from "../../data/rubrics.js";
import { listPlacements, scheduleItem, defaultStart, removePlacement } from "../../data/scheduling.js";
import { confirmAction } from "../../ui/confirm.js";
import { renderStandardsField } from "./standards-field.js";
import { renderTargetsField } from "./targets-field.js";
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
// folder: { unit, standards, targets }, shown above the rubric.
function scoringRow(item, targetOptions, folder, onChange) {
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
                const result = await openRubricEditor({ title: `${sc.kind === "rubric" ? "Rubric" : "Scale"}: ${itemName(item)}`, scoring: sc, targetOptions, folder });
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

// ── New classwork (standalone, or inside a unit) ──

// allAtOnce: every step on one page, to edit existing classwork in a
// bigger view than the side panel.
export async function openItemGuide(itemId, { allAtOnce = false } = {}) {
  const item = await getItem(itemId);
  if (!item) return;
  delete item.setupStep; // every field is here, so no questions afterwards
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
        if (asksQuestion(item.type)) box.append(row("gi-prompt", "Question", prompt, "what students answer"));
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
        box.append(scoringRow(item, options, { unit, standards, targets }, save));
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
