// Settings section: jobs. One list for every class; each job needs one
// or more students. Jobs can move on to new students every week by
// themselves, and any class's week can be changed by hand on Classes.

import { h, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { listJobs, updateJob, addJob, moveJob, deleteJob, jobsAuto, setJobsAuto, MAX_JOB_COUNT } from "../data/jobs.js";

export function jobsSection() {
  const list = h("ol", { class: "plain-list job-list", "aria-label": "Jobs" });
  const auto = h("input", { type: "checkbox", id: "jobs-auto" });
  auto.addEventListener("change", () => setJobsAuto(auto.checked));
  const section = h(
    "section",
    { class: "panel", id: "jobs", "aria-labelledby": "jobs-heading" },
    h("h2", { class: "label", id: "jobs-heading" }, "Jobs"),
    h("p", { class: "small" }, "Jobs for students, like Materials helper or Table wiper. Every class uses this list; see and change who has which job on the Classes tab."),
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
  async function refresh() {
    [jobs, auto.checked] = await Promise.all([listJobs(), jobsAuto()]);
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
