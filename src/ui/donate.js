// The "Buy me a coffee" button, at the top right of About and Setup
// (under Shortcuts in the header). It only opens the page in a new tab:
// Bookended sends nothing.

import { h } from "./dom.js";

// ▸ THE BUTTON'S WEB ADDRESS goes between the quotes
// (e.g. "https://buymeacoffee.com/yourname"). Left empty, the button isn't shown.
export const DONATE_URL = "https://buymeacoffee.com/jdkogge";

// "www.example.com" works too: https:// is added when it's missing.
const donateHref = () =>
  /^https?:\/\//.test(DONATE_URL) ? DONATE_URL : `https://${DONATE_URL}`;

// A link to the donate page that opens in a new tab, for use inside text.
export const donateLink = (text) =>
  h("a", { href: donateHref(), target: "_blank", rel: "noopener noreferrer" }, text);

export const donateButton = () =>
  DONATE_URL
    ? h(
        "p",
        { class: "about-donate" },
        donateLink("Buy me a coffee ↗"),
      )
    : null;
