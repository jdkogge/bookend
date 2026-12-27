// The pages of a scan, Lightroom-style: a large view of one page on a
// neutral gray surround, with a film strip of all pages underneath.
//
//   ←/→            previous/next page (Shift extends the selection)
//   click          select a page; Shift-click a range; ⌘/Ctrl-click one more
//   Enter          name the page: type a student's name, pick from the
//                  suggestions, Enter again. The next page comes up, ready
//                  for the next name.
//   =              same student as the page before (for 2-page work)
//   R / Shift+R    rotate the selected pages right / left
//   H              hide (or show) the selected pages, e.g. blank backs
//   Z              zoom: whole page ↔ page width
//
// Grading keys (numbers, M, A, N) are handled by the Grades page; this
// view tells it which student the current page belongs to.
//
//   const pages = createPagesView({ onSave, onCurrentChange });
//   pages.show(scan, students)   // after loading or saving
//   pages.current()              // the page on screen (or null)

import { h, fill } from "../../ui/dom.js";
import { keyCaps } from "../../ui/dom.js";
import { keyFor } from "../../ui/keyboard.js";
import { pageKeysOn, setPageKeysOn } from "./guides.js";
import { announce, cantDo } from "../../ui/toolbar.js";
import { createSelection, modKey } from "../../ui/selection.js";
import { drawPage, thumbnail } from "../../ui/scan-render.js";
import { flagMark } from "../../ui/flag-mark.js";
import { fileBlob, reopenWithHandle, reopenWithFile, hasRememberedFile, pageLabel } from "../../data/scans.js";

const ZOOM_KEY = "scanZoom"; // remembered on this computer

