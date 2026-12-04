// The top bar: app name, page tabs (glyph above label),
// and on the right the theme toggle, Setup, and shortcuts button.

import { h, keyCaps } from "./dom.js";
import { keyFor } from "./keyboard.js";
import { currentTheme, toggleTheme } from "./theme.js";
import { openCheatSheet } from "./cheatsheet.js";
import { createUndoButtons } from "./undo-buttons.js";

export function renderHeader(tabs, settingsPage) {
  const themeButton = h("button", { type: "button", id: "theme-toggle", onclick: toggleTheme });
  const updateThemeButton = () => {
    const theme = currentTheme();
    // Says what the button will do, and reports state to screen readers.
    themeButton.textContent = theme === "dark" ? "○ Light" : "● Dark";
    themeButton.setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} theme`);
  };
  updateThemeButton();
  document.addEventListener("themechange", updateThemeButton);

  return h(
    "header",
    { class: "app-header" },
    // The logo and name open Setup.
    h(
      "p",
      { class: "app-title" },
      h("a", { href: `#/${settingsPage.path}`, title: "Open Setup", "aria-label": "Bookended: open Setup" }, h("span", { class: "app-logo", "aria-hidden": "true" }), "Bookended"),
    ),
    h(
      "nav",
      { class: "app-tabs", "aria-label": "Main" },
      h(
        "ul",
        {},
        tabs.map((page) =>
          h(
            "li",
            {},
            h(
              "a",
              { href: `#/${page.path}`, "data-path": page.path },
              // "\uFE0E" asks for the plain text glyph, never a color emoji.
              h("span", { class: "tab-glyph", "aria-hidden": "true" }, page.glyph + "\uFE0E"),
              h("span", { class: "tab-label" }, page.title),
            ),
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "header-tools" },
      createUndoButtons(),
      themeButton,
      h("a", { class: "header-link", href: "#/about", "data-path": "about" }, "About"),
      h("a", { class: "header-link", href: `#/${settingsPage.path}`, "data-path": settingsPage.path }, "Setup"),
      h("button", { type: "button", onclick: openCheatSheet }, "Shortcuts ", keyCaps(keyFor("cheatsheet"))),
    ),
  );
}

// Mark the tab (or Setup link) for the page being shown.
export function markCurrentPage(path) {
  for (const link of document.querySelectorAll(".app-header a[data-path]")) {
    if (link.dataset.path === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
