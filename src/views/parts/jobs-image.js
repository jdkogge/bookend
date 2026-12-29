// Schedule → Day → Print… → Slides → Jobs: draws one class's jobs for the
// day as a big, plain 16:9 picture (1920×1080 PNG) to copy or save and put
// on a slide. Drawn on a canvas, in the handouts font, always light (like
// printing), with thin black boxes and the seat colors. The other slides
// (views/parts/slides.js) share the heading and helpers here.

import { formatWithWeekday } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { seatInfo, inShowOrder } from "../../data/jobs.js";

export const W = 1920;
export const H = 1080;
export const PAD = 90;

// The light theme's colors (theme.css :root). The picture is always light,
// even in dark mode, so these are copied here rather than read from the page.
export const INK = "#1a1a1a";
export const MUTED = "#595752";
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

// The font for slides: one picked in the Slides box (setSlideFont), else
// the handouts font from Setup → Appearance.
let slideFont = "";
export const setSlideFont = (family) => (slideFont = family || "");
export const fontFamily = () => slideFont || getComputedStyle(document.documentElement).getPropertyValue("--font-handouts").trim() || "Georgia, serif";

// How many columns for n jobs, so the boxes stay wide and readable.
const columnsFor = (n) => (n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : n <= 12 ? 4 : 5);

// Break text into lines no wider than width.
export function wrap(ctx, text, width) {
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
export function fit(ctx, { max, min, weight = "", width, height, lines, lineHeight = 1.15 }) {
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
  const names = row.students.map((s) => s.short ?? s.name);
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

// Student jobs first, then the table jobs together in seat order (see
// inShowOrder in data/jobs.js).
const inOrder = (c) => inShowOrder(c.jobs);

// A blank slide with the heading: the title big on the left, the class
// and the day on the right, and a rule. Returns { canvas, ctx, top }, top
// being where the slide's content starts.
// c and date: null for a slide that isn't about one class's day.
// sub: the title in another language, small under it (or null).
export function startSlide(title, c, date, sub = null) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const family = fontFamily();
  // No background: the picture is see-through, so only the text and
  // lines land on the slide it's pasted into.

  ctx.fillStyle = INK;
  ctx.textBaseline = "alphabetic";
  const big = fit(ctx, { max: sub ? 76 : 120, min: sub ? 40 : 64, weight: "bold", width: W * 0.58, height: 140, lines: () => [title] });
  ctx.font = `bold ${big.size}px ${family}`;
  ctx.fillText(title, PAD, PAD + (sub ? 56 : 100));
  let titleWidth = ctx.measureText(title).width;
  if (sub) {
    const small = fit(ctx, { max: 48, min: 28, width: W * 0.58, height: 60, lines: () => [sub] });
    ctx.font = `${small.size}px ${family}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(sub, PAD, PAD + 114);
    ctx.fillStyle = INK;
    titleWidth = Math.max(titleWidth, ctx.measureText(sub).width);
  }
  const titleEnd = PAD + titleWidth + 60;
  ctx.textAlign = "right";
  const name = c?.klass ? classLabel(c.klass) : "";
  const side = fit(ctx, { max: 60, min: 28, weight: "bold", width: W - PAD - titleEnd, height: 70, lines: () => [name] });
  ctx.font = `bold ${side.size}px ${family}`;
  ctx.fillText(side.lines[0] ?? "", W - PAD, PAD + 44);
  ctx.fillStyle = MUTED;
  ctx.font = `40px ${family}`;
  if (date) ctx.fillText(formatWithWeekday(date), W - PAD, PAD + 100);
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.fillRect(PAD, PAD + 136, W - PAD * 2, 4);
  return { canvas, ctx, top: PAD + 190 };
}

// Draw the picture for one class day (from data/itinerary.js classDay).
export function drawJobsImage(c, date) {
  const { canvas, ctx, top } = startSlide("Jobs", c, date);

  // The jobs, in a grid of boxes.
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
    const who = r.job.perTable ? (r.seat === null || r.seat === undefined ? "nobody" : `${seatInfo(r.seat, c.seats).group} at each table`) : r.students.map((s) => s.short ?? s.name).join(", ") || "nobody";
    return `${r.job.name}: ${who}`;
  });
  return `Jobs for ${name}, ${formatWithWeekday(date)}. ${jobs.join(". ")}.`;
}
