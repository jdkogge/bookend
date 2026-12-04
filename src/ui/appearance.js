// Appearance: font, background, highlight color, and panel contrast.
// A preference for this computer (like light/dark), kept in localStorage
// and applied to <html> as data-* attributes that theme.css reads.
// index.html applies the saved choices before the page draws.

const KEY = "appearance";

export const APPEARANCE = [
  {
    key: "font",
    label: "Font",
    options: [
      ["classic", "Classic serif (Iowan, Palatino)"],
      ["charter", "Charter"],
      ["georgia", "Georgia"],
      ["sans", "Sans-serif (the system font)"],
      ["typewriter", "Typewriter"],
    ],
  },
  {
    key: "bg",
    label: "Background",
    options: [
      ["warm", "Warm"],
      ["neutral", "Neutral"],
      ["cool", "Cool"],
      ["paper", "Paper"],
    ],
  },
  {
    key: "accent",
    label: "Highlight color",
    options: [
      ["blue", "Blue"],
      ["green", "Green"],
      ["teal", "Teal"],
      ["purple", "Purple"],
      ["brick", "Brick"],
      ["ink", "Ink (gray)"],
    ],
  },
  {
    key: "panels",
    label: "Panel contrast",
    options: [
      ["none", "None (same as the page)"],
      ["subtle", "Subtle"],
      ["strong", "Strong"],
    ],
  },
];

export const DEFAULTS = { font: "classic", bg: "warm", accent: "blue", panels: "subtle" };

export function getAppearance() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) ?? {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function applyAppearance(values = getAppearance()) {
  for (const { key } of APPEARANCE) document.documentElement.dataset[key] = values[key];
}

export function setAppearance(key, value) {
  const values = { ...getAppearance(), [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(values));
  } catch {
    // can't remember; still applies for this visit
  }
  applyAppearance(values);
}

export function resetAppearance() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // fine
  }
  applyAppearance({ ...DEFAULTS });
}
