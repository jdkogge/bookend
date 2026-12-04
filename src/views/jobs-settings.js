// Setup section: jobs. One list; each job needs one or more students, and
// can be for every class or only some, and every day or only days with
// certain units or classwork ("Table wiper" during a clay pots lesson).
// Not by classwork type: not every lesson needs a table wiper. Jobs can move
// on to new students every week by themselves, and any class's week can
// be changed by hand on Classes.

import { h, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { listJobs, updateJob, addJob, moveJob, deleteJob, jobsAuto, setJobsAuto, MAX_JOB_COUNT } from "../data/jobs.js";
import { listClasses, classLabel } from "../data/classes.js";
import { listUnits, listAllItems, unitName, itemName } from "../data/classwork.js";

// "Every class · every day", "3A, 4B · only days with Coil pots or Pinch pot"
function scopeText(job, { classes, names }) {
  const classIds = (job.classIds ?? []).filter((id) => classes.some((c) => c.id === id));
  const who = classIds.length ? classIds.map((id) => classLabel(classes.find((c) => c.id === id))).join(", ") : "Every class";
  const work = (job.duringWork ?? []).map((id) => names.get(id)).filter(Boolean);
  return `${who} · ${work.length ? `only days with ${work.join(" or ")}` : "every day"}`;
}

export function jobsSection() {
  const list = h("ol", { class: "plain-list job-list", "aria-label": "Jobs" });
  const auto = h("input", { type: "checkbox", id: "jobs-auto" });
  auto.addEventListener("change", () => setJobsAuto(auto.checked));
  const section = h(
    "section",
    { class: "panel", id: "jobs", "aria-labelledby": "jobs-heading" },
    h("h2", { class: "label", id: "jobs-heading" }, "Jobs"),
    h("p", { class: "small" }, "Jobs for students, like Materials helper or Table wiper. A job can be for every class or only some (Door holder for kindergarten), and every day or only days with certain units or classwork (Clay collector during a clay unit, Table wiper during one lesson). See and change who has which job on the Classes tab."),
    list,
    h("div", { class: "button-row" }, h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add job")),
    h(
      "p",
      {},
      h("label", { class: "check-label", for: "jobs-auto" }, auto, " Rotate automatically every week"),
    ),
    h("p", { class: "muted small" }, "Each week the jobs move on to the next students in the roster (alphabetical), so everyone gets a turn before anyone repeats. A week you change by hand stays as you set it."),
  );

  let jobs = [];
  let lists = { classes: [], units: [], items: [], names: new Map() };
  async function refresh() {
    let classes, units, items;
    [jobs, auto.checked, classes, units, items] = await Promise.all([listJobs(), jobsAuto(), listClasses(), listUnits(), listAllItems()]);
    const names = new Map([...units.map((u) => [u.id, unitName(u)]), ...items.map((i) => [i.id, itemName(i)])]);
    lists = { classes, units, items, names };
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    fill(
      list,
      !jobs.length ? h("li", { class: "muted small" }, "No jobs yet.") : null,
      jobs.map((job, i) => {
        const name = h("input", { type: "text", id: `job-name-${job.id}`, value: job.name, "aria-label": `Job ${i + 1} name`, class: "flag-name-input" });
        name.addEventListener("change", () => {
          const text = name.value.trim();
          if (!text) name.value = job.name;
          else if (text !== job.name) updateJob(job.id, { name: text }, "Rename job");
        });
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));
        const count = h(
          "select",
          { "aria-label": `${job.name}: students` },
          Array.from({ length: MAX_JOB_COUNT }, (_, n) => h("option", { value: String(n + 1), selected: n + 1 === (job.count || 1) }, n ? `${n + 1} students` : "1 student")),
        );
        count.addEventListener("change", () => updateJob(job.id, { count: Number(count.value) }, "Change job"));
        return h(
          "li",
          { class: "flag-row" },
          name,
          count,
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${job.name} up`, disabled: i === 0, onclick: () => moveJob(job.id, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${job.name} down`, disabled: i === jobs.length - 1, onclick: () => moveJob(job.id, 1) }, "↓"),
          h("button", { type: "button", class: "small-button", onclick: () => remove(job) }, "Delete…"),
          h(
            "div",
            { class: "job-scope" },
            h("span", { class: "muted small" }, scopeText(job, lists)),
            " ",
            h("button", { type: "button", class: "small-button", "aria-label": `Classes and days for ${job.name}`, onclick: () => editScope(job) }, "Classes and days…"),
          ),
        );
      }),
    );
  }

  async function add() {
    const job = await addJob();
    await refresh();
    const box = list.querySelector(`#job-name-${CSS.escape(job.id)}`);
    box?.focus();
    box?.select();
  }

  // Which classes use the job, and on which days.
  function editScope(job) {
    const { classes, units, items } = lists;
    const standalone = items.filter((i) => !i.unitId);
    const inUnit = (u) => items.filter((i) => i.unitId === u.id).sort((a, b) => a.startDay - b.startDay || itemName(a).localeCompare(itemName(b)));
    const box = (name, value, checked, label) =>
      h("label", { class: "check-label" }, h("input", { type: "checkbox", name, value, checked: checked || null }), ` ${label}`);
    const classIds = new Set(job.classIds ?? []);
    const work = new Set(job.duringWork ?? []);
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "button", class: "button-strong" }, "Save");
    const dialog = h(
      "dialog",
      { class: "export-dialog job-scope-dialog", "aria-labelledby": "job-scope-title" },
      h("h2", { id: "job-scope-title" }, `Classes and days · ${job.name}`),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Classes"),
        h("p", { class: "muted small" }, "Tick the classes that have this job. None ticked = every class."),
        classes.length ? classes.map((c) => box("class", c.id, classIds.has(c.id), classLabel(c))) : h("p", { class: "muted small" }, "No classes yet."),
      ),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Days"),
        h("p", { class: "muted small" }, "Only on days the class has this unit or classwork. Tick a whole unit, or just the lessons in it that need the job. None ticked = every day."),
        units.map((u) =>
          h(
            "div",
            { class: "job-scope-unit" },
            box("work", u.id, work.has(u.id), `${unitName(u)} (whole unit)`),
            h("div", { class: "job-scope-items" }, inUnit(u).map((i) => box("work", i.id, work.has(i.id), itemName(i)))),
          ),
        ),
        standalone.length ? [h("p", { class: "small" }, "Standalone classwork"), standalone.map((i) => box("work", i.id, work.has(i.id), itemName(i)))] : null,
        !units.length && !standalone.length ? h("p", { class: "muted small" }, "No classwork yet. Add some in Plans.") : null,
      ),
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    const picked = (name) => [...dialog.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    save.addEventListener("click", async () => {
      const changes = { classIds: picked("class"), duringWork: picked("work"), duringTypes: [] }; // types are no longer used
      dialog.close();
      await updateJob(job.id, changes, "Change job");
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  }

  async function remove(job) {
    const ok = await confirmAction({
      title: `Delete the job “${job.name}”?`,
      message: "It comes off every class. Undo brings it back.",
      confirmLabel: "Delete job",
    });
    if (ok) await deleteJob(job.id);
  }

  whileConnected(section, "datachange", () => refresh());
  whileConnected(section, "settingschange", () => refresh());
  refresh();
  return section;
}
