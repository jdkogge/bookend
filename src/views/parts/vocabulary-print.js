// Vocabulary → Print or slide…: a word wall to print (1, 2 or 4 words on a
// sideways page, with dashed lines to cut along) or slides (16:9 pictures
// to copy or save, like Teach's). The preview is what comes out.
// Choices are remembered (setting "vocabularyPrint").

import { h, fill } from "../../ui/dom.js";
import { getSetting, setSetting } from "../../data/db.js";
import { writtenWords } from "../../data/vocabulary.js";
import { vocabularyRows } from "../../data/translations.js";
import { languageField, loadPrintLanguage, rememberPrintLanguage, below } from "./print-language.js";
import { W, H, PAD, INK, MUTED, fontFamily, setSlideFont, wrap, startSlide } from "./jobs-image.js";
import { SLIDE_FONTS, SMALLER, trLines, isRtl, slideCard, saveSlides } from "./slides.js";

const PAGE_SIZES = [1, 2, 4];
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// ── Word wall ──
function wallPages(words, { perPage, meanings, tr, urlOf }) {
  const pages = chunks(words, perPage).map((set) =>
    h(
      "section",
      { class: `wall-page wall-${perPage}` },
      set.map((w) =>
        h(
          "div",
          { class: "wall-card" },
          h(
            "div",
            { class: "wall-inside" },
            w.image ? h("img", { src: urlOf(w.image), alt: "" }) : null,
            h("p", { class: "wall-word" }, w.word.trim(), below(tr, tr.of(w, "word"))),
            meanings && w.meaning.trim() ? h("p", { class: "wall-meaning" }, w.meaning.trim(), below(tr, tr.of(w, "meaning"))) : null,
          ),
        ),
      ),
    ),
  );
  // The largest type at which every card fits: the same on all of them, so
  // the wall reads evenly. Measured off screen at the printed size.
  const box = h("div", { class: "goals-measure", "aria-hidden": "true" }, pages);
  document.body.append(box);
  const cards = [...box.querySelectorAll(".wall-card")];
  const fits = (pt) => {
    for (const p of pages) p.style.fontSize = `${pt}pt`;
    return cards.every((c) => c.firstChild.offsetHeight <= c.clientHeight && c.firstChild.scrollWidth <= c.firstChild.clientWidth);
  };
  let low = 12;
  let high = 130;
  while (high - low > 0.5) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  for (const p of pages) p.style.fontSize = `${Math.floor(low * 0.97)}pt`;
  box.remove();
  return pages;
}

async function printPages(pages) {
  const sheet = h("div", { class: "print-area wall-print" }, pages);
  const pageSize = h("style", {}, "@page { size: letter landscape; margin: 0.4in; }");
  document.head.append(pageSize);
  document.body.append(sheet);
  // Pictures must be ready before the print box takes its picture of the page.
  await Promise.all([...sheet.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  document.body.classList.add("printing");
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      document.body.classList.remove("printing");
      sheet.remove();
      pageSize.remove();
      window.removeEventListener("afterprint", done);
      resolve();
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000); // in case afterprint doesn't fire
  });
}

// ── Slides ──
const LINE = 1.25;
const SMALLEST = 40; // px on a 1920-wide slide: still easy to read from the back

// A slide's rows at a type size: picture, word, meaning, side by side. A
// word alone on its slide gets a big picture, with the meaning under the
// word. fits: the longest word has room (one word can't wrap).
function rowsAt(ctx, words, size, { meanings, tr }) {
  const pictures = words.some((w) => w.image);
  const family = fontFamily();
  const width = W - PAD * 2;
  const alone = words.length === 1;
  const picW = !pictures ? 0 : alone ? 700 : words.length === 2 ? 420 : size * 4;
  const picH = picW * 0.75;
  const room = width - (pictures ? picW + size : 0);
  const showMeaning = meanings && words.some((w) => w.meaning.trim());
  ctx.font = `bold ${size}px ${family}`;
  const widest = (texts) => Math.max(0, ...texts.map((t) => ctx.measureText(t).width));
  const longestWord = widest(words.flatMap((w) => w.word.trim().split(/\s+/)));
  const beside = showMeaning && !alone;
  // As wide as the words need, up to 38% of the room (more for one long word).
  const wordW = beside ? Math.min(widest(words.map((w) => w.word.trim())), Math.max(room * 0.38, longestWord)) : room;
  const meaningW = beside ? room - wordW - size : showMeaning ? room : 0;
  const fits = longestWord <= (beside ? room * 0.5 : room);
  const rows = words.map((w) => {
    ctx.font = `bold ${size}px ${family}`;
    const word = wrap(ctx, w.word, wordW);
    ctx.font = `${size}px ${family}`;
    const meaning = showMeaning ? wrap(ctx, w.meaning, meaningW) : [];
    ctx.font = `${size * SMALLER}px ${family}`;
    const wordTr = trLines(ctx, tr.of(w, "word") ?? "", wordW, tr.code ?? "").filter(Boolean);
    const meaningTr = showMeaning ? trLines(ctx, tr.of(w, "meaning") ?? "", meaningW, tr.code ?? "").filter(Boolean) : [];
    const tall = (lines, small) => (lines.length + small.length * SMALLER) * size * LINE;
    return { w, word, wordTr, meaning, meaningTr, below: beside ? 0 : tall(word, wordTr) + size * 0.4, height: Math.max(beside ? Math.max(tall(word, wordTr), tall(meaning, meaningTr)) : tall(word, wordTr) + (meaning.length ? size * 0.4 + tall(meaning, meaningTr) : 0), w.image ? picH : 0) };
  });
  const gap = size * 0.8;
  const total = rows.reduce((n, r) => n + r.height, 0) + gap * (rows.length - 1);
  return { size, rows, gap, total, fits, picH, wordX: PAD + (pictures ? picW + size : 0), wordW, meaningX: W - PAD - meaningW, meaningW, picW };
}

