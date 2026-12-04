// Light/dark theme.
// index.html already applied the right theme before the page drew.
// Here we handle the toggle button and follow the system setting
// until the user picks a theme themselves.

const STORAGE_KEY = "theme";

function savedTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage blocked (private browsing, etc.)
  }
}

export function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.dispatchEvent(new CustomEvent("themechange", { detail: theme }));
}

export function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Can't remember the choice, but still switch for this visit.
  }
  applyTheme(next);
}

// "system", "light", or "dark" (for the Settings menu).
export function getThemeChoice() {
  return savedTheme() ?? "system";
}

export function setThemeChoice(choice) {
  try {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // can't remember; still switches for this visit
  }
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  applyTheme(dark ? "dark" : "light");
}

export function initTheme() {
  // If the user hasn't chosen yet, keep following the system setting.
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", (event) => {
    if (!savedTheme()) applyTheme(event.matches ? "dark" : "light");
  });
}
