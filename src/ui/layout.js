// Lightroom-style workspace: left panel │ main view │ right panel.
//
// Each page fills in the three areas. Side panels can be hidden with
// [ and ] (or their buttons), and the app remembers which are hidden
// for each page.
//
// The right panel is the "detail" panel: when something is selected
// (an assignment, a student), the page calls showDetail() with its summary.
//
// A page can also turn a panel off while it doesn't apply (setPanels), as
// Plans does on the shelf and on a folder's cover. That's separate from
// the user's own [ and ] choice, which is kept for when the panel is back.
//
// And the left panel can hold something else for a while (setPanels with
// leftAs), as in an open folder in Plans: its own name, and its own
// remembered hidden or shown, starting hidden.

import { h, fill, keyText } from "./dom.js";

const STORAGE_KEY = "panels";

function loadPanelState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function savePanelState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage blocked: panels still work, they just won't be remembered.
  }
}

function sidePanel(side, title, content) {
  const body = h("div", { class: "side-panel-body", id: `${side}-panel-body` }, content);
  const toggle = h("button", {
    type: "button",
    class: "panel-toggle",
    "aria-controls": body.id,
  });
  const heading = h("h2", { class: "label" }, title);
  const panel = h(
    "aside",
    { class: `side-panel side-panel-${side}`, "aria-label": title },
    h("div", { class: "side-panel-header" }, side === "left" ? [heading, toggle] : [toggle, heading]),
    body,
  );
  return { panel, body, toggle, heading };
}

export function createWorkspace(pagePath, { leftTitle, left, main, rightTitle, right }) {
  const state = loadPanelState();
  const hidden = state[pagePath] ?? { left: false, right: false };
  let leftAs = null; // { key, title } while the left panel holds something else
  const leftHidden = () => (leftAs ? (state[leftAs.key]?.left ?? true) : hidden.left);

  const leftPanel = sidePanel("left", leftTitle, left);
  const rightPanel = sidePanel("right", rightTitle, right);
  const center = h("div", { class: "workspace-center" }, main);
  const element = h("div", { class: "workspace" }, leftPanel.panel, center, rightPanel.panel);

  function update() {
    for (const [side, parts] of [
      ["left", leftPanel],
      ["right", rightPanel],
    ]) {
      const isHidden = side === "left" ? leftHidden() : hidden.right;
      element.classList.toggle(`${side}-hidden`, isHidden);
      parts.body.hidden = isHidden;
      parts.toggle.setAttribute("aria-expanded", String(!isHidden));
      const label = `${isHidden ? "Show" : "Hide"} ${side} panel`;
      parts.toggle.setAttribute("aria-label", label);
      parts.toggle.title = `${label} (${keyText(`toggle-${side}`)})`;
      // Arrow points the way the panel will move.
      const pointsOut = side === "left" ? "‹" : "›";
      const pointsIn = side === "left" ? "›" : "‹";
      parts.toggle.textContent = isHidden ? pointsIn : pointsOut;
    }
  }

  // Returns false if that panel isn't on the screen right now (turned off
  // by the page, or covered in full screen), so nothing changes unseen.
  function togglePanel(side) {
    const { panel } = side === "left" ? leftPanel : rightPanel;
    if (!panel.getClientRects().length) return false;
    if (side === "left" && leftAs) {
      state[leftAs.key] = { left: !leftHidden() };
      savePanelState({ ...loadPanelState(), [leftAs.key]: state[leftAs.key] });
    } else {
      hidden[side] = !hidden[side];
      savePanelState({ ...loadPanelState(), [pagePath]: hidden });
    }
    update();
    return true;
  }

  leftPanel.toggle.addEventListener("click", () => togglePanel("left"));
  rightPanel.toggle.addEventListener("click", () => togglePanel("right"));
  update();

  return {
    element,
    togglePanel,
    // { left, right }: false = this panel doesn't apply right now (gone, not just narrow).
    // leftAs: { key, title }, when the left panel holds something else.
    setPanels({ left = true, right = true, leftAs: as = null } = {}) {
      if (as?.key !== leftAs?.key) {
        leftAs = as;
        leftPanel.panel.setAttribute("aria-label", as?.title ?? leftTitle);
        fill(leftPanel.heading, as?.title ?? leftTitle);
        update();
      }
      element.classList.toggle("left-off", !left);
      element.classList.toggle("right-off", !right);
    },
    // Replace the right panel's content with a summary of the selection.
    showDetail(content) {
      // Re-adding what's already shown would drop keyboard focus from it.
      if (rightPanel.body.childNodes.length === 1 && rightPanel.body.firstChild === content) return;
      fill(rightPanel.body, content);
    },
  };
}
