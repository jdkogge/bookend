// Settings sections for the school schedule:
// bell schedule, rotation groups, rotations, no-school days, quarters.

import { h, whileConnected, fill } from "../ui/dom.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { confirmAction } from "../ui/confirm.js";
import { announce } from "../ui/toolbar.js";
import { formatRange, formatTime, formatWithWeekday, formatShort } from "../data/dates.js";
import { listClasses, classLabel } from "../data/classes.js";
import { editSubDay } from "./parts/sub-days.js";
import { openNewYearGuide } from "./parts/new-year-guide.js";
import {
  loadSchedule,
  savePeriod,
  saveGroup,
  saveRotation,
  saveNoSchoolDay,
  saveTerm,
  deletePeriod,
  deleteGroup,
  deleteRotation,
  deleteNoSchoolDay,
  deleteTerm,
  studentDays,
  closuresDuring,
  termEndingIn,
  rotationStatus,
  suggestNextRotation,
  SCHEDULE_KINDS,
  saveScheduleSettings,
  parseCycleDays,
  scheduleWords,
} from "../data/schedule.js";

// Open a form to add or edit one record; offers Delete when editing.
async function editRecord({ kind, existing, fields, save, remove, validate, intro, describe }) {
  const values = await openFormDialog({
    title: existing ? `Edit ${kind}` : `Add ${kind}`,
    intro,
    fields,
    validate,
    submitLabel: existing ? "Save" : `Add ${kind}`,
    extraButton: existing ? { id: "delete", label: `Delete ${kind}…` } : null,
  });
  if (!values) return;
  if (values.action === "delete") {
    const ok = await confirmAction({
      title: `Delete ${describe(existing)}?`,
      message: [`This removes ${describe(existing)} from the schedule.`],
      confirmLabel: `Delete ${kind}`,
    });
    if (ok) {
      await remove(existing.id);
      announce(`Deleted ${describe(existing)}.`);
    }
    return;
  }
  const saved = await save({ ...existing, ...values });
  announce(`Saved ${describe(saved)}.`);
}

const endAfterStart = (label) => (v) =>
  v.start && v.end && v.end < v.start ? `The ${label} you entered is before the first day.` : null;

// A settings panel. Its title and intro can change later (e.g. when the
// schedule kind changes "Rotations" to "Semesters").
function section(id, title, intro) {
  const body = h("div", {});
  const titleText = h("span", {}, title); // (kept when the heading becomes a toggle)
  const heading = h("h2", { class: "label", id: `${id}-heading` }, titleText);
  const introText = h("p", { class: "muted small" }, intro ?? "");
  const element = h("section", { class: "panel", id, "aria-labelledby": `${id}-heading` }, heading, introText, body);
  return {
    element,
    body,
    setText(newTitle, newIntro) {
      titleText.textContent = newTitle;
      introText.textContent = newIntro ?? "";
      introText.hidden = !newIntro;
    },
  };
}

// ── School year and schedule kind ──────────

// The form for school year and schedule kind (also used by Getting started).
export async function editScheduleSettings(settings) {
  const values = await openFormDialog({
    title: "School year and schedule",
    intro: [
      "Same classes every day: you see each class daily, all year or by semester.",
      "A/B days or block schedule: classes alternate by day (A day, B day, or Day 1–6), skipping days off.",
      "Rotations: groups of classes take turns for a few weeks each; rotations can be different lengths.",
    ],
    fields: [
      { name: "yearStart", label: "First day of school", type: "date", value: settings.yearStart },
      { name: "yearEnd", label: "Last day of school", type: "date", value: settings.yearEnd },
      {
        name: "kind",
        label: "How does your schedule work?",
        type: "select",
        value: settings.kind,
        options: SCHEDULE_KINDS.map((k) => ({ value: k.id, label: k.label })),
      },
      {
        name: "cycleDays",
        label: "Cycle days",
        hint: "only for A/B days or a block schedule: the names of the days, e.g. A, B or 1-6",
        value: settings.cycleDays.join(", "),
      },
      {
        name: "cycleStart",
        label: "First day of the cycle",
        hint: "only for A/B days or a block schedule: a date that was (or will be) the first day, e.g. an A day",
        type: "date",
        value: settings.cycleStart,
      },
    ],
    validate: (v) => {
      if (v.yearStart && v.yearEnd && v.yearEnd < v.yearStart) return "The last day you entered occurs before the first day of school.";
      if (v.kind === "cycle" && parseCycleDays(v.cycleDays).length < 2) return "A cycle needs at least two days, e.g. A, B.";
      if (v.kind === "cycle" && !v.cycleStart) return "Choose the date of the first cycle day.";
      return null;
    },
  });
  if (!values) return;
  await saveScheduleSettings({ ...values, cycleDays: parseCycleDays(values.cycleDays) });
  announce("Saved the school year and schedule.");
}