// flagsFor(studentId): the student's flags, shown under their pages.
// showPage(page): false hides the page from the strip (the flag filter).
// barEnd: an element for the right end of the page line (the Full screen button).
export function createPagesView({ onSave, onCurrentChange, flagsFor = () => [], showPage = () => true, barEnd = null }) {
  let scan = null;
  let students = [];
  let showHidden = false;
  let zoom = localStorage.getItem(ZOOM_KEY) === "width" ? "width" : "fit";
  const blobs = new Map(); // fileId -> Blob or null (needs reopening)

  const visible = () => (scan ? scan.pages.filter((p) => (showHidden || !p.hidden) && showPage(p)) : []);
  const sel = createSelection({ order: () => visible().map((p) => p.id), onChange: () => changed() });
  const current = () => scan?.pages.find((p) => p.id === sel.focus) ?? null;
  const studentName = (id) => students.find((s) => s.id === id)?.name ?? null;
  const fileOf = (page) => scan.files.find((f) => f.id === page.fileId);
  // Which pages each student has, in order: studentId -> [page]
  const pagesByStudent = () => {
    const map = new Map();
    for (const p of scan?.pages ?? []) {
      if (!p.studentId || p.hidden) continue;
      if (!map.has(p.studentId)) map.set(p.studentId, []);
      map.get(p.studentId).push(p);
    }
    return map;
  };

  // ── Elements ─────────────────────────────

  const pageInfo = h("p", { class: "page-info small" });
  // A search box, and no "name" in its label or attributes: Safari offers
  // your Contacts on anything that looks like a name field (and ignores
  // autocomplete="off" for that), but never on search boxes.
  const nameInput = h("input", {
    type: "search",
    id: "page-student",
    class: "plain-search",
    autocomplete: "off",
    autocorrect: "off",
    autocapitalize: "off",
    spellcheck: "false",
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": "page-student-list",
    placeholder: "Type to find a student",
  });
  const suggestions = h("ul", { id: "page-student-list", role: "listbox", class: "name-suggestions", "aria-label": "Students", hidden: true });
  const nameArea = h(
    "div",
    { class: "page-name" },
    h("label", { for: "page-student", class: "label-inline" }, "Student ", keyCaps("Enter")),
    h("div", { class: "page-name-box" }, nameInput, suggestions),
  );
  const canvas = h("canvas", { class: "page-canvas", role: "img" });
  const stageNote = h("div", { class: "stage-note" });
  // Key hints for the page tools, in the gray space beside the page.
  // "Hide" is for now; "Don't show again" until turned back on in Setup → Guides.
  // When there's no room beside the page (wide pages, or zoomed to page
  // width), a one-line version shows under the film strip instead.
  const keysBrief = pageKeysOn() ? pageKeysLine() : null;
  const keyHints = pageKeysOn() ? pageKeyHints(() => keysBrief?.remove()) : null;
  // The question marker ("▸ 6"): in the margin beside the question being
  // graded, when Grades knows where it is (setMarker): printed from
  // Bookended, or placed by hand (setPlacing). Dragging it fixes the spot
  // (Grades keeps the fix for every student).
  const marker = h("span", { class: "page-marker num", "aria-hidden": "true", hidden: true, title: "Where this question is. Drag it if it’s off: the fix is kept for every student." });
  // While placing markers: what to do, at the top of the gray space.
  const placeNote = h("p", { class: "place-note small", hidden: true, role: "status" });
  const stage = h("div", { class: "loupe", tabindex: "-1" }, canvas, stageNote, keyHints, marker, placeNote);
  const strip = h("ul", { class: "film-strip", "aria-label": "Pages" });
  // The page line ("Page 2 of 7 · Ana", the student box). The page that
  // uses this view may move pageInfo and nameArea elsewhere (Grades puts
  // them in its header and under the film strip, and back here in full
  // screen); placeBar() puts them back.
  const pageBar = h("div", { class: "page-bar" });
  const placeBar = () => fill(pageBar, pageInfo, h("div", { class: "page-bar-end" }, nameArea, barEnd));
  placeBar();
  const element = h("div", { class: "pages-view" }, pageBar, stage, strip);

  // ── Showing ──────────────────────────────

  function show(nextScan, nextStudents) {
    const firstTime = scan?.id !== nextScan?.id;
    scan = nextScan;
    students = nextStudents;
    sel.prune();
    if (sel.focus === null || firstTime) {
      const first = visible().find((p) => !p.studentId) ?? visible()[0];
      sel.only(first?.id ?? null, { silent: true });
    }
    changed();
  }

  // Redraw everything after a change of page, selection, or data.
  function changed() {
    renderInfo();
    renderStrip();
    drawCurrent();
    onCurrentChange?.(current());
  }

  function renderInfo() {
    const page = current();
    const list = visible();
    if (!page) {
      fill(pageInfo, list.length ? "" : scan?.pages.some((p) => (showHidden || !p.hidden) && !showPage(p)) ? "No pages match the filter." : "All pages are hidden.");
      return;
    }
    const n = list.findIndex((p) => p.id === page.id) + 1;
    const who = studentName(page.studentId);
    const theirs = page.studentId ? pagesByStudent().get(page.studentId) ?? [] : [];
    fill(
      pageInfo,
      h("span", { class: "num" }, `Page ${n} of ${list.length}`),
      " · ",
      who ? h("strong", {}, who) : h("span", { class: "muted" }, "not named yet"),
      theirs.length > 1 ? h("span", { class: "muted" }, ` (page ${theirs.indexOf(page) + 1} of ${theirs.length})`) : null,
      page.hidden ? h("span", { class: "muted" }, " · hidden") : null,
      sel.size > 1 ? h("span", { class: "muted" }, ` · ${sel.size} selected`) : null,
    );
    canvas.setAttribute("aria-label", `${pageLabel(scan, page)}${who ? `, ${who}` : ""}`);
  }

  function renderStrip() {
    const byStudent = pagesByStudent();
    fill(
      strip,
      visible().map((page, i) => {
        const who = studentName(page.studentId);
        const img = h("img", { alt: "", class: "thumb-img" });
        const file = fileOf(page);
        loadBlob(file).then((blob) => {
          if (!blob) return;
          thumbnail({ blob, kind: file.kind, index: page.index, rotation: page.rotation }, file.id)
            .then((url) => (img.src = url))
            .catch(() => {});
        });
        const theirs = page.studentId ? byStudent.get(page.studentId) ?? [] : [];
        const flags = page.studentId ? flagsFor(page.studentId) : [];
        return h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: ["thumb", page.hidden ? "is-hidden" : "", who ? "" : "is-unnamed"].join(" ").trim(),
              "data-id": page.id,
              "aria-pressed": String(sel.has(page.id)),
              "aria-current": page.id === sel.focus ? "true" : null,
              "aria-label": `Page ${i + 1}: ${who ?? "not named"}${page.hidden ? ", hidden" : ""}${flags.length ? `, flagged: ${flags.map((f) => f.name).join(", ")}` : ""}`,
              onclick: (event) => {
                sel.click(page.id, event);
              },
            },
            h("span", { class: "thumb-frame" }, img),
            h("span", { class: "thumb-name" }, h("span", { class: "num" }, `${i + 1} `), who ? shortName(who) : "—", theirs.length > 1 ? ` ${theirs.indexOf(page) + 1}/${theirs.length}` : ""),
            flags.length ? h("span", { class: "thumb-flags" }, flags.map(flagMark)) : null,
          ),
        );
      }),
    );
    strip.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  const shortName = (name) => (name.length > 16 ? `${name.slice(0, 15)}…` : name);

  async function loadBlob(file) {
    if (!file) return null;
    if (!blobs.has(file.id) || blobs.get(file.id) === null) blobs.set(file.id, await fileBlob(file));
    return blobs.get(file.id);
  }

  let drawToken = 0;
  async function drawCurrent() {
    const page = current();
    const token = ++drawToken;
    fill(stageNote);
    stage.classList.toggle("is-zoomed", zoom === "width");
    if (!page) {
      canvas.hidden = true;
      return;
    }
    const file = fileOf(page);
    const blob = await loadBlob(file);
    if (token !== drawToken) return;
    if (!blob) {
      canvas.hidden = true;
      fill(stageNote, await reopenPrompt(file));
      return;
    }
    canvas.hidden = false;
    const pad = 16;
    const box = zoom === "width" ? { width: stage.clientWidth - pad * 2 } : { width: stage.clientWidth - pad * 2, height: stage.clientHeight - pad * 2 };
    if (box.width < 50) return;
    try {
      await drawPage(canvas, { blob, kind: file.kind, index: page.index, rotation: page.rotation }, box);
      fitHints();
      placeMarker();
    } catch (error) {
      if (token !== drawToken) return;
      console.warn("A page couldn’t be drawn:", error); // for troubleshooting
      canvas.hidden = true;
      fill(stageNote, h("p", {}, `This page couldn’t be shown (${pageLabel(scan, page)}).`));
    }
  }

  // ── The question marker ──
  // spec: { pageId, y (0 top of the paper, 1 bottom), label, onMove(y), scroll }
  let markerSpec = null;
  function setMarker(spec) {
    markerSpec = spec;
    placeMarker();
  }
  function placeMarker() {
    const page = current();
    const spec = markerSpec;
    // Only on the right page, drawn upright (a turned page has its margin elsewhere).
    const upright = !(((page?.rotation ?? 0) % 360 + 360) % 360);
    marker.hidden = !spec || !page || canvas.hidden || page.id !== spec.pageId || !upright;
    if (marker.hidden) return;
    marker.textContent = spec.label;
    const left = Math.max(2, canvas.offsetLeft - marker.offsetWidth - 4);
    marker.style.left = `${left}px`;
    marker.style.top = `${canvas.offsetTop + spec.y * canvas.offsetHeight}px`;
    if (spec.scroll && zoom === "width") {
      spec.scroll = false;
      marker.scrollIntoView({ block: "center" });
    }
  }
  // Placing a marker by hand (a test not printed from Bookended): a click
  // on the page calls onPlace(page, y). spec: { note, onPlace } or null.
  let placing = null;
  function setPlacing(spec) {
    placing = spec;
    stage.classList.toggle("is-placing", Boolean(spec));
    placeNote.hidden = !spec;
    fill(placeNote, spec?.note ?? null);
  }
  canvas.addEventListener("click", (event) => {
    const page = current();
    if (!placing || !page) return;
    const rect = canvas.getBoundingClientRect();
    placing.onPlace(page, Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)));
  });
  marker.addEventListener("pointerdown", (event) => {
    if (!markerSpec) return;
    event.preventDefault();
    marker.setPointerCapture(event.pointerId);
    marker.classList.add("is-dragging");
    const startY = event.clientY;
    const startTop = marker.offsetTop;
    const toY = (top) => Math.max(0, Math.min(1, (top - canvas.offsetTop) / canvas.offsetHeight));
    const move = (e) => {
      marker.style.top = `${canvas.offsetTop + toY(startTop + e.clientY - startY) * canvas.offsetHeight}px`;
    };
    const up = (e) => {
      marker.removeEventListener("pointermove", move);
      marker.removeEventListener("pointerup", up);
      marker.removeEventListener("pointercancel", up);
      marker.classList.remove("is-dragging");
      if (Math.abs(e.clientY - startY) > 2) markerSpec?.onMove(toY(startTop + e.clientY - startY));
    };
    marker.addEventListener("pointermove", move);
    marker.addEventListener("pointerup", up);
    marker.addEventListener("pointercancel", up);
  });

  // The key hints only show when the gray space beside the page is wide
  // enough for them, so they never cover student work.
  function fitHints() {
    if (!keyHints?.isConnected) return;
    keyHints.hidden = false;
    const room = canvas.getBoundingClientRect().left - stage.getBoundingClientRect().left;
    keyHints.hidden = canvas.hidden || room < keyHints.offsetWidth + 24;
    // The line keeps its space while off (visibility, not hidden): if it
    // came and went, the page area would change height, the page would be
    // redrawn at a new size, and the two could flip back and forth forever.
    if (keysBrief) keysBrief.classList.toggle("is-off", canvas.hidden || (!keyHints.hidden && zoom !== "width"));
  }

  // Scans not kept in the app: ask for the file again.
  async function reopenPrompt(file) {
    const remembered = await hasRememberedFile(file);
    const picker = h("input", { type: "file", accept: file.kind === "pdf" ? "application/pdf,.pdf" : "image/*", hidden: true });
    picker.addEventListener("change", () => {
      const picked = picker.files?.[0];
      if (!picked) return;
      const warning = reopenWithFile(file, picked);
      blobs.delete(file.id);
      if (warning) announce(warning);
      changed();
    });
    const open = async () => {
      if (remembered && (await reopenWithHandle(file))) {
        blobs.delete(file.id);
        changed();
        return;
      }
      picker.click();
    };
    return h(
      "div",
      { class: "reopen" },
      h("p", {}, `These pages are in ${file.name}, which is kept on your computer (or a drive), not in the app.`),
      h("button", { type: "button", class: "button-strong", onclick: open }, `Open ${file.name}…`),
      picker,
    );
  }

  // Redraw when the gray area changes size: at most once a frame, and only
  // for a real change (redrawing inside the observer made the browser warn
  // "ResizeObserver loop completed with undelivered notifications").
  let lastSize = "";
  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      const size = `${stage.clientWidth}x${stage.clientHeight}`;
      if (!element.isConnected || size === lastSize) return;
      lastSize = size;
      drawCurrent();
    });
  }).observe(stage);

  // ── Naming pages ─────────────────────────

  let matches = [];
  let active = 0;

  function suggest() {
    const query = nameInput.value.trim().toLowerCase();
    const byStudent = pagesByStudent();
    if (!query) {
      matches = [];
    } else {
      const score = (s) => {
        const name = s.name.toLowerCase();
        if (name.startsWith(query)) return 0;
        if (name.split(/\s+/).some((w) => w.startsWith(query))) return 1;
        return name.includes(query) ? 2 : 9;
      };
      matches = students
        .map((s) => ({ s, rank: score(s), has: byStudent.get(s.id)?.length ?? 0 }))
        .filter((m) => m.rank < 9)
        // Students without pages yet come first: they're the likely ones.
        .sort((a, b) => (a.has > 0) - (b.has > 0) || a.rank - b.rank || a.s.name.localeCompare(b.s.name))
        .slice(0, 8);
    }
    active = 0;
    renderSuggestions();
  }

  function renderSuggestions() {
    const open = matches.length > 0;
    suggestions.hidden = !open;
    nameInput.setAttribute("aria-expanded", String(open));
    fill(
      suggestions,
      matches.map((m, i) =>
        h(
          "li",
          {
            id: `page-student-option-${i}`,
            role: "option",
            "aria-selected": String(i === active),
            onmousedown: (event) => {
              event.preventDefault(); // keep focus in the box
              assign(m.s.id);
            },
          },
          m.s.name,
          m.has ? h("span", { class: "muted small" }, ` · has ${m.has} ${m.has === 1 ? "page" : "pages"}`) : null,
        ),
      ),
    );
    if (open) nameInput.setAttribute("aria-activedescendant", `page-student-option-${active}`);
    else nameInput.removeAttribute("aria-activedescendant");
  }

  nameInput.addEventListener("input", suggest);
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!matches.length) return;
      event.preventDefault();
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      renderSuggestions();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches.length) assign(matches[active].s.id);
      else if (!nameInput.value.trim()) next(); // nothing typed: just go on
      else cantDo(`No student matches “${nameInput.value.trim()}”.`);
    } else if (event.key === "Escape") {
      if (matches.length) {
        event.preventDefault();
        event.stopPropagation();
        nameInput.value = "";
        suggest();
      }
    }
  });
  nameInput.addEventListener("blur", () => {
    matches = [];
    renderSuggestions();
  });

  function assign(studentId) {
    const page = current();
    if (!page) return;
    const name = studentName(studentId);
    setPages([page.id], { studentId }, `Name page: ${name}`);
    nameInput.value = "";
    suggest();
    announce(`Page named ${name}.`);
    next();
  }

  function focusName() {
    if (!current()) return;
    nameInput.focus();
    nameInput.select();
  }

  function sameAsPrevious() {
    const list = visible();
    const i = list.findIndex((p) => p.id === sel.focus);
    const before = list.slice(0, Math.max(0, i)).reverse().find((p) => p.studentId);
    if (!before) {
      cantDo("No named page before this one.");
      return;
    }
    assign(before.studentId);
  }

  function clearName() {
    const ids = targetIds().filter((id) => scan.pages.find((p) => p.id === id)?.studentId);
    if (!ids.length) return cantDo("This page isn’t named yet, so there’s no name to clear.");
    setPages(ids, { studentId: null }, ids.length === 1 ? "Clear page name" : `Clear ${ids.length} page names`);
  }

  // ── Changing pages ───────────────────────

  // The selected pages, or the current one.
  const targetIds = () => (sel.size ? sel.list() : sel.focus ? [sel.focus] : []);

  function setPages(ids, changes, label) {
    const set = new Set(ids);
    const nextScan = {
      ...scan,
      pages: scan.pages.map((p) => (set.has(p.id) ? { ...p, ...(typeof changes === "function" ? changes(p) : changes) } : p)),
    };
    scan = nextScan;
    onSave(nextScan, label);
    changed();
  }

  function rotate(by) {
    const ids = targetIds();
    if (!ids.length) return;
    setPages(ids, (p) => ({ rotation: (((p.rotation + by) % 360) + 360) % 360 }), ids.length === 1 ? "Rotate page" : `Rotate ${ids.length} pages`);
  }

  function toggleHidden() {
    const ids = targetIds();
    if (!ids.length) return;
    const pages = ids.map((id) => scan.pages.find((p) => p.id === id));
    const hide = pages.some((p) => !p.hidden);
    // When hiding, move on to the next page still showing.
    const list = visible();
    const after = list.slice(list.findIndex((p) => p.id === sel.focus) + 1).find((p) => !ids.includes(p.id));
    const before = [...list].reverse().find((p) => !ids.includes(p.id));
    setPages(ids, { hidden: hide }, `${hide ? "Hide" : "Show"} ${ids.length === 1 ? "page" : `${ids.length} pages`}`);
    announce(`${hide ? "Hid" : "Showing"} ${ids.length === 1 ? "the page" : `${ids.length} pages`}.${hide && !showHidden ? " Show hidden pages to see them again." : ""}`);
    if (hide && !showHidden) sel.only((after ?? before)?.id ?? null);
  }

  function toggleShowHidden() {
    showHidden = !showHidden;
    announce(showHidden ? "Showing hidden pages (dimmed)." : "Hidden pages are hidden.");
    sel.prune();
    if (sel.focus === null) sel.only(visible()[0]?.id ?? null, { silent: true });
    changed();
  }

  // The filter changed: check which pages show (stays on the current page
  // if it still shows).
  function refilter() {
    sel.prune();
    if (sel.focus === null) sel.only(visible()[0]?.id ?? null, { silent: true });
    changed();
  }

  function toggleZoom() {
    zoom = zoom === "fit" ? "width" : "fit";
    try {
      localStorage.setItem(ZOOM_KEY, zoom);
    } catch {
      // not remembered, still works
    }
    stage.scrollTop = 0;
    drawCurrent();
  }

  function next(by = 1) {
    sel.step(by);
  }

  // Go to a student's first page (from the roster grid).
  function goToStudent(studentId) {
    const page = visible().find((p) => p.studentId === studentId);
    if (page) sel.only(page.id);
    return Boolean(page);
  }

  // The next page that belongs to a different named student (for grading).
  function nextStudentPage() {
    const list = visible();
    const i = list.findIndex((p) => p.id === sel.focus);
    const me = list[i]?.studentId;
    const target = list.slice(i + 1).find((p) => p.studentId && p.studentId !== me);
    if (target) sel.only(target.id);
    return Boolean(target);
  }

  strip.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() === "a" && modKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      sel.all();
    }
  });

  return {
    element,
    keysBrief, // the one-line key hints, placed under the film strip by the Grades page
    show,
    current,
    step: (by, extend = false) => sel.step(by, extend),
    focusName,
    sameAsPrevious,
    clearName,
    pageInfo,
    nameArea,
    pageBar,
    placeBar,
    rotate,
    toggleHidden,
    toggleShowHidden,
    toggleZoom,
    goToStudent,
    nextStudentPage,
    setMarker,
    setPlacing,
    showPageId: (id) => sel.only(id),
    pagesOf: (studentId) => pagesByStudent().get(studentId) ?? [],
    clearSelection: () => sel.only(sel.focus),
    refilter,
    refreshStrip: () => renderStrip(),
    redraw: () => drawCurrent(), // after the stage changes size (full screen)
    get hasPages() {
      return Boolean(scan?.pages.length);
    },
    unnamedCount: () => (scan?.pages ?? []).filter((p) => !p.hidden && !p.studentId).length,
    pageCountFor: (studentId) => pagesByStudent().get(studentId)?.length ?? 0,
  };
}

