// Switch pages right away.
// Changing location.hash alone switches pages a moment later, so a key
// pressed quickly afterwards would still go to the old page. goTo()
// switches immediately; the browser's back button still works too.

let showPage = null;

export function onNavigate(handler) {
  showPage = handler;
}

export function goTo(path) {
  location.hash = `#/${path}`;
  showPage?.();
}
