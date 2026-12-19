// Setup sections: Jobs (each needs one or more students) and Table jobs
// (one seat at every table does it, like "Reds get clay"). Both are built
// here from one list of jobs, split by job.perTable, and share folders.
// "Where used" can be set on a job group (Clay: on days with the clay units;
// Primary: K–2nd) or on one job, by classes, grade bands, and units or
// classwork. A job with nothing set sleeps: it stays here but shows
// nowhere. Not by classwork type: not every lesson needs a table wiper.
// Jobs move on to new students every week (or school day) by themselves,
// and any class's week can be changed by hand on Students.

import { h, nameBox, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import {
  listJobs, updateJob, addJob, moveJob, deleteJob, jobsAuto, setJobsAuto, jobsRotation, setJobsRotation, MAX_JOB_COUNT,
  tableSeats, setTableSeats, seatInfo, MIN_SEATS, MAX_SEATS,
  folderOf, jobFolders, setJobsFolder, renameJobFolder, listFolderScopes, setFolderScope, liveScope, scopeInUse, cleanScope,
} from "../data/jobs.js";
import { openFormDialog } from "../ui/form-dialog.js";
import { openPickDialog } from "../ui/pick-dialog.js";
import { cantDo } from "../ui/toolbar.js";
import { listClasses, classLabel } from "../data/classes.js";
import { listUnits, listAllItems, unitName, itemName } from "../data/classwork.js";
import { listBands, bandRangeText, bandGrades } from "../data/grade-bands.js";

const bandLabel = (b) => (b.name ? `${b.name} (${bandRangeText(b)})` : bandRangeText(b));

// "Every class · every day", "Primary, 3A · only days with Coil pots or
// Pinch pot", "Any class · only days with Clay", or "" when not in use.
function scopeText(scope, lists) {
  const s = liveScope(scope, lists);
  if (!scopeInUse(s)) return "";
  const who = s.everyClass
    ? "Every class"
    : [...s.bandIds.map((id) => lists.bands.find((b) => b.id === id)?.name || bandRangeText(lists.bands.find((b) => b.id === id))), ...s.classIds.map((id) => classLabel(lists.classes.find((c) => c.id === id)))].join(", ") ||
      "Any class";
  const work = s.duringWork.map((id) => lists.names.get(id)).filter(Boolean);
  return `${who} · ${work.length ? `only days with ${work.join(" or ")}` : "every day"}`;
}

export const jobsSection = () => jobListSection({ table: false });
export const tableJobsSection = () => jobListSection({ table: true });

function jobListSection({ table }) {
  const list = h("ol", { class: "plain-list job-list", "aria-label": table ? "Table jobs" : "Jobs" });
  const noun = table ? "table job" : "job";
  // Jobs: how often they rotate. Table jobs: how seats are named.
  const auto = h("input", { type: "checkbox", id: "jobs-auto" });
  auto.addEventListener("change", () => setJobsAuto(auto.checked));
  const rotate = h(
    "select",
    { "aria-label": "How often jobs rotate" },
    h("option", { value: "week" }, "every week"),
    h("option", { value: "day" }, "every school day"),
  );
  rotate.addEventListener("change", () => setJobsRotation(rotate.value));
  const seatKind = h(
    "select",
    { "aria-label": "Seats are named by" },
    h("option", { value: "colors" }, "colors"),
    h("option", { value: "numbers" }, "numbers"),
  );
  const seatCount = h(
    "select",
    { "aria-label": "Seats at a table" },
    Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => h("option", { value: String(i + MIN_SEATS) }, `${i + MIN_SEATS} seats`)),
  );
  const seatNames = h("span", { class: "muted small" });
  // Each menu saves only its own choice, on top of what's stored, one
  // save after another, so quick changes to both menus both stick.
  let saving = Promise.resolve();
  const saveSeat = (change) => (saving = saving.then(async () => setTableSeats({ ...(await tableSeats()), ...change })).catch(() => {}));
  seatKind.addEventListener("change", () => saveSeat({ kind: seatKind.value }));
  seatCount.addEventListener("change", () => saveSeat({ count: seatCount.value }));
  const id = table ? "table-jobs" : "jobs";
  const section = h(
    "section",
    { class: "panel", id, "aria-labelledby": `${id}-heading` },
    h("h2", { class: "label", id: `${id}-heading` }, table ? "Table jobs" : "Jobs"),
    table
      ? h("p", { class: "small" }, "Jobs done by one seat at every table, like “Reds get clay”. Students learn which seat is theirs, so no seating chart is needed. The seat moves on each time jobs rotate.")
      : h("p", { class: "small" }, "Jobs for students, like Materials helper. See who has which job on the Students tab."),
    h("p", { class: "small" }, "Use ", h("strong", {}, "Where used…"), ` to pick the classes or days for a job (${table ? "Clay getter" : "Clay collector"} on clay days), or for a whole group. Jobs used nowhere are dimmed and skipped.`),
    table ? h("p", {}, h("label", {}, "Seats are named by ", seatKind), " ", seatCount, " ", seatNames) : null,
    h(
      "div",
      { class: "button-row" },
      h("button", { type: "button", onclick: () => add() }, table ? "+ Add table job" : "+ Add job"),
      h("button", { type: "button", onclick: () => addFolder() }, "+ Add group"),
    ),
    list,
    table
      ? h("p", { class: "muted small" }, "Table jobs rotate along with the other jobs (Setup → Jobs). Job groups are shared with Jobs.")
      : [
          h("p", {}, h("label", { class: "check-label", for: "jobs-auto" }, auto, " Rotate automatically"), " ", rotate),
          h("p", { class: "muted small" }, "Everyone in a class has a job before anyone has one again, and next time it’s a different job when possible. Weeks a class doesn’t meet don’t count. A class only rotates the jobs it needs that week or day. A week or day you change by hand stays as you set it."),
        ],
  );

  let jobs = []; // this section's kind only
  let allJobs = [];
  let lists = { classes: [], bands: [], folders: {}, units: [], items: [], names: new Map(), workIds: new Set() };
  // One reload at a time (another asked for meanwhile runs right after),
  // so an older reload can't finish last and draw a list that's out of date.
  let loading = null;
  let again = false;
  function refresh() {
    if (loading) {
      again = true;
      return loading;
    }
    loading = (async () => {
      do {
        again = false;
        await load();
      } while (again);
      loading = null;
    })();
    return loading;
  }
  async function load() {
    let classes, units, items, bands, folders, seats;
    [allJobs, auto.checked, rotate.value, classes, units, items, bands, folders, seats] = await Promise.all([
      listJobs(), jobsAuto(), jobsRotation(), listClasses(), listUnits(), listAllItems(), listBands(), listFolderScopes(), tableSeats(),
    ]);
    jobs = allJobs.filter((j) => Boolean(j.perTable) === table);
    seatKind.value = seats.kind;
    seatCount.value = String(seats.count);
    fill(seatNames, Array.from({ length: seats.count }, (_, i) => seatInfo(i, seats)).map((x, i) => [i ? ", " : "", x.color ? h("span", { class: `flag-${x.color}`, "aria-hidden": "true" }, "● ") : null, x.name]));
    const names = new Map([...units.map((u) => [u.id, unitName(u)]), ...items.map((i) => [i.id, itemName(i)])]);
    lists = { classes, bands, folders, units, items, names, workIds: new Set(names.keys()) };
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }
  const folderInUse = (folder) => Boolean(lists.folders[folder]) && scopeInUse(liveScope(lists.folders[folder], lists));

  // Which folders are closed (this computer only). Folders start open.
  const CLOSED_KEY = "jobFoldersClosed";
  const closedFolders = () => {
    try {
      return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]"));
    } catch {
      return new Set();
    }
  };
  function toggleFolder(name) {
    const closed = closedFolders();
    if (closed.has(name)) closed.delete(name);
    else closed.add(name);
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]));
    } catch {
      // not remembered; still works
    }
    draw();
  }

  // Jobs not in a folder first, then each folder (A to Z) with its jobs.
  function draw() {
    const loose = jobs.filter((j) => !folderOf(j));
    const closed = closedFolders();
    fill(
      list,
      !jobs.length ? h("li", { class: "muted small" }, `No ${noun}s yet.`) : null,
      loose.map((job, i) => jobRow(job, i, loose.length)),
      jobFolders(jobs).map((folder) => {
        const inside = jobs.filter((j) => folderOf(j) === folder);
        const open = !closed.has(folder);
        return h(
          "li",
          { class: "job-folder" },
          h(
            "div",
            { class: "job-folder-head" },
            h(
              "button",
              { type: "button", class: "job-folder-toggle", "aria-expanded": String(open), onclick: () => toggleFolder(folder) },
              h("span", { "aria-hidden": "true" }, open ? "▾ " : "▸ "),
              h("strong", { class: "job-folder-name" }, folder),
              h("span", { class: "muted small" }, ` · ${inside.length} ${inside.length === 1 ? "job" : "jobs"}`),
            ),
            h("button", { type: "button", class: "small-button", "aria-label": `Where ${folder} is used`, onclick: () => editScope({ folder }) }, "Where used…"),
            h("button", { type: "button", class: "small-button", "aria-label": `Rename group ${folder}`, onclick: () => renameFolder(folder) }, "Rename…"),
            h("button", { type: "button", class: "small-button", "aria-label": `Remove group ${folder}`, onclick: () => removeFolder(folder) }, "Remove group…"),
          ),
          h("p", { class: "muted small job-folder-scope" }, scopeText(lists.folders[folder], lists) || ["Not in use yet. Choose ", h("strong", {}, "Where used…"), " to put these jobs to work."]),
          open ? h("ol", { class: "plain-list job-list job-folder-list", "aria-label": `Jobs in ${folder}` }, inside.map((job, i) => jobRow(job, i, inside.length))) : null,
        );
      }),
    );
  }

  // One job: name, how many students, folder, ↑/↓, delete, classes and days.
  function jobRow(job, i, siblings) {
    const name = nameBox({ id: `job-name-${job.id}`, value: job.name, "aria-label": `${table ? "Table job" : "Job"} ${i + 1} name`, class: "flag-name-input" });
    name.addEventListener("change", () => {
      const text = name.value.trim();
      if (!text) name.value = job.name;
      else if (text !== job.name) updateJob(job.id, { name: text }, "Rename job");
    });
    name.addEventListener("keydown", (event) => {
      if (event.key === "Enter") name.blur();
    });
    name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));
    const count = table
      ? null
      : h(
          "select",
          { "aria-label": `${job.name}: students` },
          Array.from({ length: MAX_JOB_COUNT }, (_, n) => h("option", { value: String(n + 1), selected: n + 1 === (job.count || 1) }, n ? `${n + 1} students` : "1 student")),
        );
    count?.addEventListener("change", () => updateJob(job.id, { count: Number(count.value) }, "Change job"));
    const NEW = "\u0000new";
    const folder = h(
      "select",
      { "aria-label": `${job.name}: group` },
      h("option", { value: "", selected: !folderOf(job) }, "No group"),
      jobFolders(allJobs).map((f) => h("option", { value: f, selected: f === folderOf(job) }, f)),
      h("option", { value: NEW }, "New group…"),
    );
    folder.addEventListener("change", async () => {
      let value = folder.value;
      if (value === NEW) {
        value = await askFolderName("New group", "");
        if (value === null) return draw(); // cancelled: put the menu back
      }
      await setJobsFolder([job.id], value, value ? "Move job to group" : "Take job out of group");
    });
    const own = scopeText(job, lists);
    const inFolder = folderOf(job) && folderInUse(folderOf(job));
    const asleep = !own && !inFolder;
    const where = own ? (inFolder ? `${own}; and wherever ${folderOf(job)} is used` : own) : inFolder ? `Wherever ${folderOf(job)} is used` : "Not in use";
    return h(
      "li",
      { class: asleep ? "flag-row job-asleep" : "flag-row" },
      name,
      count,
      folder,
      h("button", { type: "button", class: "small-button", "aria-label": `Move ${job.name} up`, disabled: i === 0, onclick: () => moveJob(job.id, -1) }, "↑"),
      h("button", { type: "button", class: "small-button", "aria-label": `Move ${job.name} down`, disabled: i === siblings - 1, onclick: () => moveJob(job.id, 1) }, "↓"),
      h("button", { type: "button", class: "small-button", onclick: () => remove(job) }, "Delete…"),
      h(
        "div",
        { class: "job-scope" },
        h("span", { class: "muted small" }, where),
        " ",
        h("button", { type: "button", class: "small-button", "aria-label": `Where ${job.name} is used`, onclick: () => editScope({ job }) }, "Where used…"),
      ),
    );
  }

  async function askFolderName(title, value) {
    const values = await openFormDialog({
      title,
      fields: [{ name: "name", label: "Group name", required: true, value }],
      submitLabel: "Save",
    });
    return values ? values.name.trim() || null : null;
  }

  // A new folder, and which jobs go in it.
  async function addFolder() {
    if (!jobs.length) return cantDo(`No ${noun}s yet. Add a ${noun} first, then put it in a group.`);
    const folder = await askFolderName("New group", "");
    if (!folder) return;
    const ids = await openPickDialog({
      title: `Jobs in ${folder}`,
      intro: `Tick the ${noun}s to put in this group.`,
      items: jobs.map((j) => ({ id: j.id, label: j.name, detail: folderOf(j) ? `now in ${folderOf(j)}` : "" })),
      selected: jobs.filter((j) => folderOf(j) === folder).map((j) => j.id),
    });
    if (ids?.length) await setJobsFolder(ids, folder);
  }

  async function renameFolder(folder) {
    const name = await askFolderName(`Rename group ${folder}`, folder);
    if (name && name !== folder) await renameJobFolder(folder, name);
  }

  async function removeFolder(folder) {
    const ok = await confirmAction({
      title: `Remove the group “${folder}”?`,
      message: "Its jobs stay, just not in a group, and are no longer used where the group was. Undo puts them back.",
      confirmLabel: "Remove group",
    });
    if (ok) await renameJobFolder(folder, "");
  }

  async function add() {
    const job = await addJob("", { perTable: table });
    await refresh();
    const box = list.querySelector(`#job-name-${CSS.escape(job.id)}`);
    box?.focus();
    box?.select();
  }

  // Where a job, or every job in a folder, is used: classes and grade
  // bands, and days with certain units or classwork.
  function editScope({ job = null, folder = null }) {
    const { classes, bands, units, items } = lists;
    const scope = cleanScope(job ?? lists.folders[folder]);
    const subject = job ? job.name : folder;
    const standalone = items.filter((i) => !i.unitId);
    const inUnit = (u) => items.filter((i) => i.unitId === u.id).sort((a, b) => (a.startDay ?? Infinity) - (b.startDay ?? Infinity) || itemName(a).localeCompare(itemName(b)));
    // data-own keeps a box's own tick while a band or Every class ticks it.
    const box = (name, value, checked, label) =>
      h(
        "label",
        { class: "check-label" },
        h("input", { type: "checkbox", name, value, checked: checked || null, "data-own": checked ? "1" : "" }),
        ` ${label}`,
        h("span", { class: "muted small job-scope-via" }),
      );
    const sub = (text) => h("h3", { class: "job-scope-sub" }, text);
    const work = new Set(scope.duringWork);
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "button", class: "button-strong" }, "Save");
    const dialog = h(
      "dialog",
      { class: "export-dialog job-scope-dialog", "aria-labelledby": "job-scope-title" },
      h("h2", { id: "job-scope-title" }, `Where used · ${subject}`),
      folder ? h("p", { class: "small" }, `Every job in ${folder} is used here. A job can add more places with its own Where used….`) : null,
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Which classes"),
        h("p", { class: "muted small" }, "Which classes have it. Bands follow Setup → Grade bands, so new classes in a band join in. None ticked: any class that has the work below."),
        box("every", "1", scope.everyClass, "Every class"),
        bands.length ? [sub("Grade bands"), h("div", { class: "job-scope-items" }, bands.map((b) => box("band", b.id, scope.bandIds.includes(b.id), bandLabel(b))))] : null,
        sub("Classes"),
        classes.length ? h("div", { class: "job-scope-items" }, classes.map((c) => box("class", c.id, scope.classIds.includes(c.id), classLabel(c)))) : h("p", { class: "muted small" }, "No classes yet."),
      ),
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, "Which days"),
        h("p", { class: "muted small" }, "Only on days the class has this folder or classwork. Tick a whole folder, or just the lessons in it that need the job. None ticked: every day."),
        units.length ? sub("Folders") : null,
        units.map((u) =>
          h(
            "div",
            { class: "job-scope-unit" },
            box("work", u.id, work.has(u.id), `${unitName(u)} (whole folder)`),
            h("div", { class: "job-scope-items" }, inUnit(u).map((i) => box("work", i.id, work.has(i.id), itemName(i)))),
          ),
        ),
        standalone.length ? [sub("Classwork not in a folder"), h("div", { class: "job-scope-items" }, standalone.map((i) => box("work", i.id, work.has(i.id), itemName(i))))] : null,
        !units.length && !standalone.length ? h("p", { class: "muted small" }, "No classwork yet. Add some in Plans.") : null,
      ),
      h("p", { class: "muted small" }, "Nothing ticked: not in use. It stays here, asleep, until you need it."),
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    // Ticks that follow from others: Every class ticks every band and
    // class; a band ticks its classes. Those show ticked and greyed, with
    // why, and aren't saved on their own (the band already covers them).
    const inputs = (name) => [...dialog.querySelectorAll(`input[name="${name}"]`)];
    const cover = (input, why) => {
      input.disabled = Boolean(why);
      input.checked = why ? true : input.dataset.own === "1";
      fill(input.parentElement.querySelector(".job-scope-via"), why ? ` (${why})` : "");
    };
    function sync() {
      const every = inputs("every")[0].checked;
      for (const b of inputs("band")) cover(b, every ? "every class" : "");
      const ticked = every ? [] : bands.filter((b) => inputs("band").find((i) => i.value === b.id)?.checked);
      for (const c of inputs("class")) {
        const klass = classes.find((k) => k.id === c.value);
        const band = ticked.find((b) => bandGrades(b).includes(klass.grade));
        cover(c, every ? "every class" : band ? `in ${band.name || bandRangeText(band)}` : "");
      }
    }
    for (const input of [...inputs("band"), ...inputs("class")]) input.addEventListener("change", () => (input.dataset.own = input.checked ? "1" : ""));
    for (const input of [...inputs("every"), ...inputs("band")]) input.addEventListener("change", sync);
    sync();
    const picked = (name) => [...dialog.querySelectorAll(`input[name="${name}"]:checked:not(:disabled)`)].map((i) => i.value);
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    save.addEventListener("click", async () => {
      const next = { everyClass: picked("every").length > 0, classIds: picked("class"), bandIds: picked("band"), duringWork: picked("work") };
      dialog.close();
      if (job) await updateJob(job.id, { ...next, duringTypes: [] }, "Change job"); // types are no longer used
      else await setFolderScope(folder, next);
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  }

  async function remove(job) {
    const ok = await confirmAction({
      title: `Delete the ${noun} “${job.name}”?`,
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