function renderYear(body, { settings }) {
  const kindLabel = SCHEDULE_KINDS.find((k) => k.id === settings.kind)?.label;
  const edit = () => editScheduleSettings(settings);

  fill(body,
    h(
      "dl",
      { class: "summary" },
      h("dt", {}, "School year"),
      h("dd", {}, settings.yearStart && settings.yearEnd ? formatRange(settings.yearStart, settings.yearEnd) : "Not set"),
      h("dt", {}, "Schedule"),
      h("dd", {}, kindLabel),
      settings.kind === "cycle" ? [h("dt", {}, "Cycle"), h("dd", {}, `${settings.cycleDays.join(", ")}, starting ${formatShort(settings.cycleStart) || "(not set)"}`)] : null,
    ),
    h("p", {},
      h("button", { type: "button", onclick: edit }, "Edit school year and schedule"),
      " ",
      h("button", { type: "button", onclick: openNewYearGuide }, "Start a new school year…"),
    ),
    h("p", { class: "muted small" }, "At the end of the year: save a final backup, clear grades, scans and rosters, keep your plans."),
  );
}

// Shows "Edit"; screen readers hear the full label, e.g. "Edit Period 1".
const editButton = (label, onclick) =>
  h("button", { type: "button", class: "small-button", "aria-label": label, onclick }, "Edit");
const addButton = (label, onclick) => h("button", { type: "button", onclick }, `+ ${label}`);
const empty = (text) => h("p", { class: "muted" }, text);

function table(headers, rows) {
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "data-table" },
      h("thead", {}, h("tr", {}, headers.map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, rows),
    ),
  );
}

// ── Bell schedule ──────────────────────────

function renderPeriods(body, { periods }) {
  const edit = (existing) =>
    editRecord({
      kind: "period",
      existing,
      describe: (p) => p.name,
      fields: [
        { name: "name", label: "Name", value: existing?.name ?? `Period ${periods.length + 1}`, required: true },
        { name: "start", label: "Starts", type: "time", value: existing?.start, required: true },
        { name: "end", label: "Ends", type: "time", value: existing?.end, required: true },
      ],
      validate: (v) => (v.end <= v.start ? "The end time is before the start time." : null),
      save: savePeriod,
      remove: deletePeriod,
    });

  fill(body,
    periods.length
      ? table(
          ["Period", "Time", ""],
          periods.map((p) =>
            h(
              "tr",
              {},
              h("td", {}, p.name),
              h("td", { class: "num" }, `${formatTime(p.start)}–${formatTime(p.end)}`),
              h("td", { class: "row-actions" }, editButton(`Edit ${p.name}`, () => edit(p))),
            ),
          ),
        )
      : empty("No periods yet."),
    addButton("Add period", () => edit(null)),
  );
}

// ── Rotation groups ────────────────────────

