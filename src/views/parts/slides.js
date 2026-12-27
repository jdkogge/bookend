// Teach → Print… → Slides: plain 16:9 pictures (1920×1080 PNG)
// of one class's day, to copy or save and put in a slide deck. Which
// slides is up to the teacher: Agenda (the Teach script's sections), Do-now, Jobs (drawn in jobs-image.js),
// Standards, Objectives, Learning targets, The week ahead, and Exit ticket. Always light, like
// printing, with the same heading on every slide. Nothing private (check-
// ins, notes) is ever on a slide.

import { h, fill } from "../../ui/dom.js";
import { words } from "../../data/target-words.js";
import { formatWithWeekday } from "../../data/dates.js";
import { classLabel } from "../../data/classes.js";
import { typeLabel, unitName } from "../../data/classwork.js";
import { slideContent } from "../../data/itinerary.js";
import { getSetting, setSetting } from "../../data/db.js";
import { ENGLISH_ONLY } from "./print-language.js";
import { W, H, PAD, INK, MUTED, fontFamily, setSlideFont, wrap, startSlide, drawJobsImage, jobsImageText } from "./jobs-image.js";

// The slides, in the order they're made.
export const SLIDES = [
  { id: "agenda", label: "Agenda" },
  { id: "do-now", label: "Do-now" },
  { id: "jobs", label: "Jobs" },
  { id: "standards", label: "Standards" },
  { id: "objectives", label: "Objectives" },
  { id: "targets", get label() { return words().Many; } },
  { id: "week", label: "The week ahead" },
  { id: "exit-ticket", label: "Exit ticket" },
];

// Fonts for slides, chosen in the Slides box (setting "slideFont"). Each
// is on both Macs and Windows computers, so a slide looks the same on
// either; "" is the app's own font (Setup → Appearance).
export const SLIDE_FONTS = [
  { id: "", label: "Same as the app" },
  { id: "arial", label: "Arial", family: "Arial, Helvetica, sans-serif" },
  { id: "verdana", label: "Verdana", family: "Verdana, Geneva, sans-serif" },
  { id: "trebuchet", label: "Trebuchet MS", family: "\"Trebuchet MS\", sans-serif" },
  { id: "georgia", label: "Georgia", family: "Georgia, serif" },
  { id: "times", label: "Times New Roman", family: "\"Times New Roman\", Times, serif" },
  { id: "comic", label: "Comic Sans MS", family: "\"Comic Sans MS\", \"Comic Sans\", cursive" },
];

const RULE = "#c8c5bd"; // a light gray between rows
const LINE = 1.25;

// Lines for a row's text: a string wraps; a list puts each piece on its
// own line (wrapping long ones).
const textLines = (ctx, text, width) => (Array.isArray(text) ? text.flatMap((t) => wrap(ctx, t, width)) : wrap(ctx, text, width));

// A translation's lines. Chinese, Japanese, Thai and Burmese are written
// without spaces, so the browser finds the words to break between.
export function trLines(ctx, text, width, code) {
  if (Array.isArray(text)) return text.flatMap((t) => trLines(ctx, t, width, code));
  if (!/^(zh|ja|th|my)/.test(code) || !Intl.Segmenter) return wrap(ctx, text, width);
  const lines = [""];
  for (const { segment, isWordLike } of new Intl.Segmenter(code, { granularity: "word" }).segment(text)) {
    const last = lines.length - 1;
    // Punctuation stays with the word before it.
    if (isWordLike && lines[last] && ctx.measureText(lines[last] + segment).width > width) lines.push(segment);
    else lines[last] += segment;
  }
  return lines;
}
export const isRtl = (code) => /^(ar|fa|ur|ps)/.test(code ?? "");
export const SMALLER = 0.75; // a translation's size next to the English above it

