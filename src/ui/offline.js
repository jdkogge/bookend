// Working offline: turns on the service worker (src/offline/service-worker.js,
// built as sw.js) and shows a notice when a new version of Bookended has
// been saved and is ready.
//
// Only in the built app (npm run build): while developing, a saved copy
// would hide code changes. Browsers without service workers, or an address
// that isn't secure (http:// other than localhost), simply keep working
// online only.

import { h, fill } from "./dom.js";

function notice(text, ...actions) {
  return h(
    "div",
    { class: "notice" },
    h("p", {}, h("span", { class: "notice-mark", "aria-hidden": "true" }, "● "), text),
    h("div", { class: "notice-actions" }, actions),
  );
}

export function createUpdateNotice() {
  const slot = h("div", { class: "notice-slot", role: "status" });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !window.isSecureContext) return slot;

  let reloading = false; // this tab asked for the update
  const hadVersion = !!navigator.serviceWorker.controller; // not the very first visit

  function showReady(waiting) {
    fill(slot,
      notice(
        "A new version of Bookended is ready. Reload to use it (your data stays as it is).",
        h("button", {
          type: "button",
          onclick: () => {
            reloading = true;
            waiting.postMessage("update-now");
          },
        }, "Reload"),
        h("button", { type: "button", onclick: () => fill(slot) }, "Later"),
      ),
    );
  }

  // The new version took over: reload this tab, or, if another tab asked
  // for it, say so (this tab is still running the old version).
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) {
      location.reload();
    } else if (hadVersion) {
      fill(slot,
        notice(
          "Bookended was updated in another tab. Reload this tab to keep working.",
          h("button", { type: "button", onclick: () => location.reload() }, "Reload"),
        ),
      );
    }
  });

  navigator.serviceWorker
    .register("./sw.js")
    .then((registration) => {
      // A new version saved earlier is already waiting.
      if (registration.waiting && navigator.serviceWorker.controller) showReady(registration.waiting);
      // A new version is being saved now.
      registration.addEventListener("updatefound", () => {
        const incoming = registration.installing;
        incoming?.addEventListener("statechange", () => {
          // "installed" with an old version running = waiting for Reload.
          // (On the very first visit there's no old version, so no notice.)
          if (incoming.state === "installed" && navigator.serviceWorker.controller) showReady(incoming);
        });
      });
      // Check for updates when coming back to the app (a laptop left open
      // for days otherwise only checks when the page is opened).
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration.update().catch(() => {});
      });
    })
    .catch(() => {}); // offline use just isn't available; the app works as before

  return slot;
}