function renderGroups(body, { groups, periods, classes, settings }) {
  const words = scheduleWords(settings.kind);
  const isCycle = settings.kind === "cycle";
  // Each row of the group table: a period, or a period on one cycle day.
  const rows = isCycle
    ? settings.cycleDays.flatMap((day) => periods.map((p) => ({ period: p, day })))
    : periods.map((p) => ({ period: p, day: undefined }));
  const slotKey = (r) => (r.day === undefined ? `slot:${r.period.id}` : `slot:${r.day}:${r.period.id}`);
  const rowLabel = (r) => (r.day === undefined ? r.period.name : `Day ${r.day} · ${r.period.name}`);
  const findSlot = (group, r) =>
    group?.slots?.find((s) => s.periodId === r.period.id && (r.day === undefined || s.cycleDay === r.day));
  const className = (id) => {
    const c = classes.find((x) => x.id === id);
    return c ? classLabel(c) : "—";
  };
  const edit = (existing) => {
    const defaultName =
      settings.kind === "rotations" ? String.fromCharCode(65 + groups.length) : groups.length ? "" : "All year";
    return editRecord({
      kind: words.group,
      existing,
      describe: (g) => g.name,
      intro:
        settings.kind === "rotations"
          ? "Choose which class comes in each period while this group is in rotation."
          : "Choose which class you teach in each period" + (isCycle ? " on each cycle day." : "."),
      fields: [
        { name: "name", label: "Name", hint: settings.kind === "rotations" ? "e.g. A" : "e.g. All year or Fall", value: existing?.name ?? defaultName, required: true },
        ...rows.map((r) => ({
          name: slotKey(r),
          label: `${rowLabel(r)} · ${formatTime(r.period.start)}–${formatTime(r.period.end)}`,
          type: "select",
          value: findSlot(existing, r)?.classId ?? "",
          options: [{ value: "", label: "— no class —" }, ...classes.map((c) => ({ value: c.id, label: classLabel(c) }))],
        })),
      ],
      save: (values) => {
        const slots = rows
          .map((r) => ({ periodId: r.period.id, classId: values[slotKey(r)], ...(r.day !== undefined ? { cycleDay: r.day } : {}) }))
          .filter((s) => s.classId);
        return saveGroup({ id: values.id, name: values.name, slots });
      },
      remove: deleteGroup,
    });
  };

  if (!periods.length || !classes.length) {
    fill(body, empty("Add the bell schedule and your classes first."));
    return;
  }
  // Rotations: one row per group, a column per period.
  // Regular and cycle: one small table per group, a row per (day and) period.
  const content =
    !groups.length
      ? empty(`No ${words.groups.toLowerCase()} yet.`)
      : settings.kind === "rotations"
        ? table(
            ["Group", ...periods.map((p) => p.name), ""],
            groups.map((g) =>
              h(
                "tr",
                {},
                h("th", { scope: "row" }, g.name),
                periods.map((p) => h("td", {}, className(g.slots.find((s) => s.periodId === p.id)?.classId))),
                h("td", { class: "row-actions" }, editButton(`Edit group ${g.name}`, () => edit(g))),
              ),
            ),
          )
        : groups.map((g) =>
            h(
              "div",
              { class: "group-block" },
              h("p", {}, h("strong", {}, g.name), " ", editButton(`Edit ${g.name}`, () => edit(g))),
              table(
                [isCycle ? "Day · Period" : "Period", "Class"],
                rows.map((r) => h("tr", {}, h("th", { scope: "row" }, rowLabel(r)), h("td", {}, className(findSlot(g, r)?.classId)))),
              ),
            ),
          );
  fill(body,
    h("div", {}, content),
    // Regular and cycle schedules usually need just one.
    settings.kind === "rotations" || !groups.length
      ? addButton(settings.kind === "rotations" ? "Add group" : `Add ${words.group}`, () => edit(null))
      : addButton(`Add another ${words.group} (if classes change during the year)`, () => edit(null)),
  );
}

// ── Rotations ──────────────────────────────

