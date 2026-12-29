// Appearance: fonts, background, highlight color, panel contrast, and
// the order students are listed in on the Students page.
// A preference for this computer (like light/dark), kept in localStorage
// and applied to <html> as data-* attributes that theme.css reads.
// index.html applies the saved choices before the page draws.

const KEY = "appearance";

const FONTS = [
  ["classic", "Classic serif (Iowan, Palatino)"],
  ["charter", "Charter"],
  ["georgia", "Georgia"],
  ["sans", "Sans-serif (the system font)"],
  ["typewriter", "Typewriter"],
];

export const APPEARANCE = [
  { key: "font", label: "Font for Bookended", options: FONTS },
  {
    // What students and families see: slips, quizzes, learning goals, word
    // walls, family slips and slides (--font-handouts in theme.css).
    key: "handoutFont",
    label: "Font for handouts and slides",
    options: [
      ["same", "Same as Bookended"],
      ...FONTS,
      ["arial", "Arial"],
      ["verdana", "Verdana"],
      ["trebuchet", "Trebuchet MS"],
      ["times", "Times New Roman"],
      ["comic", "Comic Sans MS"],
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
  {
    // Not a look, but a display preference for this computer: the order of
    // students on the Students page.
    key: "nameOrder",
    label: "Sort students by",
    options: [
      ["first", "First name"],
      ["last", "Last name"],
    ],
  },
];

export const DEFAULTS = { font: "classic", handoutFont: "same", bg: "warm", accent: "blue", panels: "subtle", nameOrder: "first" };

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
