// Tell other open tabs of Bookended when something is saved here.
//
// Every tab uses the same database, but a tab only reads it when it draws
// a page. So after each save this tab sends a short message ("changed")
// to the others, and they draw their page again (ui/other-tabs.js).
// The message carries no data, only that something changed.
// BroadcastChannel only reaches tabs of this site in this same browser.

const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("bookended-changes") : null;

// kind: "changed" (a save) or "erased" (everything was erased: start over).
export function tellOtherTabs(kind = "changed") {
  try {
    channel?.postMessage(kind);
  } catch {
    // the channel was closed (page unloading): nothing to tell
  }
}

export function onOtherTabChange(handler) {
  channel?.addEventListener("message", (event) => handler(event.data));
}