function renderRotations(body, { rotations, groups, noSchoolDays, terms, closed, settings }) {
  const words = scheduleWords(settings.kind);
  const Block = words.block[0].toUpperCase() + words.block.slice(1);
  const groupName = (id) => groups.find((g) => g.id === id)?.name ?? "—";
  const edit = (existing) => {
    const suggestion = existing ?? suggestNextRotation(rotations, groups, closed);
    return editRecord({
      kind: words.block,
      existing,
      describe: (r) => `${Block} ${r.number}`,
      fields: [
        { name: "number", label: `${Block} number`, type: "number", value: suggestion.number, required: true, min: 1 },
        { name: "start", label: "First day", type: "date", value: suggestion.start, required: true },
        { name: "end", label: "Last day", type: "date", value: suggestion.end, required: true },
        {
          name: "groupId",
          label: settings.kind === "rotations" ? "Group" : "Class schedule",
          type: "select",
          value: suggestion.groupId,
          options: [
            { value: "", label: "— none —" },
            ...groups.map((g) => ({ value: g.id, label: settings.kind === "rotations" ? `Group ${g.name}` : g.name })),
          ],
        },
      ],
      validate: endAfterStart("last day"),
      save: saveRotation,
      remove: deleteRotation,
    });
  };

  fill(body,
    rotations.length
      ? table(
          [settings.kind === "rotations" ? "Rot." : "No.", "Dates", settings.kind === "rotations" ? "Group" : "Schedule", "Student days", "No school", ""],
          rotations.map((r) => {
            const status = rotationStatus(r);
            const eoq = termEndingIn(r, terms);
            return h(
              "tr",
              { class: status === "past" ? "row-past" : "" },
              h("th", { scope: "row", class: "num" }, String(r.number)),
              h(
                "td",
                {},
                formatRange(r.start, r.end),
                eoq ? h("span", { class: "muted small" }, ` (end of ${eoq.name})`) : null,
                status === "now" ? h("span", { class: "now-mark" }, " ● now") : null,
              ),
              h("td", {}, groupName(r.groupId)),
              h("td", { class: "num" }, String(studentDays(r, closed))),
              h(
                "td",
                { class: "small" },
                closuresDuring(r, noSchoolDays)
                  .map((d) => `${formatRange(d.start, d.end)} ${d.label}`)
                  .join("; ") || h("span", { class: "muted" }, "None"),
              ),
              h("td", { class: "row-actions" }, editButton(`Edit ${words.block} ${r.number}`, () => edit(r))),
            );
          }),
        )
      : empty(`No ${words.blocks.toLowerCase()} yet.`),
    addButton(`Add ${words.block}`, () => edit(null)),
  );
}

// ── No-school days ─────────────────────────

function renderNoSchool(body, { noSchoolDays }) {
  const edit = (existing) =>
    editRecord({
      kind: "no-school day",
      existing,
      describe: (d) => `${formatShort(d.start)} (${d.label})`,
      fields: [
        { name: "start", label: "Date (or first day)", type: "date", value: existing?.start, required: true },
        { name: "end", label: "Last day", hint: "only for a break that lasts several days", type: "date", value: existing?.end !== existing?.start ? existing?.end : "" },
        { name: "label", label: "What is it?", hint: "e.g. PD Day", value: existing?.label, required: true },
      ],
      validate: endAfterStart("last day"),
      save: saveNoSchoolDay,
      remove: deleteNoSchoolDay,
    });

  fill(body,
    noSchoolDays.length
      ? h(
          "ul",
          { class: "plain-list compact-list" },
          noSchoolDays.map((d) =>
            h(
              "li",
              {},
              h("span", { class: "num" }, d.end && d.end !== d.start ? formatRange(d.start, d.end) : formatWithWeekday(d.start)),
              ` · ${d.label} `,
              editButton(`Edit ${d.label} ${formatShort(d.start)}`, () => edit(d)),
            ),
          ),
        )
      : empty("No no-school days yet."),
    addButton("Add no-school day", () => edit(null)),
  );
}

// ── Sub days ───────────────────────────────

function renderSubDays(body, { absences, periods, classes }) {
  const periodNames = (ids) =>
    ids.length ? ids.map((id) => periods.find((p) => p.id === id)?.name ?? "?").join(", ") : "Whole day";
  const className = (id) => {
    const c = classes.find((x) => x.id === id);
    return c ? classLabel(c) : "a deleted class";
  };
  const effectsText = (a) => {
    const entries = Object.entries(a.effects ?? {});
    if (!entries.length) return "No classes affected";
    const pushed = entries.filter(([, e]) => e === "push").map(([id]) => className(id));
    const kept = entries.filter(([, e]) => e === "keep").map(([id]) => className(id));
    return [pushed.length && `Pushed later: ${pushed.join(", ")}`, kept.length && `Sub teaches the plan: ${kept.join(", ")}`].filter(Boolean).join(" · ");
  };
  fill(
    body,
    absences.length
      ? h(
          "ul",
          { class: "plain-list compact-list" },
          absences.map((a) =>
            h(
              "li",
              { class: "scheduled-row" },
              h("p", {}, h("strong", { class: "num" }, formatWithWeekday(a.date)), ` · ${periodNames(a.periodIds ?? [])} `, editButton(`Edit sub day ${formatShort(a.date)}`, () => editSubDay(a))),
              h("p", { class: "small" }, effectsText(a)),
              a.note ? h("p", { class: "muted small" }, a.note) : null,
            ),
          ),
        )
      : empty("No sub days yet."),
    addButton("Add sub day", () => editSubDay()),
  );
}

