// The class check window: a quick show of hands, big enough to project.
// One row per learning target / success criterion; for each, the teacher
// counts hands and types how many got it, almost, or not yet.
//
//   await openClassCheck({ classId, title, date, item, criteria, saved, rosterSize })
//
// criteria: [{ targetId, text }] from the classwork (may be empty: then it
// starts with one "Today's lesson" row, and more can be typed on the spot).
// Counts show on screen (they're only numbers, never names), with
// "N of 28" so a short count stands out.
//
// Keys inside: Tab next box · Enter the same box in the next row ·
// ↑/↓ one more / one less · Esc saves and closes (one Undo step).
// Saving happens on close; a check left all empty isn't kept.

import { h, fill, keyed, enterSaves } from "../../ui/dom.js";
import { announce } from "../../ui/toolbar.js";
import { formatWithWeekday } from "../../data/dates.js";
import { COUNTS, handsIn, saveClassCheck } from "../../data/class-checks.js";
import { typeLabel, itemName } from "../../data/classwork.js";

export function openClassCheck({ classId, title, date, item, criteria, saved, rosterSize }) {
  return new Promise((resolve) => {
    // Rows: the classwork's criteria (with any saved counts), then rows
    // typed last time that aren't criteria.
    const savedRows = saved?.rows ?? [];
    const rows = criteria.map((c) => {
      const s = savedRows.find((r) => r.targetId === c.targetId);
      return { targetId: c.targetId, text: c.text, got: s?.got ?? "", almost: s?.almost ?? "", notYet: s?.notYet ?? "" };
    });
    // (A criterion taken off the classwork since keeps its counts.)
    for (const r of savedRows) if (!r.targetId || !criteria.some((c) => c.targetId === r.targetId)) rows.push({ ...r, typed: !r.targetId });
    if (!rows.length) rows.push({ targetId: null, text: "Today’s lesson", got: "", almost: "", notYet: "", typed: true });

    const table = h("div", { class: "cc-rows", role: "group", "aria-label": "Counts" });
    const addBox = h("input", { type: "text", class: "cc-add", placeholder: "Add a criterion…", "aria-label": "Add a criterion", autocomplete: "off" });
    const fullButton = h("button", { type: "button", class: "small-button" }, "Full screen");
    const done = h("button", { type: "button", class: "button-strong" }, "Done");

    const what = item ? `${typeLabel(item.type)}: ${itemName(item)}` : "No classwork planned";
    const dialog = h(
      "dialog",
      { class: "class-check", "aria-labelledby": "cc-title" },
      h(
        "header",
        { class: "cc-head" },
        h("h2", { id: "cc-title" }, "Class check"),
        h("span", { class: "muted" }, `${title} · ${formatWithWeekday(date)}`),
        h("span", { class: "cc-what" }, what),
      ),
      table,
      h("div", { class: "cc-add-row" }, addBox),
      h(
        "footer",
        { class: "cc-foot" },
        h("p", { class: "muted small cc-keys" }, keyed("{key:Tab} next box · {key:Enter} next row · {key:ArrowUp} {key:ArrowDown} one more / one less · {key:Escape} save and close")),
        h("div", { class: "button-row" }, fullButton, done),
      ),
    );

    // One row: the criterion, three count boxes, and "N of 28".
    function drawRows() {
      fill(
        table,
        h(
          "div",
          { class: "cc-row cc-labels", "aria-hidden": "true" },
          h("span", { class: "label" }, "Criterion"),
          COUNTS.map((c) => h("span", { class: "label" }, c.label)),
          h("span", { class: "label" }, "Counted"),
        ),
        rows.map((row, i) => {
          const total = h("span", { class: "cc-total num muted" });
          const showTotal = () => {
            const n = handsIn(row);
            total.textContent = rosterSize ? `${n} of ${rosterSize}` : String(n);
            total.classList.toggle("cc-over", !!rosterSize && n > rosterSize);
          };
          showTotal();
          const boxes = COUNTS.map((c, col) =>
            h("input", {
              type: "text",
              inputmode: "numeric",
              class: "cc-count num",
              value: row[c.key] === "" || row[c.key] == null ? "" : String(row[c.key]),
              "aria-label": `${c.label}: ${row.text}`,
              "data-row": i,
              "data-col": col,
              autocomplete: "off",
              oninput: (e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                if (digits !== e.target.value) e.target.value = digits;
                row[c.key] = digits;
                showTotal();
              },
              onkeydown: (e) => countKeys(e, row, c.key, showTotal),
            }),
          );
          return h(
            "div",
            { class: "cc-row" },
            h(
              "span",
              { class: "cc-text" },
              row.text,
              row.typed && rows.length > 1
                ? h("button", { type: "button", class: "note-delete", "aria-label": `Remove ${row.text}`, title: "Remove", onclick: () => removeRow(i) }, "×")
                : null,
            ),
            boxes,
            total,
          );
        }),
      );
    }

    // ↑/↓ nudge the count; Enter goes to the same box one row down (or to
    // "Add a criterion…" after the last row).
    function countKeys(e, row, key, showTotal) {
      const box = e.target;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const n = Math.max(0, (Number(box.value) || 0) + (e.key === "ArrowUp" ? 1 : -1));
        box.value = String(n);
        row[key] = String(n);
        showTotal();
      } else if (e.key === "Enter") {
        e.preventDefault();
        const next = table.querySelector(`[data-row="${Number(box.dataset.row) + 1}"][data-col="${box.dataset.col}"]`);
        (next ?? addBox).focus();
        next?.select();
      }
    }

    function removeRow(i) {
      rows.splice(i, 1);
      drawRows();
      table.querySelector(".cc-count")?.focus();
    }

    enterSaves(addBox, () => {
      const text = addBox.value.trim();
      if (!text) return;
      rows.push({ targetId: null, text, got: "", almost: "", notYet: "", typed: true });
      addBox.value = "";
      drawRows();
      table.querySelector(`[data-row="${rows.length - 1}"][data-col="0"]`)?.focus();
    });

    // The real full screen where the browser allows it (Safari uses the
    // webkit name); otherwise the window already fills the page. Browsers
    // won't make a <dialog> itself full screen, so the whole page goes full
    // screen and the class check (which fills the page) stays on top.
    const root = document.documentElement;
    const canFull = !!(root.requestFullscreen ?? root.webkitRequestFullscreen);
    if (!canFull) fullButton.hidden = true;
    // Going in or out of full screen, some browsers (Safari) close the
    // class check or bury it under the page. keepOpen tells the close
    // handler below to open it again on top instead of saving.
    let keepOpen = false;
    let lastFocus = null;
    dialog.addEventListener("focusin", (e) => (lastFocus = e.target));
    fullButton.addEventListener("click", () => {
      keepOpen = true;
      const inFull = document.fullscreenElement || document.webkitFullscreenElement;
      const leave = () => (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
      const enter = () => (root.requestFullscreen ?? root.webkitRequestFullscreen).call(root);
      try {
        Promise.resolve(inFull ? leave() : enter()).catch(() => (keepOpen = false));
      } catch {
        keepOpen = false; // fine: the window already fills the page
      }
    });
    const onFull = () => {
      fullButton.textContent = document.fullscreenElement || document.webkitFullscreenElement ? "Leave full screen" : "Full screen";
      // Put it back on top of the page (close + open again, not saved).
      if (!dialog.isConnected) return;
      keepOpen = true;
      if (dialog.open) dialog.close();
      else reopen();
    };
    function reopen() {
      keepOpen = false;
      if (!dialog.open) dialog.showModal();
      (lastFocus?.isConnected ? lastFocus : fullButton).focus();
    }
    document.addEventListener("fullscreenchange", onFull);
    document.addEventListener("webkitfullscreenchange", onFull);

    // Esc (the dialog's own cancel) and Done both save and close.
    dialog.addEventListener("cancel", (e) => {
      // In full screen the browser's Esc leaves full screen first.
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        e.preventDefault();
        return;
      }
    });
    done.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", async () => {
      if (keepOpen) return reopen();
      document.removeEventListener("fullscreenchange", onFull);
      document.removeEventListener("webkitfullscreenchange", onFull);
      if (document.fullscreenElement === root || document.webkitFullscreenElement === root) {
        (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
      }
      dialog.remove();
      const result = await saveClassCheck({ ...(saved ?? {}), classId, date, itemId: item?.id ?? null, rows });
      if (result) announce("Class check saved.");
      else if (saved) announce("Class check cleared.");
      resolve(result);
    });

    drawRows();
    document.body.append(dialog);
    dialog.showModal();
    const first = table.querySelector(".cc-count");
    first?.focus();
  });
}
