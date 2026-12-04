// Notices for things that go wrong, so nothing fails silently:
//  - the database can't be opened (private browsing, blocked storage)
//  - another tab is holding up a database upgrade
//  - this tab is out of date because another tab updated the app
//  - any unexpected error

import { h, fill } from "./dom.js";
import { db } from "../data/db.js";

function notice(text, ...actions) {
  return h(
    "div",
    { class: "notice" },
    h("p", {}, h("span", { class: "notice-mark", "aria-hidden": "true" }, "● "), text),
    actions.length ? h("div", { class: "notice-actions" }, actions) : null,
  );
}

const reloadButton = () => h("button", { type: "button", onclick: () => location.reload() }, "Reload");

export function createProblemNotices() {
  const storage = h("div", { class: "notice-slot", role: "alert" });
  const errors = h("div", { class: "notice-slot", role: "alert" });

  document.addEventListener("dbstatus", ({ detail }) => {
    if (detail.state === "blocked") {
      fill(storage,
        notice(
          "Bookended is open in another tab with an older version. Close or reload the other tab to finish updating. Nothing can be saved until then.",
        ),
      );
    } else if (detail.state === "slow") {
      if (storage.childElementCount) return; // a more specific notice is showing
      fill(storage,
        notice(
          "Saved data is taking a long time to open, so nothing can be saved yet. Close any other Bookended tabs or windows in this browser, then reload this one.",
          reloadButton(),
        ),
      );
    } else if (detail.state === "blocking") {
      fill(storage,
        notice("Bookended was updated in another tab. Reload this tab to keep working.", reloadButton()),
      );
    } else {
      fill(storage);
    }
  });

  db().catch((error) => {
    if (storage.childElementCount) return; // already explained
    fill(storage,
      notice(
        "This browser window can’t save data (private browsing, or site data is blocked). Anything you enter here won’t be kept. " +
          `(${error?.message ?? "unknown error"})`,
      ),
    );
  });

  function showError(error) {
    const message = error?.message ?? String(error ?? "unknown error");
    // A harmless browser notice about layout, not a real problem.
    if (message.includes("ResizeObserver loop")) return;
    fill(errors,
      notice(
        `Something went wrong: ${message}. Your last change may not have been saved. If this keeps happening, export a backup and reload.`,
        reloadButton(),
        h("button", { type: "button", onclick: () => fill(errors) }, "Dismiss"),
      ),
    );
  }
  window.addEventListener("unhandledrejection", (event) => showError(event.reason));
  window.addEventListener("error", (event) => showError(event.error ?? event.message));

  return [storage, errors];
}