// ── Quarters ───────────────────────────────

function renderTerms(body, { terms }) {
  const edit = (existing) =>
    editRecord({
      kind: "grading period",
      existing,
      describe: (t) => t.name,
      fields: [
        { name: "name", label: "Name", hint: "e.g. Q3, Trimester 2, or Fall semester", value: existing?.name, required: true },
        { name: "start", label: "First day", type: "date", value: existing?.start },
        { name: "end", label: "Last day (end of quarter)", type: "date", value: existing?.end, required: true },
      ],
      validate: endAfterStart("last day"),
      save: saveTerm,
      remove: deleteTerm,
    });

  fill(body,
    terms.length
      ? table(
          ["Grading period", "Dates", ""],
          terms.map((t) =>
            h(
              "tr",
              {},
              h("th", { scope: "row" }, t.name),
              h("td", {}, t.start ? formatRange(t.start, t.end) : ["Start not set – ", formatShort(t.end)]),
              h("td", { class: "row-actions" }, editButton(`Edit ${t.name}`, () => edit(t))),
            ),
          ),
        )
      : empty("No grading periods yet."),
    addButton("Add grading period", () => edit(null)),
  );
}

// ── All schedule sections ──────────────────

export const SCHEDULE_SECTIONS = [
  ["school-year", "School year"],
  ["bell-schedule", "Bell schedule"],
  ["rotation-groups", "Class schedule"],
  ["rotations", "Rotations or semesters"],
  ["no-school", "No-school days"],
  ["sub-days", "Sub days"],
  ["grading-periods", "Grading periods"],
];

export function scheduleSections() {
  const year = section("school-year", "School year");
  const periods = section("bell-schedule", "Bell schedule");
  const groups = section("rotation-groups", "Class schedule");
  const rotations = section("rotations", "Rotations");
  const noSchool = section("no-school", "No-school days", "From your school calendar: holidays, breaks, PD days.");
  const subDays = section(
    "sub-days",
    "Sub days",
    "Days (or periods) when you’re out and a sub covers. For each class, its classwork either waits for you (pushed later) or goes ahead.",
  );
  const terms = section("grading-periods", "Grading periods", "Quarters, trimesters, or semesters, as your school uses.");

  async function refresh() {
    const [schedule, classes] = await Promise.all([loadSchedule(), listClasses()]);
    const data = { ...schedule, classes };
    const { kind } = schedule.settings;
    const words = scheduleWords(kind);

    groups.setText(
      words.groups,
      kind === "rotations"
        ? "The classes that come together for a rotation, and their periods. Groups take turns."
        : "Which class you teach in each period" + (kind === "cycle" ? " on each cycle day." : "."),
    );
    rotations.setText(
      words.blocks,
      kind === "rotations"
        ? "Each rotation is a stretch of weeks when one group’s classes come every school day. Rotations can be different lengths (3 weeks, 4, 6…): just enter each one’s first and last day. Student days are worked out from the no-school days."
        : "Optional: only if your classes change during the year (e.g. a new schedule each semester). Otherwise your class schedule applies all year.",
    );

    renderYear(year.body, data);
    renderPeriods(periods.body, data);
    renderGroups(groups.body, data);
    renderRotations(rotations.body, data);
    renderNoSchool(noSchool.body, data);
    renderSubDays(subDays.body, data);
    renderTerms(terms.body, data);
  }
  whileConnected(periods.element, "datachange", refresh);
  whileConnected(periods.element, "settingschange", refresh);
  refresh();

  return [year.element, periods.element, groups.element, rotations.element, noSchool.element, subDays.element, terms.element];
}
