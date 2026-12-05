// The tour: short popups that point at parts of the app, one at a time.
// The words live in tour.md in the project folder (edit them there).
//
//   "# App" is the tour of the whole app (from the welcome box, or
//   Setup → Guides). "# Schedule", "# Plans"... are each page's tour,
//   shown the first time that page opens on this computer.
//
// Popups whose target isn't on the page yet (no class added, say) are
// skipped, and come back the next time the page opens once their target
// is there. So "seen" is kept per popup, not per tour.
//
// Remembered per computer in localStorage: "toursOff" (no page tours) and
// "toursSeen" (popups already shown, as "Page:Title").

import tourText from "../../tour.md?raw";
import { h, fill } from "./dom.js";
import { renderMarkdown } from "./markdown.js";

// tour.md → Map("Plans" → [{ title, target, body }]).
export function parseTour(text) {
  const tours = new Map();
  let tour = null;
  let stop = null;
  for (const line of text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^#\s+(.+)/))) {
      tour = [];
      tours.set(m[1].trim(), tour);
      stop = null;
    } else if ((m = line.match(/^##\s+(.+)/)) && tour) {
      stop = { title: m[1].trim(), target: null, body: [] };
      tour.push(stop);
    } else if ((m = line.match(/^@\s*(.+)/)) && stop) {
      stop.target = m[1].trim();
    } else if (stop) {
      stop.body.push(line);
    }
  }
  return tours;
}

const TOURS = parseTour(tourText);
export const tourNames = () => [...TOURS.keys()];

// ── Preferences (this computer) ──

export function toursOn() {
  try {
    return localStorage.getItem("toursOff") !== "1";
  } catch {
    return false;
  }
}

export function setToursOn(on) {
  try {
    if (on) localStorage.removeItem("toursOff");
    else localStorage.setItem("toursOff", "1");
  } catch {
    // can't remember; fine
  }
}

function seen() {
  try {
    return JSON.parse(localStorage.getItem("toursSeen")) ?? [];
  } catch {
    return [];
  }
}

const stopKey = (name, stop) => `${name}:${stop.title}`;

function markSeen(keys) {
  try {
    localStorage.setItem("toursSeen", JSON.stringify([...new Set([...seen(), ...keys])]));
  } catch {
    // fine
  }
}

// "Show page tours again" in Setup → Guides.
export function resetToursSeen() {
  try {
    localStorage.removeItem("toursSeen");
  } catch {
    // fine
  }
}

// ── Showing a tour ──

let current = null; // the open tour: { name, close() }

// Where a stop points, if it's on the page and visible (else it's skipped).
function findTarget(stop) {
  if (!stop.target) return null;
  try {
    const el = document.querySelector(stop.target);
    return el && el.getClientRects().length ? el : undefined;
  } catch {
    return undefined; // a mistyped "@" line
  }
}

// A page's tour, the first time the page opens (if tours are on): only the
// popups not seen yet whose targets are on the page. Waits a moment for
// the page to draw, and never covers another box.
export function maybePageTour(name) {
  if (!toursOn() || !TOURS.has(name) || current) return;
  setTimeout(() => {
    if (current || document.querySelector("dialog[open]")) return; // e.g. the welcome box: next time
    if (!document.title.startsWith(`${name} ·`)) return; // moved on already
    startTour(name, { onlyNew: true });
  }, 500);
}

export function startTour(name, { then = null, onlyNew = false } = {}) {
  current?.close();
  const done = onlyNew ? seen() : [];
  const stops = (TOURS.get(name) ?? []).filter((s) => findTarget(s) !== undefined && !done.includes(stopKey(name, s)));
  if (!stops.length) return;
  // All of them count as seen, even if the tour is skipped partway.
  markSeen(stops.map((s) => stopKey(name, s)));

  let index = 0;
  let target = null;
  const title = h("h2", { id: "tour-title" });
  const body = h("div", { class: "tour-body" });
  const count = h("span", { class: "muted small num tour-count" });
  const back = h("button", { type: "button", class: "small-button", onclick: () => go(-1) }, "‹ Back");
  const next = h("button", { type: "button", class: "small-button button-strong", onclick: () => go(1) });
  const skip = h("button", { type: "button", class: "small-button", onclick: () => close() }, "Skip tour");
  const box = h(
    "dialog",
    { class: "tour-box", "aria-labelledby": "tour-title" },
    title,
    body,
    h("div", { class: "tour-actions" }, count, skip, back, next),
  );

  function go(by) {
    if (index + by >= stops.length) return close(true);
    index = Math.max(0, index + by);
    show();
  }

  function show() {
    const stop = stops[index];
    target?.classList.remove("tour-target");
    target = findTarget(stop) ?? null;
    target?.classList.add("tour-target");
    title.textContent = stop.title;
    fill(body, renderMarkdown(stop.body.join("\n")));
    count.textContent = `${index + 1} / ${stops.length}`;
    back.disabled = index === 0;
    next.textContent = index === stops.length - 1 ? "Done" : "Next ›";
    // Scroll only if its top is out of view (big areas would jump the page).
    const top = target?.getBoundingClientRect().top;
    if (target && (top < 0 || top > window.innerHeight - 60)) target.scrollIntoView({ block: "start" });
    place(box, target);
    next.focus({ preventScroll: true });
  }

  function close(finished = false) {
    target?.classList.remove("tour-target");
    box.close();
    box.remove();
    window.removeEventListener("resize", onResize);
    window.removeEventListener("hashchange", onLeave);
    if (current?.box === box) current = null;
    document.getElementById("main")?.focus({ preventScroll: true });
    if (finished) then?.();
  }

  const onResize = () => place(box, target);
  const onLeave = () => close();
  box.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") go(1);
    else if (event.key === "ArrowLeft") go(-1);
    else if (event.key === "Escape") close();
    else return;
    event.preventDefault();
  });
  window.addEventListener("resize", onResize);
  window.addEventListener("hashchange", onLeave);

  document.body.append(box);
  box.show(); // not modal: the page stays visible and clickable
  current = { name, box, close };
  show();
}

// Put the box beside its target: below, above, right or left, whichever
// fits; inside its top edge for big targets; in the middle with none.
function place(box, target) {
  const gap = 12;
  const w = box.offsetWidth;
  const ht = box.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let top;
  let left;
  if (!target) {
    top = (vh - ht) / 2;
    left = (vw - w) / 2;
  } else {
    const r = target.getBoundingClientRect();
    if (r.bottom + gap + ht <= vh) [top, left] = [r.bottom + gap, r.left];
    else if (r.top - gap - ht >= 0) [top, left] = [r.top - gap - ht, r.left];
    else if (r.right + gap + w <= vw) [top, left] = [Math.max(r.top, gap), r.right + gap];
    else if (r.left - gap - w >= 0) [top, left] = [Math.max(r.top, gap), r.left - gap - w];
    else [top, left] = [Math.max(r.top, 0) + gap * 3, r.left + (r.width - w) / 2];
  }
  box.style.top = `${Math.round(Math.min(Math.max(top, gap), vh - ht - gap))}px`;
  box.style.left = `${Math.round(Math.min(Math.max(left, gap), vw - w - gap))}px`;
}
