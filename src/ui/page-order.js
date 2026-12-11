// The order of the page tabs in the header. The teacher can drag a tab to
// move it, or use the ↑/↓ list in Setup → Appearance (for the keyboard).
// A preference for this computer (like light/dark), kept in localStorage
// as a list of page paths, e.g. ["classwork", "calendar", ...].
// Pages missing from the saved list (a new page in an update) go at the end.

const KEY = "tabOrder";
let pages = []; // all tab pages, in the app's default order

export function setTabPages(list) {
  pages = list;
}

function savedPaths() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

// The tab pages in the teacher's order.
export function orderedTabs() {
  const saved = savedPaths();
  const rank = (p) => {
    const i = saved.indexOf(p.path);
    return i === -1 ? saved.length + pages.indexOf(p) : i;
  };
  return [...pages].sort((a, b) => rank(a) - rank(b));
}

function save(paths) {
  try {
    localStorage.setItem(KEY, JSON.stringify(paths));
  } catch {
    // can't remember; still changes for this visit
  }
  document.dispatchEvent(new CustomEvent("taborderchange"));
}

// Put the page at `path` just before the page at `beforePath`
// (or at the end when beforePath is null).
export function moveTabBefore(path, beforePath) {
  const paths = orderedTabs().map((p) => p.path).filter((p) => p !== path);
  const at = beforePath ? paths.indexOf(beforePath) : -1;
  paths.splice(at === -1 ? paths.length : at, 0, path);
  save(paths);
}

// Move a tab one place left (-1) or right (+1).
export function moveTab(path, direction) {
  const paths = orderedTabs().map((p) => p.path);
  const i = paths.indexOf(path);
  const j = i + direction;
  if (i === -1 || j < 0 || j >= paths.length) return;
  [paths[i], paths[j]] = [paths[j], paths[i]];
  save(paths);
}

export function resetTabOrder() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // fine
  }
  document.dispatchEvent(new CustomEvent("taborderchange"));
}