// Lay out rows of { lead, text, tr } at a size: the leads (bold) in a column
// on the left, the text beside them, its translation (tr) under it. null if they don't fit the height.
function layout(ctx, rows, width, height, size, family, code) {
  const hasLead = rows.some((r) => r.lead);
  ctx.font = `bold ${size}px ${family}`;
  const leadW = hasLead ? Math.min(width * 0.38, Math.max(...rows.map((r) => ctx.measureText(r.lead ?? "").width)) + size * 1.2) : 0;
  const textW = width - leadW;
  const gap = size * 0.9;
  let total = 0;
  const placed = rows.map((r) => {
    ctx.font = `bold ${size}px ${family}`;
    const lead = r.lead ? wrap(ctx, r.lead, leadW - size * 0.8) : [];
    ctx.font = `${size}px ${family}`;
    const text = textLines(ctx, r.text, textW);
    ctx.font = `${size * SMALLER}px ${family}`;
    const tr = r.tr?.length ? trLines(ctx, r.tr, textW, code) : [];
    const height = Math.max(Math.max(lead.length, 1) * size, text.length * size + tr.length * size * SMALLER) * LINE;
    total += height;
    return { lead, text, tr, height };
  });
  total += gap * (rows.length - 1);
  return { placed, leadW, gap, total, fits: total <= height };
}

// A slide of rows: the biggest type (72 down to 24px) at which they all
// fit; at the smallest, whatever doesn't fit is left off with "…".
function drawRows(title, c, date, rows, tr) {
  const { canvas, ctx, top } = startSlide(title, c, date, tr.word(title));
  const family = fontFamily();
  const width = W - PAD * 2;
  const height = H - PAD - top;
  let size = 72;
  let lay = layout(ctx, rows, width, height, size, family, tr.code);
  while (!lay.fits && size > 24) {
    size -= 2;
    lay = layout(ctx, rows, width, height, size, family, tr.code);
  }
  ctx.textBaseline = "top";
  let y = top;
  lay.placed.forEach((p, i) => {
    const rowH = p.height;
    if (y + rowH > top + height + 1) {
      if (y + size * LINE <= top + height) {
        ctx.fillStyle = MUTED;
        ctx.font = `${size}px ${family}`;
        ctx.fillText("…", PAD, y);
      }
      y = Infinity;
      return;
    }
    if (i) {
      ctx.fillStyle = RULE;
      ctx.fillRect(PAD, y - lay.gap / 2 - 1, width, 2);
    }
    ctx.fillStyle = INK;
    ctx.font = `bold ${size}px ${family}`;
    p.lead.forEach((l, k) => ctx.fillText(l, PAD, y + k * size * LINE));
    ctx.font = `${size}px ${family}`;
    p.text.forEach((l, k) => ctx.fillText(l, PAD + lay.leadW, y + k * size * LINE));
    if (p.tr.length) {
      const rtl = isRtl(tr.code);
      ctx.save();
      ctx.fillStyle = MUTED;
      ctx.font = `${size * SMALLER}px ${family}`;
      ctx.direction = rtl ? "rtl" : "ltr";
      ctx.textAlign = rtl ? "right" : "left";
      const from = y + p.text.length * size * LINE;
      p.tr.forEach((l, k) => ctx.fillText(l, rtl ? PAD + width : PAD + lay.leadW, from + k * size * SMALLER * LINE));
      ctx.restore();
    }
    y += rowH + lay.gap;
  });
  return canvas;
}

// How a piece of classwork reads on the week ahead: "Exit ticket: What is slip?"
function workLine(w) {
  const name = w.item.title?.trim() || w.item.prompt?.trim();
  return name ? `${typeLabel(w.item.type)}: ${name}` : typeLabel(w.item.type);
}

// The same in the other language; null unless its own words are translated.
function workLineIn(tr, w) {
  const name = tr.of(w.item, w.item.title?.trim() ? "title" : "prompt");
  return name && [tr.word(typeLabel(w.item.type)), name].filter(Boolean).join(": ");
}