// Shares the words out evenly: at most 6 on a slide, fewer when they'd be
// too small to read. Answers { size, sets }, one type size for all of them.
function planSlides(ctx, words, options, height) {
  let plan = null;
  for (let most = 6; most >= 1; most--) {
    const count = Math.ceil(words.length / most);
    const sets = chunks(words, Math.ceil(words.length / count));
    let size = 84;
    const allFit = () => sets.every((set) => {
      const lay = rowsAt(ctx, set, size, options);
      return lay.fits && lay.total <= height;
    });
    while (size > 24 && !allFit()) size -= 2;
    plan = { size, sets };
    if (size >= SMALLEST) break;
  }
  return plan;
}

function drawSlide(words, size, options, bitmaps) {
  const { tr } = options;
  const { canvas, ctx, top } = startSlide("Vocabulary", null, null, tr.word("Vocabulary"));
  const family = fontFamily();
  const lay = rowsAt(ctx, words, size, options);
  ctx.textBaseline = "top";
  let y = top;
  lay.rows.forEach((r, i) => {
    if (i) {
      ctx.fillStyle = "#c8c5bd";
      ctx.fillRect(PAD, y - lay.gap / 2 - 1, W - PAD * 2, 2);
    }
    const picture = r.w.image && bitmaps.get(r.w.image.id);
    if (picture) {
      const scale = Math.min(lay.picW / picture.width, lay.picH / picture.height);
      ctx.drawImage(picture, PAD + (lay.picW - picture.width * scale) / 2, y, picture.width * scale, picture.height * scale);
    }
    const column = (x, y, width, lines, small, weight) => {
      ctx.fillStyle = INK;
      ctx.font = `${weight}${size}px ${family}`;
      lines.forEach((l, k) => ctx.fillText(l, x, y + k * size * LINE));
      if (!small.length) return;
      const rtl = isRtl(tr.code);
      ctx.save();
      ctx.fillStyle = MUTED;
      ctx.font = `${size * SMALLER}px ${family}`;
      ctx.direction = rtl ? "rtl" : "ltr";
      ctx.textAlign = rtl ? "right" : "left";
      small.forEach((l, k) => ctx.fillText(l, rtl ? x + width : x, y + lines.length * size * LINE + k * size * SMALLER * LINE));
      ctx.restore();
    };
    column(lay.wordX, y, lay.wordW, r.word, r.wordTr, "bold ");
    column(lay.meaningX, y + r.below, lay.meaningW, r.meaning, r.meaningTr, "");
    y += r.height + lay.gap;
  });
  return canvas;
}

async function makeSlides(words, { meanings, tr }) {
  const savedFont = await getSetting("slideFont", "");
  setSlideFont(SLIDE_FONTS.find((f) => f.id === savedFont)?.family);
  const bitmaps = new Map();
  for (const { image } of words) {
    if (image) bitmaps.set(image.id, await createImageBitmap(new Blob([image.bytes], { type: image.type })).catch(() => null));
  }
  const options = { meanings, tr };
  const { ctx, top } = startSlide("Vocabulary", null, null, tr.word("Vocabulary"));
  const { size, sets } = planSlides(ctx, words, options, H - PAD - top);
  const slides = sets.map((set, i) => ({
    title: sets.length > 1 ? `Vocabulary ${i + 1}` : "Vocabulary",
    canvas: drawSlide(set, size, options, bitmaps),
    alt: `Vocabulary slide. ${set.map((w) => [w.word.trim(), meanings && w.meaning.trim()].filter(Boolean).join(": ")).join(". ")}`,
  }));
  for (const b of bitmaps.values()) b?.close?.();
  return slides;
}

