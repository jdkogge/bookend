// Schedule → Day → Print… → "Jobs picture for slides": draws one class's
// jobs for the day as a big, plain 16:9 picture (1920×1080 PNG) to copy
// or save and put on a slide. Drawn on a canvas, in the app's font, always
// light (like printing), with thin black boxes and the seat colors.

import { h, fill } from "../../ui/dom.js";
import { formatWithWeekday } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { seatInfo } from "../../data/jobs.js";

const W = 1920;
const H = 1080;
const PAD = 90;

// The light theme's colors (theme.css :root). The picture is always light,
// even in dark mode, so these are copied here rather than read from the page.
const INK = "#1a1a1a";
const MUTED = "#595752";
const PAPER = "#f7f5f0";
const SEAT_INK = {
  red: "#b3261e",
  orange: "#a34c00",
  yellow: "#7a6000",
  green: "#2b6e2f",
  blue: "#1d5bb8",
  purple: "#7a3a9e",
  teal: "#00695f",
  pink: "#a8306c",
};

const fontFamily = () => getComputedStyle(document.documentElement).getPropertyValue("--font-body").trim() || "Georgia, serif";

// How many columns for n jobs, so the boxes stay wide and readable.
const columnsFor = (n) => (n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : n <= 12 ? 4 : 5);

