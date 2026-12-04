// The Jobs box on the Classes tab: who has which job this week, with
// ← / → for other weeks and "Change…" to set a week by hand.

import { h, fill } from "../../ui/dom.js";
import { addDays, formatShort, mondayOf, todayIso } from "../../data/dates.js";
import { loadJobData, jobsForWeek, saveJobWeek, clearJobWeek, jobIsLimited } from "../../data/jobs.js";
import { announce, cantDo } from "../../ui/toolbar.js";

export function createJobsBox() {
  const body = h("div", {});
  const el = h("section", { class: "class-jobs", "aria-labelledby": "class-jobs-heading" }, h("h2", { class: "label", id: "class-jobs-heading" }, "Jobs"), body);
  let week = mondayOf(todayIso());
  let klass = null;
  let students = [];
  let shown = null;

  async function show(nextClass, nextStudents) {
    klass = nextClass;
    students = nextStudents;
    if (!klass) return;
    const data = await loadJobData();
    shown = { data, result: jobsForWeek({ ...data, students }, klass.id, week) };
    draw();
  }

  function draw() {
    const { data, result } = shown;
    const thisWeek = week === mondayOf(todayIso());
    const nav = h(
      "div",
      { class: "button-row class-jobs-nav" },
      h("button", { type: "button", class: "small-button", "aria-label": "Previous week", onclick: () => go(-7) }, "←"),
      h("span", { class: "num" }, `${thisWeek ? "This week" : "Week of"} ${formatShort(week)}`),
      h("button", { type: "button", class: "small-button", "aria-label": "Next week", onclick: () => go(7) }, "→"),
      thisWeek ? null : h("button", { type: "button", class: "small-button", onclick: () => go(0) }, "This week"),
      h("span", { class: "muted small" }, result.byHand ? "set by hand" : data.auto ? "automatic" : ""),
    );
    if (!result.rows.length) {
      const none = data.jobs.length ? "No jobs for this class. " : "No jobs yet. ";
      fill(body, h("p", { class: "muted small" }, none, h("a", { href: "#/settings/jobs" }, data.jobs.length ? "Change jobs in Setup" : "Add jobs in Setup"), "."));
      return;
    }
    fill(
      body,
      nav,
      h(
        "dl",
        { class: "summary job-summary" },
        result.rows.map((r) => [
          h("dt", {}, r.job.name),
          h(
            "dd",
            {},
            r.students.length ? r.students.map((s) => s.name).join(", ") : h("span", { class: "muted" }, "—"),
            jobIsLimited(r.job) ? h("span", { class: "muted small" }, " (only some days)") : null,
          ),
        ]),
      ),
      !data.auto && !result.byHand ? h("p", { class: "muted small" }, "Not set for this week (automatic rotation is off in Setup).") : null,
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", onclick: () => edit() }, "Change jobs…"),
        result.byHand && data.auto ? h("button", { type: "button", onclick: () => clearJobWeek(klass.id, week).then(() => announce("Jobs back to automatic.")) }, "Back to automatic") : null,
      ),
    );
  }

  function go(days) {
    week = days ? addDays(week, days) : mondayOf(todayIso());
    show(klass, students);
  }

  // Set this week by hand: a dropdown for each place in each job.
  function edit() {
    if (!klass || !shown) return;
    if (!shown.result.rows.length) {
      return cantDo(shown.data.jobs.length ? `No jobs for ${klass.name}. Choose which classes have each job in Setup → Jobs.` : "No jobs yet. Add them in Setup → Jobs.");
    }
    const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));
    const pickers = [];
    const rows = shown.result.rows.map(({ job, students: current }) =>
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, job.name),
        Array.from({ length: Math.max(1, job.count || 1) }, (_, i) => {
          const select = h(
            "select",
            { "aria-label": `${job.name}${job.count > 1 ? ` ${i + 1}` : ""}` },
            h("option", { value: "" }, "—"),
            sorted.map((s) => h("option", { value: s.id, selected: current[i]?.id === s.id || null }, s.name)),
          );
          pickers.push({ jobId: job.id, select });
          return select;
        }),
      ),
    );
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "button", class: "button-strong" }, "Save");
    const dialog = h(
      "dialog",
      { class: "export-dialog", "aria-labelledby": "jobs-dialog-title" },
      h("h2", { id: "jobs-dialog-title" }, `Jobs · ${klass.name} · week of ${formatShort(week)}`),
      rows,
      h("p", { class: "muted small" }, "This week stays as you set it; other weeks keep rotating."),
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    save.addEventListener("click", async () => {
      const assign = Object.fromEntries(shown.data.jobs.map((j) => [j.id, []]));
      for (const { jobId, select } of pickers) if (select.value && !assign[jobId].includes(select.value)) assign[jobId].push(select.value);
      await saveJobWeek(klass.id, week, assign);
      dialog.close();
      announce("Jobs saved for this week.");
    });
    document.body.append(dialog);
    dialog.showModal();
    pickers[0]?.select.focus();
  }

  return { el, show, edit };
}
