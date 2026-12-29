// The "Contact" button, beside "Buy me a coffee" at the top right of About
// and Setup. It opens a small window with the email address. Bookended
// sends nothing itself: the message is written in the teacher's own email.
// (The address can also be copied, because an email link does nothing on a
// computer with no email app set up, such as one that uses Gmail in a tab.)

import { h } from "./dom.js";

// ▸ THE EMAIL ADDRESS questions and bug reports go to.
export const CONTACT_EMAIL = "hello@bookended.app";

function openContact() {
  const address = h("strong", { class: "contact-address" }, CONTACT_EMAIL);
  const copy = h("button", { type: "button", onclick: copyAddress }, "Copy the address");
  const close = h("button", { type: "button", onclick: () => dialog.close() }, "Close");

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      copy.textContent = "Copied ✓";
    } catch {
      // Copying is blocked: select the address, ready to copy by hand.
      getSelection().selectAllChildren(address);
    }
  }

  const dialog = h(
    "dialog",
    { "aria-labelledby": "contact-title" },
    h("h2", { id: "contact-title" }, "Contact"),
    h("p", {}, "Found a bug, have a question, or want to share an idea? Write to ", address, "!"),
    h("p", {}, "When reporting a bug, say what you were doing, what happened, and whether you use Chrome or Safari."),
    h("p", {}, "Please leave out student names, grades, and work, in screenshots too. Don’t attach a backup file."),
    h(
      "div",
      { class: "dialog-actions" },
      h("a", { class: "button-link", href: `mailto:${CONTACT_EMAIL}?subject=Bookended` }, "Write an email"),
      copy,
      close,
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

export const contactButton = () =>
  h("p", { class: "about-donate" }, h("button", { type: "button", onclick: openContact }, "Contact"));
