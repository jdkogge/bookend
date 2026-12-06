// The Jobs box on the Classes tab: who has which job this week (or today,
// when jobs rotate daily), with ← / → for other weeks or days and
// "Change…" to set one by hand. Only the jobs this class needs then are
// listed (sleeping jobs and jobs for other classes or other work aren't).

import { h, fill } from "../../ui/dom.js";
import { addDays, formatShort, todayIso } from "../../data/dates.js";
import { loadJobData, jobsFor, saveJobWeek, clearJobWeek, jobOnlySomeDays, periodStart, periodDates, jobInUse, seatInfo } from "../../data/jobs.js";
import { loadCalendarContext, workIdsFor } from "../../data/calendar.js";
import { isSchoolDay } from "../../data/schedule.js";
import { announce, cantDo } from "../../ui/toolbar.js";
import { saveSeating } from "../../data/classes.js";

// A table job's seat: a colored dot (for color seats) and its name, "● Reds".
export function seatMark(index, seats) {
  const seat = seatInfo(index, seats);
  return h("span", { class: "seat-mark" }, seat.color ? h("span", { class: `flag-${seat.color}`, "aria-hidden": "true" }, "● ") : null, seat.group);
}

// Who does a job: the students' names, or a table job's seat ("— " if
// nobody). seated: the class's students when it has a seating chart, so a
// table job also names who sits there ("Table 1 Ana, Table 2 Ben").
export function jobWho(row, seats, seated = null) {
  if (row.job.perTable) {
    if (row.seat === null) return null;
    const who = (seated ?? [])
      .filter((s) => Number.isInteger(s.table) && s.seat === row.seat)
      .sort((a, b) => a.table - b.table || a.name.localeCompare(b.name));
    return [
      seatMark(row.seat, seats),
      h("span", { class: "muted small" }, " at each table"),
      who.length ? h("span", { class: "seat-who" }, ": ", who.map((s) => `Table ${s.table} ${s.name}`).join(", ")) : null,
    ];
  }
  return row.students.length ? row.students.map((s) => s.name).join(", ") : null;
}