// The page-tool keys, the short way: "R / Shift R rotate · H hide · ...".
function pageKeysLine() {
  const part = (ids, text) => h("span", { class: "page-keys-part" }, ids.map((id, i) => [i ? " / " : "", keyCaps(keyFor(id))]), ` ${text}`);
  const parts = [
    part(["grades-rotate", "grades-rotate-left"], "rotate"),
    part(["grades-hide"], "hide"),
    part(["grades-show-hidden"], "show hidden"),
    part(["grades-zoom"], "zoom"),
    part(["grades-clear-name"], "clear name"),
    h("span", { class: "page-keys-part" }, keyCaps("?"), " all keys"),
  ];
  // " · " between the parts, outside them, so the line can wrap there.
  return h("p", { class: "page-keys-line small is-off", "aria-label": "Page keys" }, parts.map((p, i) => [i ? " · " : "", p]));
}

// onHide: also hide the one-line version.
function pageKeyHints(onHide) {
  const row = (ids, text) => h("li", {}, ids.map((id, i) => [i ? " / " : "", keyCaps(keyFor(id))]), ` ${text}`);
  const box = h(
    "aside",
    { class: "page-keys", "aria-label": "Page keys" },
    h(
      "ul",
      { class: "plain-list" },
      row(["grades-rotate", "grades-rotate-left"], "rotate"),
      row(["grades-hide"], "hide page"),
      row(["grades-show-hidden"], "show hidden"),
      row(["grades-zoom"], "zoom"),
      row(["grades-clear-name"], "clear name"),
    ),
    h(
      "p",
      { class: "page-keys-actions" },
      h("button", { type: "button", class: "link-button", onclick: () => { box.remove(); onHide(); } }, "Hide"),
      " · ",
      h(
        "button",
        {
          type: "button",
          class: "link-button",
          onclick: () => {
            setPageKeysOn(false);
            box.remove();
            onHide();
            announce("Key hints off. Turn them back on in Settings → Guides; ? always lists them.");
          },
        },
        "Don’t show again",
      ),
    ),
  );
  // Clicks here mustn't select or move pages.
  box.addEventListener("click", (event) => event.stopPropagation());
  return box;
}