// ── The window ──
export async function openVocabularyPrint({ unit, name }) {
  const words = writtenWords(unit);
  const saved = { kind: "wall", perPage: 4, meanings: true, ...(await getSetting("vocabularyPrint", {})) };
  const language = await languageField(vocabularyRows(unit), "vocab-language");
  const option = (value, text, now) => h("option", { value: String(value), selected: value === now }, text);
  const kind = h("select", { id: "vocab-kind" }, option("wall", "Word wall (print)", saved.kind), option("slides", "Slides", saved.kind));
  const perPage = h("select", { id: "vocab-per-page" }, PAGE_SIZES.map((n) => option(n, String(n), saved.perPage)));
  const perPageRow = h("div", { class: "form-row" }, h("label", { for: "vocab-per-page" }, "Words on a page"), perPage);
  const meanings = h("input", { type: "checkbox", checked: saved.meanings });
  const ticks = words.map((w) => ({ w, box: h("input", { type: "checkbox", checked: true }) }));
  const preview = h("div", { class: "vocab-preview", tabindex: "0", role: "region", "aria-label": "Preview" });
  const status = h("span", { class: "muted small", role: "status" });
  const go = h("button", { type: "button", class: "button-strong" });
  const urls = new Map();
  const urlOf = (image) => {
    if (!urls.has(image.id)) urls.set(image.id, URL.createObjectURL(new Blob([image.bytes], { type: image.type })));
    return urls.get(image.id);
  };
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const fileName = (s) => `${s.title} ${name}`.replace(/[\\/:*?"<>|]+/g, "-").trim() + ".png";
  const chosen = () => ({ kind: kind.value, perPage: Number(perPage.value), meanings: meanings.checked });

  let run = 0; // only the newest preview is shown
  let made = null; // { pages } or { slides }
  async function draw() {
    const mine = ++run;
    const now = chosen();
    const tr = await loadPrintLanguage(language?.value());
    const picked = ticks.filter((t) => t.box.checked).map((t) => t.w);
    const isWall = now.kind === "wall";
    const next = !picked.length ? null : isWall ? { pages: wallPages(picked, { ...now, tr, urlOf }) } : { slides: await makeSlides(picked, { ...now, tr }) };
    if (mine !== run) return;
    made = next;
    perPageRow.hidden = !isWall;
    preview.classList.toggle("is-slides", !isWall);
    go.disabled = !made;
    go.textContent = isWall ? "Print" : made?.slides.length > 1 ? "Save all" : "Save";
    status.textContent = !made ? "Tick at least one word." : isWall ? count(made.pages.length, "page") : count(made.slides.length, "slide");
    fill(
      preview,
      !made ? null : isWall ? made.pages.map((p) => h("div", { class: "vocab-paper" }, h("div", { class: "vocab-paper-inside" }, p.cloneNode(true)))) : made.slides.map((s) => slideCard(s, { fileName: fileName(s), status })),
    );
  }

  go.addEventListener("click", async () => {
    setSetting("vocabularyPrint", chosen());
    if (language) rememberPrintLanguage(language.value());
    if (!made) return;
    if (made.slides) return saveSlides(made.slides, fileName, status);
    await printPages(made.pages.map((p) => p.cloneNode(true)));
  });
  const choices = h(
    "div",
    { class: "vocab-choices" },
    h("div", { class: "form-row" }, h("label", { for: "vocab-kind" }, "Make"), kind),
    perPageRow,
    language?.element,
    h("label", {}, meanings, " Show what they mean"),
    h("fieldset", {}, h("legend", { class: "label" }, "Words"), ticks.map((t) => h("label", {}, t.box, " ", t.w.word.trim()))),
  );
  choices.addEventListener("change", draw);
  const dialog = h(
    "dialog",
    { class: "folder-window vocab-print-window", "aria-labelledby": "vocab-print-title" },
    h("div", { class: "folder-window-head" }, h("h2", { id: "vocab-print-title" }, "Print or slide ", h("span", { class: "muted" }, `Vocabulary · ${name}`))),
    h("div", { class: "folder-window-body" }, choices, preview),
    h("div", { class: "folder-window-foot" }, status, h("span", { class: "goals-dt-buttons" }, h("button", { type: "button", onclick: () => dialog.close() }, "Close"), go)),
  );
  await draw();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      run++;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      dialog.remove();
      resolve();
    });
    document.body.append(dialog);
    dialog.showModal();
    kind.focus();
  });
}
