// About: the landing page, from about.md in the project folder (edit that
// file to change it). Shown first on a computer's first visit, then the
// welcome box. Also reached from About in the header.
//
// On a phone, a phone page shows the same text and asks to switch to a
// laptop or desktop (with "Continue anyway").

import aboutText from "../../about.md?raw";
import { h, fill } from "../ui/dom.js";
import { renderMarkdown } from "../ui/markdown.js";
import { goTo } from "../ui/navigate.js";
import { maybeWelcome } from "./welcome.js";
import { COPYRIGHT } from "./licenses.js";

const remember = (key) => {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // fine
  }
};
const remembered = (key) => {
  try {
    return Boolean(localStorage.getItem(key));
  } catch {
    return true;
  }
};

// ▸ THE "BUY ME A COFFEE" BUTTON at the top right of About. Put the page's web
// address between the quotes (e.g. "https://buymeacoffee.com/yourname").
// Left empty, the button isn't shown.
export const DONATE_URL = "www.jessekogge.com";

export const aboutSeen = () => remembered("aboutSeen");

// about.md laid out: the opening paragraphs across the top, then each
// "## section" in its own box, alternating left and right (stacked on
// narrow screens).
function aboutArticle() {
  const intro = h("div", { class: "about-intro" });
  const sections = [];
  for (const block of renderMarkdown(aboutText)) {
    if (block.tagName === "H2") {
      // "## ⌂ Your data stays with you": a symbol first becomes the box's icon.
      const m = block.textContent.match(/^([^\p{L}\p{N}\s*_[(])\uFE0E?\s+(.+)$/u);
      if (m) fill(block, h("span", { class: "about-glyph", "aria-hidden": "true" }, m[1] + "\uFE0E"), h("span", { class: "label" }, m[2]));
      else block.classList.add("label");
      sections.push(h("section", { class: "about-section" }, block));
    } else (sections.at(-1) ?? intro).append(block);
  }
  return h("article", { class: "about-text" }, intro, h("div", { class: "about-sections" }, sections));
}

function openApp() {
  remember("aboutSeen");
  goTo("calendar");
  maybeWelcome().catch(() => {});
}

export const aboutPage = {
  path: "about",
  title: "About",
  actions: [],
  render: () => ({
    main: h(
      "div",
      { class: "about-page" },
      donateButton(),
      aboutArticle(),
      h("p", { class: "about-open" }, h("button", { type: "button", class: "button-strong", onclick: openApp }, "Open Bookended")),
      creditLine(),
    ),
  }),
};

// Opens the donation page in a new tab (nothing is sent from Bookended).
// "www.example.com" works too: https:// is added when it's missing.
const donateButton = () =>
  DONATE_URL ? h("p", { class: "about-donate" }, h("a", { href: /^https?:\/\//.test(DONATE_URL) ? DONATE_URL : `https://${DONATE_URL}`, class: "button-link", target: "_blank", rel: "noopener noreferrer" }, "Buy me a coffee ↗")) : null;

// The small print at the bottom: copyright, license, logo, libraries.
const creditLine = () =>
  h(
    "p",
    { class: "about-credit muted small" },
    `${COPYRIGHT} · Free and open source under the MIT License · Logo by Kadence Brock · Uses pdf.js and idb · `,
    h("a", { href: "#/licenses" }, "Licenses"),
  );

// ── Phones ─────────────────────────────────
// A narrow touch screen with no mouse: almost certainly a phone.
export const isPhone = () => matchMedia("(max-width: 40rem) and (hover: none) and (pointer: coarse)").matches;

// Shown every time Bookended opens on a phone (Continue anyway only closes it
// for this visit).
export function showPhonePage() {
  if (!isPhone()) return;
  const page = h(
    "div",
    { class: "phone-page", role: "dialog", "aria-modal": "true", "aria-labelledby": "phone-title" },
    h("p", { class: "phone-note", id: "phone-title" }, h("strong", {}, "Bookended works on a laptop or desktop computer."), " Open this page in Chrome or Safari on a computer to use it. It’s made for a keyboard and a big screen."),
    h(
      "p",
      {},
      h(
        "button",
        {
          type: "button",
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(location.href.split("#")[0]);
              copy.textContent = "Link copied";
            } catch {
              copy.textContent = location.href.split("#")[0];
            }
          },
        },
        "Copy the link",
      ),
    ),
    aboutArticle(),
    h(
      "p",
      {},
      h(
        "button",
        {
          type: "button",
          class: "link-button",
          onclick: () => {
            page.remove();
          },
        },
        "Continue anyway",
      ),
    ),
  );
  const copy = page.querySelector("button");
  document.body.append(page);
}