// The rows for each kind of slide, or [] when there's nothing to show.
// week: [{ date, day }] the class's meetings in the week ahead (day from
// data/itinerary.js classDay).
// agenda: [{ time, title, min }] the class's Teach script, in order.
function rowsFor(kind, c, extras, week, agenda, tr) {
  if (kind === "agenda") return agenda.map((a) => ({ lead: a.time || null, text: `${a.title} · ${a.min} min` }));
  const content = slideContent(c, extras);
  if (kind === "standards") return content.standards.map((s) => ({ lead: s.code, text: s.text }));
  if (kind === "targets") return content.targets.map((t) => ({ text: t.text.trim(), tr: tr.of(t, "text") }));
  if (kind === "objectives") {
    const several = new Set(content.objectives.map((o) => o.unit.id)).size > 1;
    return content.objectives.map((o) => ({ lead: several ? unitName(o.unit) : null, text: o.objective.text.trim(), tr: tr.of(o.objective, "text") }));
  }
  if (kind === "do-now" || kind === "exit-ticket") {
    // The question, as big as fits; with several, each one's title in front.
    const work = c.work.filter((w) => w.item.type === kind);
    return work.map((w, i) => {
      const title = w.item.title?.trim();
      const question = w.item.prompt?.trim();
      return { lead: work.length > 1 ? title || String(i + 1) : null, text: question || title || "(No question written yet)", tr: tr.of(w.item, question ? "prompt" : "title") };
    });
  }
  if (kind === "week")
    return week.map(({ date, day }) => {
      const lines = [...(day.sub ? ["Sub day"] : []), ...day.work.map(workLine)];
      return { lead: formatWithWeekday(date), text: lines.length ? lines : "—", tr: day.work.map((w) => workLineIn(tr, w)).filter(Boolean) };
    });
  return [];
}

const EMPTY = {
  agenda: "No script for this class on this day. Write one on Teach.",
  "do-now": "No do-now for this class on this day.",
  "exit-ticket": "No exit ticket for this class on this day.",
  jobs: "No jobs for this class on this day.",
  standards: "No standards on this day’s classwork or folder.",
  objectives: "No folder objectives. Write them on the folder’s cover in Plans.",
  get targets() { return `No ${words().many} on this day’s classwork or folder.`; },
  week: "This class doesn’t meet in the week ahead.",
};

