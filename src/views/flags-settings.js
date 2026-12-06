// Settings section: flags. The teacher's markers for student work, like
// "Needs conversation" or "Come back later". While grading, F then a
// flag's number puts it on (or takes it off) the student's work.

import { h, fill, whileConnected } from "../ui/dom.js";
import { confirmAction } from "../ui/confirm.js";
import { listFlags, updateFlag, addFlag, moveFlag, deleteFlag, flagUseCount, FLAG_COLORS, FLAG_SHAPES, MAX_FLAGS, markShapeId } from "../data/flags.js";
import { flagMark, flagKeys } from "../ui/flag-mark.js";
import { setSetting } from "../data/db.js";
import { checkInFlagIds } from "../data/itinerary.js";

export function flagsSection() {
  const list = h("ol", { class: "plain-list flag-list", "aria-label": "Flags" });
  const addButton = h("button", { type: "button", class: "small-button", onclick: () => add() }, "+ Add flag");
  const section = h(
    "section",
    { class: "panel", id: "flags", "aria-labelledby": "flags-heading" },
    h("h2", { class: "label", id: "flags-heading" }, "Flags"),
    h(
      "p",
      { class: "small" },
      "Mark student work for yourself while grading: press ",
      h("kbd", {}, "F"),
      ", then the flag’s number. Pick a color and a shape for each, so flags don’t depend on color alone. In Grades you can show only the students with a flag.",
    ),
    list,
    h("div", { class: "button-row" }, addButton),
    h("p", { class: "muted small" }, "Check in: students with that flag on work from the last 4 weeks are listed under “Check in” on the Schedule’s Day view."),
  );

  let flags = [];
  let checkIn = [];

  async function refresh() {
    [flags, checkIn] = await Promise.all([listFlags(), checkInFlagIds()]);
    // Never rebuilt while a name is being typed (it saves when you leave the box).
    if (list.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    draw();
  }

  function draw() {
    addButton.disabled = flags.length >= MAX_FLAGS;
    fill(
      list,
      !flags.length ? h("li", { class: "muted small" }, "No flags yet.") : null,
      flags.map((flag, i) => {
        const name = h("input", { type: "text", id: `flag-name-${flag.id}`, value: flag.name, "aria-label": `Flag ${i + 1} name`, class: "flag-name-input" });
        const saveName = () => {
          const text = name.value.trim();
          if (!text) {
            name.value = flag.name;
            return;
          }
          if (text !== flag.name) updateFlag(flag.id, { name: text }, "Rename flag");
        };
        name.addEventListener("change", saveName);
        name.addEventListener("keydown", (event) => {
          if (event.key === "Enter") name.blur();
        });
        name.addEventListener("blur", () => setTimeout(() => list.contains(document.activeElement) || refresh()));

        const color = h(
          "select",
          { "aria-label": `Flag ${i + 1} color` },
          FLAG_COLORS.map((c) => h("option", { value: c.id, selected: c.id === flag.color }, c.label)),
        );
        // A new color keeps the shape the flag shows now.
        color.addEventListener("change", () => updateFlag(flag.id, { color: color.value, shape: markShapeId(flag) }, "Change flag color"));
        const shape = h(
          "select",
          { "aria-label": `Flag ${i + 1} shape` },
          FLAG_SHAPES.map((s) => h("option", { value: s.id, selected: s.id === markShapeId(flag) }, `${s.shape} ${s.label}`)),
        );
        shape.addEventListener("change", () => updateFlag(flag.id, { shape: shape.value }, "Change flag shape"));
        const box = h("input", { type: "checkbox", id: `flag-check-in-${flag.id}`, checked: checkIn.includes(flag.id) || null });
        box.addEventListener("change", async () => {
          const ids = (await checkInFlagIds()).filter((id) => id !== flag.id);
          await setSetting("checkInFlags", box.checked ? [...ids, flag.id] : ids);
        });
        const checkLabel = h("label", { class: "check-label small", for: `flag-check-in-${flag.id}`, title: "List students with this flag on the Day view" }, box, " Check in");

        return h(
          "li",
          { class: "flag-row" },
          flagKeys(i),
          flagMark({ ...flag }),
          name,
          color,
          shape,
          checkLabel,
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${flag.name} up`, disabled: i === 0, onclick: () => moveFlag(flag.id, -1) }, "↑"),
          h("button", { type: "button", class: "small-button", "aria-label": `Move ${flag.name} down`, disabled: i === flags.length - 1, onclick: () => moveFlag(flag.id, 1) }, "↓"),
          h("button", { type: "button", class: "small-button", onclick: () => remove(flag) }, "Delete…"),
        );
      }),
    );
  }

  async function add() {
    const flag = await addFlag();
    if (!flag) return;
    await refresh();
    const box = list.querySelector(`#flag-name-${CSS.escape(flag.id)}`);
    box?.focus();
    box?.select();
  }

  async function remove(flag) {
    const used = await flagUseCount(flag.id);
    const ok = await confirmAction({
      title: `Delete the flag “${flag.name}”?`,
      message: used
        ? `It’s on ${used} ${used === 1 ? "student’s work" : "students’ work"}, and comes off all of it. Undo brings it back.`
        : "It isn’t on anyone’s work yet.",
      confirmLabel: "Delete flag",
    });
    if (ok) await deleteFlag(flag.id);
  }

  whileConnected(section, "datachange", () => refresh());
  refresh();
  return section;
}