// Break text into lines no wider than width.
function wrap(ctx, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// The biggest font size (from max down to min) at which the lines fit.
// lines(size) returns the lines to draw at that size.
function fit(ctx, { max, min, weight = "", width, height, lines, lineHeight = 1.15 }) {
  const family = fontFamily();
  for (let size = max; size > min; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    const ls = lines(size);
    if (ls.length * size * lineHeight <= height && ls.every((l) => ctx.measureText(l).width <= width)) return { size, lines: ls };
  }
  ctx.font = `${weight} ${min}px ${family}`;
  const ls = lines(min);
  return { size: min, lines: ls.slice(0, Math.max(1, Math.floor(height / (min * lineHeight)))) };
}

const INNER = 40; // space inside each box
const LINE = 1.15;

// Who does a job, as lines at a size: one name per line, or (wrap) run on
// with commas, breaking only between names so a name is never split.
const nameLines = (ctx, row, width, wrapIt) => {
  const names = row.students.map((s) => s.name);
  if (!wrapIt) return names;
  const lines = [];
  names.forEach((name, i) => {
    const piece = i < names.length - 1 ? `${name},` : name;
    const last = lines.length - 1;
    if (last >= 0 && ctx.measureText(`${lines[last]} ${piece}`).width <= width) lines[last] += ` ${piece}`;
    else lines.push(piece);
  });
  return lines;
};

// One size for every job name and one for every list of students, so the
// boxes read evenly: the biggest that fits in all of them.
function sizesFor(ctx, rows, w, h) {
  const tw = w - INNER * 2;
  const family = fontFamily();
  const titleSize = Math.min(...rows.map((r) => fit(ctx, { max: 72, min: 28, weight: "bold", width: tw, height: h * 0.32, lines: () => wrap(ctx, r.job.name, tw) }).size));
  // Every box saves room for the longest job name, so the rules, names
  // and seat dots sit at the same height in every box and line up.
  ctx.font = `bold ${titleSize}px ${family}`;
  const titleLines = Math.max(...rows.map((r) => wrap(ctx, r.job.name, tw).length));
  const space = h - INNER * 2 - titleLines * titleSize * LINE - 44;
  const room = () => space;
  // Run the names on (comma, wrapped) only if one per line won't fit.
  const people = rows.filter((r) => !r.job.perTable && r.students.length);
  const best = (wrapIt) => Math.min(88, ...people.map((r) => fit(ctx, { max: 88, min: 24, width: tw, height: room(r), lines: () => nameLines(ctx, r, tw, wrapIt) }).size));
  let wrapIt = false;
  let whoSize = best(false);
  if (whoSize < 36) {
    wrapIt = true;
    whoSize = best(true);
  }
  return { titleSize, whoSize, wrapIt, room };
}

// One job's box: name on top, a rule, then who does it.
function drawJob(ctx, row, seats, x, y, w, h, { titleSize, whoSize, wrapIt, room }) {
  const family = fontFamily();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

  const tx = x + INNER;
  const tw = w - INNER * 2;
  ctx.fillStyle = INK;
  ctx.textBaseline = "top";
  ctx.font = `bold ${titleSize}px ${family}`;
  let ty = y + INNER;
  for (const l of wrap(ctx, row.job.name, tw)) {
    ctx.fillText(l, tx, ty);
    ty += titleSize * LINE;
  }
  ty = y + h - INNER - room() - 44 + 14;
  ctx.fillRect(tx, ty, tw, 2);
  ty += 30;
  const space = room(row);

  if (row.job.perTable) {
    if (row.seat === null || row.seat === undefined) return drawNobody(ctx, tx, ty, space);
    const seat = seatInfo(row.seat, seats);
    // A big dot (colored seats) or a numbered circle, then the seat's name.
    const d = Math.max(60, Math.min(space, tw * 0.32, 180));
    const cx = tx + d / 2;
    const cy = ty + d / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
    if (seat.color) {
      ctx.fillStyle = SEAT_INK[seat.color] ?? INK;
      ctx.fill();
    } else {
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `bold ${Math.round(d * 0.55)}px ${family}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String((row.seat % seats.count) + 1), cx, cy + d * 0.03);
      ctx.textAlign = "left";
    }
    const lx = tx + d + 32;
    const lw = tw - d - 32;
    const name = fit(ctx, { max: Math.max(whoSize, 56), min: 24, weight: "bold", width: lw, height: d * 0.62, lines: () => [seat.group] });
    const noteSize = Math.max(20, Math.round(name.size * 0.45));
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK;
    ctx.font = `bold ${name.size}px ${family}`;
    const base = cy + (name.size * 0.8 - noteSize * 1.3) / 2;
    ctx.fillText(name.lines[0], lx, base);
    ctx.fillStyle = MUTED;
    ctx.font = `${noteSize}px ${family}`;
    ctx.fillText("at each table", lx, base + noteSize * 1.4);
    ctx.textBaseline = "top";
    return;
  }

  if (!row.students.length) return drawNobody(ctx, tx, ty, space);
  ctx.fillStyle = INK;
  ctx.font = `${whoSize}px ${family}`;
  const lines = nameLines(ctx, row, tw, wrapIt).slice(0, Math.max(1, Math.floor(space / (whoSize * LINE))));
  for (const l of lines) {
    ctx.fillText(l, tx, ty);
    ty += whoSize * LINE;
  }
}

function drawNobody(ctx, x, y, room) {
  ctx.fillStyle = MUTED;
  ctx.font = `${Math.min(72, room * 0.6)}px ${fontFamily()}`;
  ctx.fillText("—", x, y);
}

// Student jobs first, then the table jobs together, each in its usual order.
const inOrder = (c) => [...c.jobs.filter((r) => !r.job.perTable), ...c.jobs.filter((r) => r.job.perTable)];

// Draw the picture for one class day (from data/itinerary.js classDay).
export function drawJobsImage(c, date) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const family = fontFamily();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  // Heading: "Jobs" big on the left; the class and the day on the right.
  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  ctx.font = `bold 120px ${family}`;
  ctx.fillText("Jobs", PAD, PAD + 100);
  const titleEnd = PAD + ctx.measureText("Jobs").width + 60;
  ctx.textAlign = "right";
  const name = c.klass ? classLabel(c.klass) : "";
  const side = fit(ctx, { max: 60, min: 28, weight: "bold", width: W - PAD - titleEnd, height: 70, lines: () => [name] });
  ctx.font = `bold ${side.size}px ${family}`;
  ctx.fillText(side.lines[0] ?? "", W - PAD, PAD + 44);
  ctx.fillStyle = MUTED;
  ctx.font = `40px ${family}`;
  ctx.fillText(formatWithWeekday(date), W - PAD, PAD + 100);
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.fillRect(PAD, PAD + 136, W - PAD * 2, 4);

  // The jobs, in a grid of boxes.
  const top = PAD + 190;
  const gap = 36;
  const jobs = inOrder(c);
  const n = jobs.length;
  const cols = columnsFor(n);
  const rows = Math.ceil(n / cols);
  const bw = (W - PAD * 2 - gap * (cols - 1)) / cols;
  const bh = (H - PAD - top - gap * (rows - 1)) / rows;
  const sizes = sizesFor(ctx, jobs, bw, bh);
  jobs.forEach((row, i) => {
    const x = PAD + (i % cols) * (bw + gap);
    const y = top + Math.floor(i / cols) * (bh + gap);
    drawJob(ctx, row, c.seats, x, y, bw, bh, sizes);
  });
  return canvas;
}

// Words for screen readers and the preview's alt text.
export function jobsImageText(c, date) {
  const name = c.klass ? classLabel(c.klass) : "A deleted class";
  const jobs = inOrder(c).map((r) => {
    const who = r.job.perTable ? (r.seat === null || r.seat === undefined ? "nobody" : `${seatInfo(r.seat, c.seats).group} at each table`) : r.students.map((s) => s.name).join(", ") || "nobody";
    return `${r.job.name}: ${who}`;
  });
  return `Jobs for ${name}, ${formatWithWeekday(date)}. ${jobs.join(". ")}.`;
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
const fileName = (c, date) => `Jobs ${c.klass ? classLabel(c.klass) : "class"} ${date}`.replace(/[\\/:*?"<>|]+/g, "-").trim() + ".png";

// The dialog: pick a class, see the picture, Copy image or Save image.
// classDays: the day's classes that have jobs (at least one).
export function openJobsImage(date, classDays) {
  let current = classDays[0];
  let canvas = null;
  let blob = null;
  const preview = h("div", { class: "jobs-image-preview" });
  const status = h("p", { class: "muted small", role: "status" });
  const canCopy = typeof ClipboardItem !== "undefined" && navigator.clipboard?.write;

  async function draw() {
    canvas = drawJobsImage(current, date);
    blob = null;
    const img = h("img", { src: canvas.toDataURL("image/png"), alt: jobsImageText(current, date), width: 640, height: 360 });
    fill(preview, img);
    status.textContent = "";
    blob = await toBlob(canvas);
  }

  const menu =
    classDays.length > 1
      ? h(
          "label",
          { class: "field" },
          h("span", { class: "label" }, "Class"),
          h(
            "select",
            {
              onchange: (e) => {
                current = classDays[Number(e.target.value)];
                draw();
              },
            },
            classDays.map((c, i) => h("option", { value: String(i) }, c.klass ? classLabel(c.klass) : "A deleted class")),
          ),
        )
      : null;

  const close = h("button", { type: "button" }, "Close");
  const copy = canCopy ? h("button", { type: "button" }, "Copy image") : null;
  const save = h("button", { type: "button", class: "button-strong" }, "Save image");
  const dialog = h(
    "dialog",
    { class: "jobs-image-dialog", "aria-labelledby": "jobs-image-title" },
    h("h2", { id: "jobs-image-title" }, "Jobs picture for slides"),
    h("p", {}, "A wide picture (16:9) of the class’s jobs for the day. Copy it and paste it into a slide, or save it as a PNG file."),
    menu,
    preview,
    status,
    h("div", { class: "dialog-actions" }, close, copy, save),
  );

  close.addEventListener("click", () => dialog.close());
  copy?.addEventListener("click", async () => {
    try {
      // Safari wants the write to start right away, with the picture still coming.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob ? Promise.resolve(blob) : toBlob(canvas) })]);
      status.textContent = "Copied. Paste it into your slide.";
    } catch {
      status.textContent = "This browser didn’t allow copying the picture. Use Save image instead.";
    }
  });
  save.addEventListener("click", async () => {
    const file = blob ?? (await toBlob(canvas));
    const url = URL.createObjectURL(file);
    const a = h("a", { href: url, download: fileName(current, date) });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Saved ${fileName(current, date)} to your downloads.`;
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  draw();
  dialog.showModal();
  (copy ?? save).focus();
}