// One slide for one class: { kind, title, canvas, alt } or { kind, title, empty }.
export function makeSlide(kind, c, date, { extras, week = [], agenda = [], tr = ENGLISH_ONLY }) {
  const title = SLIDES.find((s) => s.id === kind).label;
  const name = c.klass ? classLabel(c.klass) : "A deleted class";
  if (kind === "jobs") return c.jobs.length ? { kind, title, canvas: drawJobsImage(c, date), alt: jobsImageText(c, date) } : { kind, title, empty: EMPTY.jobs };
  const rows = rowsFor(kind, c, extras, week, agenda, tr);
  if (!rows.length) return { kind, title, empty: EMPTY[kind] };
  const flat = (text) => (Array.isArray(text) ? text.join("; ") : text);
  const words = rows.map((r) => [r.lead, [flat(r.text), flat(r.tr)].filter(Boolean).join(" / ")].filter(Boolean).join(": "));
  return { kind, title, canvas: drawRows(title, c, date, rows, tr), alt: `${title} for ${name}, ${formatWithWeekday(date)}. ${words.join(". ")}.` };
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
const fileName = (title, c, date) => `${title} ${c.klass ? classLabel(c.klass) : "class"} ${date}`.replace(/[\\/:*?"<>|]+/g, "-").trim() + ".png";

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// One slide in a list: its preview with Copy and Save. s: { title, canvas,
// alt } (its blob is added). status: where messages go.
export function slideCard(s, { fileName, status }) {
  s.blob = toBlob(s.canvas);
  const canCopy = typeof ClipboardItem !== "undefined" && navigator.clipboard?.write;
  const copy = canCopy
    ? h(
        "button",
        {
          type: "button",
          class: "small-button",
          onclick: async () => {
            try {
              // Safari wants the write to start right away, with the picture still coming.
              await navigator.clipboard.write([new ClipboardItem({ "image/png": s.blob })]);
              status.textContent = `Copied the ${s.title.toLowerCase()} slide. Paste it into your deck.`;
            } catch {
              status.textContent = "This browser didn’t allow copying the picture. Use Save instead.";
            }
          },
        },
        "Copy",
      )
    : null;
  const save = h(
    "button",
    {
      type: "button",
      class: "small-button",
      onclick: async () => {
        download(await s.blob, fileName);
        status.textContent = `Saved ${fileName} to your downloads.`;
      },
    },
    "Save",
  );
  return h(
    "section",
    { class: "slide-card", "aria-label": s.title },
    h("h3", { class: "label" }, s.title),
    h("img", { src: s.canvas.toDataURL("image/png"), alt: s.alt, width: 640, height: 360 }),
    h("div", { class: "slide-actions" }, copy, save),
  );
}

// Save several slides from a list of cards. nameOf(slide): its file name.
export async function saveSlides(slides, nameOf, status) {
  for (const s of slides) {
    download(await s.blob, nameOf(s));
    await new Promise((r) => setTimeout(r, 300)); // browsers drop downloads that come too close together
  }
  status.textContent = `Saved ${slides.length} ${slides.length === 1 ? "slide" : "slides"} to your downloads.`;
}

// The dialog: pick a class, see its slides, copy or save each (or Save all).
// classDays: the day's classes (at least one). kinds: slide ids, in order.
// weekFor(c): the class's week ahead, [{ date, day }].
export async function openSlides(date, classDays, kinds, { extras, weekFor, agendaFor = () => [], tr = ENGLISH_ONLY }) {
  let current = classDays[0];
  const savedFont = await getSetting("slideFont", "");
  let font = SLIDE_FONTS.find((f) => f.id === savedFont) ?? SLIDE_FONTS[0];
  let slides = [];
  const list = h("div", { class: "slides-list" });
  const status = h("p", { class: "muted small", role: "status" });
  const ordered = SLIDES.map((s) => s.id).filter((id) => kinds.includes(id));

  function draw() {
    setSlideFont(font.family);
    slides = ordered.map((kind) => makeSlide(kind, current, date, { extras, week: weekFor(current), agenda: agendaFor(current), tr }));
    status.textContent = "";
    fill(
      list,
      slides.map((s) => {
        if (s.empty) return h("section", { class: "slide-card", "aria-label": s.title }, h("h3", { class: "label" }, s.title), h("p", { class: "muted small" }, s.empty));
        return slideCard(s, { fileName: fileName(s.title, current, date), status });
      }),
    );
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

  const fontMenu = h(
    "label",
    { class: "field" },
    h("span", { class: "label" }, "Font"),
    h(
      "select",
      {
        onchange: (e) => {
          font = SLIDE_FONTS[Number(e.target.value)];
          setSetting("slideFont", font.id);
          draw();
        },
      },
      SLIDE_FONTS.map((f, i) => h("option", { value: String(i), selected: f === font }, f.label)),
    ),
  );

  const close = h("button", { type: "button" }, "Close");
  const saveAll = h("button", { type: "button", class: "button-strong" }, "Save all");
  const dialog = h(
    "dialog",
    { class: "slides-dialog", "aria-labelledby": "slides-title" },
    h("h2", { id: "slides-title" }, "Slides"),
    h("p", {}, "Wide pictures (16:9) of the class’s day, with a see-through background so only the words and lines land on your slide. Copy one and paste it in, or save them as PNG files."),
    h("div", { class: "slides-menus" }, menu, fontMenu),
    list,
    status,
    h("div", { class: "dialog-actions" }, close, saveAll),
  );

  close.addEventListener("click", () => dialog.close());
  saveAll.addEventListener("click", async () => {
    const made = slides.filter((s) => s.canvas);
    if (!made.length) {
      status.textContent = "This class has nothing to put on these slides.";
      return;
    }
    await saveSlides(made, (s) => fileName(s.title, current, date), status);
  });
  dialog.addEventListener("close", () => {
    setSlideFont("");
    dialog.remove();
  });
  document.body.append(dialog);
  draw();
  dialog.showModal();
  (list.querySelector("button") ?? saveAll).focus();
}