export function createJobsBox() {
  const body = h("div", {});
  const el = h("section", { class: "class-jobs", "aria-labelledby": "class-jobs-heading" }, h("h2", { class: "label", id: "class-jobs-heading" }, "Jobs"), body);
  let date = null; // a day in the week (or the day) shown; null = now
  let klass = null;
  let students = [];
  let shown = null;

  // The school day to start on: today, or the next one.
  const nextSchoolDay = (from, by, closed) => {
    let d = from;
    for (let i = 0; i < 30 && !isSchoolDay(d, closed); i++) d = addDays(d, by);
    return d;
  };

  async function show(nextClass, nextStudents) {
    klass = nextClass;
    students = nextStudents;
    if (!klass) return;
    const [data, ctx] = await Promise.all([loadJobData(), loadCalendarContext()]);
    const now = data.rotate === "day" ? nextSchoolDay(todayIso(), 1, ctx.schedule.closed) : todayIso();
    const at = date ?? now;
    const workIds = workIdsFor(klass.id, periodDates(at, data.rotate), ctx);
    shown = { data, ctx, at, now, result: jobsFor({ ...data, students }, klass.id, at, workIds) };
    draw();
  }

  function draw() {
    const { data, result, at, now } = shown;
    const daily = data.rotate === "day";
    const current = periodStart(at, data.rotate) === periodStart(now, data.rotate);
    const what = daily ? "day" : "week";
    const title = daily ? `${current ? "Today" : formatShort(at)}` : `${current ? "This week" : "Week of"} ${formatShort(result.week)}`;
    const nav = h(
      "div",
      { class: "button-row class-jobs-nav" },
      h("button", { type: "button", class: "small-button", "aria-label": `Previous ${what}`, onclick: () => go(-1) }, "←"),
      h("span", { class: "num" }, title),
      h("button", { type: "button", class: "small-button", "aria-label": `Next ${what}`, onclick: () => go(1) }, "→"),
      current ? null : h("button", { type: "button", class: "small-button", onclick: () => go(0) }, daily ? "Today" : "This week"),
      h("span", { class: "muted small" }, result.byHand ? "set by hand" : data.auto ? "automatic" : ""),
    );
    if (!result.rows.length) {
      const any = data.jobs.length > 0;
      const inUse = data.jobs.some((j) => jobInUse(j, data));
      const none = !any ? "No jobs yet. " : inUse ? `No jobs for this class this ${what}. ` : "No jobs in use yet. ";
      fill(
        body,
        any ? nav : null,
        h("p", { class: "muted small" }, none, h("a", { href: "#/settings/jobs" }, any ? "Choose where jobs are used in Setup" : "Add jobs in Setup"), "."),
      );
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
            jobWho(r, data.seats, klass.seated ? students : null) ?? h("span", { class: "muted" }, "—"),
            !daily && jobOnlySomeDays(r.job, data, klass) ? h("span", { class: "muted small" }, " (only some days)") : null,
          ),
        ]),
      ),
      !data.auto && !result.byHand ? h("p", { class: "muted small" }, `Not set for this ${what} (automatic rotation is off in Setup).`) : null,
      h(
        "div",
        { class: "button-row" },
        h("button", { type: "button", onclick: () => edit() }, "Change jobs…"),
        result.rows.some((r) => r.job.perTable) || klass.seated ? h("button", { type: "button", onclick: () => editSeating() }, "Seating chart…") : null,
        result.byHand && data.auto ? h("button", { type: "button", onclick: () => clearJobWeek(klass.id, result.week).then(() => announce("Jobs back to automatic.")) }, "Back to automatic") : null,
      ),
    );
  }

  // by: -1 / 1 for the previous / next week or school day; 0 for now.
  function go(by) {
    const { data, ctx, at } = shown;
    if (!by) date = null;
    else if (data.rotate === "day") date = nextSchoolDay(addDays(at, by), by, ctx.schedule.closed);
    else date = addDays(at, 7 * by);
    show(klass, students);
  }

  // Set this week (or day) by hand: a dropdown for each place in each job.
  function edit() {
    if (!klass || !shown) return;
    const { data, result } = shown;
    const what = data.rotate === "day" ? "day" : "week";
    if (!result.rows.length) {
      if (!data.jobs.length) return cantDo("No jobs yet. Add them in Setup → Jobs.");
      return cantDo(`No jobs for ${klass.name} this ${what}. Choose where each job is used in Setup → Jobs.`);
    }
    const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));
    const pickers = [];
    const seatPickers = [];
    const { seats } = data;
    const rows = result.rows.map(({ job, students: current, seat }) =>
      h(
        "fieldset",
        { class: "export-fieldset" },
        h("legend", { class: "label" }, job.name),
        job.perTable ? seatPicker(job, seat) : null,
        job.perTable ? null : Array.from({ length: Math.max(1, job.count || 1) }, (_, i) => {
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
    // A table job: which seat at each table does it.
    function seatPicker(job, seat) {
      const select = h(
        "select",
        { "aria-label": `${job.name}: seat` },
        h("option", { value: "" }, "—"),
        Array.from({ length: seats.count }, (_, i) => h("option", { value: String(i), selected: seat === i || null }, `${seatInfo(i, seats).group} at each table`)),
      );
      seatPickers.push({ jobId: job.id, select });
      return select;
    }
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "button", class: "button-strong" }, "Save");
    const when = what === "day" ? formatShort(result.week) : `week of ${formatShort(result.week)}`;
    const dialog = h(
      "dialog",
      { class: "export-dialog", "aria-labelledby": "jobs-dialog-title" },
      h("h2", { id: "jobs-dialog-title" }, `Jobs · ${klass.name} · ${when}`),
      rows,
      h("p", { class: "muted small" }, `This ${what} stays as you set it; the others keep rotating.`),
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    save.addEventListener("click", async () => {
      const assign = Object.fromEntries(result.rows.map((r) => [r.job.id, []]));
      for (const { jobId, select } of pickers) if (select.value && !assign[jobId].includes(select.value)) assign[jobId].push(select.value);
      const seatOf = Object.fromEntries(seatPickers.filter((p) => p.select.value !== "").map((p) => [p.jobId, Number(p.select.value)]));
      await saveJobWeek(klass.id, result.week, assign, seatOf);
      dialog.close();
      announce(`Jobs saved for this ${what}.`);
    });
    document.body.append(dialog);
    dialog.showModal();
    (pickers[0] ?? seatPickers[0])?.select.focus();
  }

  // The class's seating chart: assigned seats on or off, and each
  // student's table and seat. Only needed to name who does table jobs;
  // classes that choose their own seats leave it off.
  function editSeating() {
    if (!klass || !shown) return;
    const { seats } = shown.data;
    if (!students.length) return cantDo(`No students in ${klass.name} yet. Add them to the roster first.`);
    const on = h("input", { type: "checkbox", id: "seating-on", checked: Boolean(klass.seated) });
    const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));
    const inputs = sorted.map((s) => {
      const table = h("input", {
        type: "number", min: "1", max: "99", inputmode: "numeric", class: "seat-table-input",
        value: Number.isInteger(s.table) ? String(s.table) : "", "aria-label": `${s.name}: table`,
      });
      const seat = h(
        "select",
        { "aria-label": `${s.name}: seat` },
        h("option", { value: "" }, "—"),
        Array.from({ length: seats.count }, (_, i) => h("option", { value: String(i), selected: s.seat === i || null }, seatInfo(i, seats).name)),
      );
      return { student: s, table, seat };
    });
    const grid = h(
      "table",
      { class: "seat-chart" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Student"), h("th", { scope: "col" }, "Table"), h("th", { scope: "col" }, "Seat"))),
      h("tbody", {}, inputs.map(({ student, table, seat }) => h("tr", {}, h("th", { scope: "row" }, student.name), h("td", {}, table), h("td", {}, seat)))),
    );
    const clash = h("p", { class: "muted small", role: "status" });
    // Two students in the same seat at the same table: say so (allowed, to fix later).
    const check = () => {
      const seen = new Map();
      const same = [];
      for (const { student, table, seat } of inputs) {
        if (!table.value || !seat.value) continue;
        const key = `${table.value}|${seat.value}`;
        if (seen.has(key)) same.push(`${seen.get(key)} and ${student.name} (Table ${table.value}, ${seatInfo(Number(seat.value), seats).name})`);
        else seen.set(key, student.name);
      }
      fill(clash, same.length ? `Same seat: ${same.join("; ")}.` : "");
    };
    const toggle = () => {
      grid.hidden = !on.checked;
      check();
    };
    on.addEventListener("change", toggle);
    grid.addEventListener("change", check);
    const cancel = h("button", { type: "button" }, "Cancel");
    const save = h("button", { type: "button", class: "button-strong" }, "Save");
    const dialog = h(
      "dialog",
      { class: "export-dialog seat-dialog", "aria-labelledby": "seat-dialog-title" },
      h("h2", { id: "seat-dialog-title" }, `Seating chart · ${klass.name}`),
      h("p", {}, h("label", { class: "check-label", for: "seating-on" }, on, " This class has assigned seats")),
      h("p", { class: "muted small" }, "With assigned seats, table jobs also name who sits in that seat at each table. Leave it off if students choose their own seats; table jobs still work."),
      grid,
      clash,
      h("div", { class: "dialog-actions" }, cancel, save),
    );
    toggle();
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    save.addEventListener("click", async () => {
      const chart = Object.fromEntries(
        inputs.map(({ student, table, seat }) => {
          const t = Math.round(Number(table.value));
          return [student.id, table.value && seat.value && t >= 1 ? { table: t, seat: Number(seat.value) } : null];
        }),
      );
      await saveSeating(klass.id, on.checked, chart);
      dialog.close();
      announce(on.checked ? "Seating chart saved." : "Assigned seats off for this class.");
    });
    document.body.append(dialog);
    dialog.showModal();
    on.focus();
  }

  return { el, show, edit, editSeating };
}
