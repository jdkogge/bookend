// "Jobs" in a folder's or classwork's editor (Plans): which job groups and
// jobs are needed on days with this work ("Clay" for a clay folder). It
// changes the same Where used → Days as Setup → Jobs, so both agree.

import { h, fill, whileConnected } from "../../ui/dom.js";
import { openPickDialog } from "../../ui/pick-dialog.js";
import { cantDo } from "../../ui/toolbar.js";
import { loadJobData, jobsForWork, setJobsForWork, folderOf, jobFolders, liveScope, cleanScope } from "../../data/jobs.js";

// what: "folder" or "classwork", for the wording. bare: just the list
// and its button (allIds: every day of repeated classwork, changed together), for a folder's cover (which labels it itself).
export function workJobsField(workId, what, { bare = false, allIds = () => [workId] } = {}) {
  const summary = h("span", {});
  const button = h("button", { type: "button", class: "small-button", onclick: () => choose() }, "Choose jobs…");
  const line = h("p", { class: "small" }, summary, " ", button);
  const el = bare
    ? line
    : h(
        "div",
        { class: "form-row" },
        h("span", {}, "Jobs", h("span", { class: "muted small" }, ` (needed on days with this ${what})`)),
        line,
      );
  let data = null;

  async function refresh() {
    data = await loadJobData();
    const { folders, jobIds } = jobsForWork(workId, data);
    const names = [
      ...folders.map((f) => {
        const n = data.jobs.filter((j) => folderOf(j) === f).length;
        return `${f} (${n} ${n === 1 ? "job" : "jobs"})`;
      }),
      ...data.jobs.filter((j) => jobIds.includes(j.id)).map((j) => j.name),
    ];
    fill(summary, names.length ? names.join(", ") : h("span", { class: "muted" }, "None"));
  }

  // "Primary · every day": a job group or job that already has classes; adding
  // this work limits it to those classes on these days.
  const limits = (scope) => {
    const s = liveScope(cleanScope(scope), data);
    return s.everyClass || s.classIds.length || s.bandIds.length;
  };

  async function choose() {
    if (!data) return;
    if (!data.jobs.length) return cantDo("No jobs yet. Add them in Setup → Jobs.");
    const current = jobsForWork(workId, data);
    const warn = (scope, on) => (!on && limits(scope) ? "has classes set: ticking it limits it to days with this work" : "");
    const folderItems = jobFolders(data.jobs).map((f) => {
      const n = data.jobs.filter((j) => folderOf(j) === f).length;
      return { id: `folder:${f}`, label: `${f} (group, ${n} ${n === 1 ? "job" : "jobs"})`, detail: warn(data.folders[f], current.folders.includes(f)), group: "Job groups" };
    });
    const jobItems = data.jobs.map((j) => ({
      id: `job:${j.id}`,
      label: j.name,
      detail: [folderOf(j) ? `in ${folderOf(j)}` : "", warn(j, current.jobIds.includes(j.id))].filter(Boolean).join(" · "),
      group: "Jobs",
    }));
    const ids = await openPickDialog({
      title: "Jobs needed",
      intro: `Tick a group to use all its jobs, or single jobs. They show in a class on days it has this ${what}.`,
      items: [...folderItems, ...jobItems],
      selected: [...current.folders.map((f) => `folder:${f}`), ...current.jobIds.map((id) => `job:${id}`)],
    });
    if (!ids) return;
    await setJobsForWork(allIds(), {
      folders: ids.filter((id) => id.startsWith("folder:")).map((id) => id.slice(7)),
      jobIds: ids.filter((id) => id.startsWith("job:")).map((id) => id.slice(4)),
    });
  }

  whileConnected(el, "datachange", () => refresh());
  whileConnected(el, "settingschange", () => refresh());
  refresh();
  return el;
}
