// Gradebook categories: the groups an official gradebook uses, like
// "Do-nows", "Participation", "Projects". Each piece of graded classwork
// counts in one category, and Data and Export grades can give one score
// per category per student, ready to copy into the gradebook.
// Optional: the list starts empty, and nothing changes until it has one.
//
// The setting "categories" (Setup → Grading):
//   { list: [{ id, name }], byType: { [classwork type]: categoryId } }
//     list:   in the teacher's order
//     byType: the category each classwork type counts in unless the
//             classwork picks another (e.g. do-now → Do-nows)
//
// On a piece of classwork:
//   item.category: a category id, "none" (counts in no category), or
//                  missing (use its type's category)
//
// A category score = the average of the student's percents in it: each
// piece counts equally, however many points it's out of. It uses the same
// adjusted percents as the rest of Data (curves, the minimum score, and
// what missing work counts as); absent work and work not graded yet are
// left out. No weights between categories: the gradebook does that.

import { getSetting, write, newId, SETTINGS_STORE } from "./db.js";

export const NO_CATEGORY = { id: "none", name: "No category" };

const SETTING = "categories";
const EMPTY = { list: [], byType: {} };

export async function loadCategories() {
  const saved = (await getSetting(SETTING)) ?? EMPTY;
  return { list: saved.list ?? [], byType: saved.byType ?? {} };
}

// The category a piece of classwork counts in: its own choice, else its
// type's, else none. Returns a category id, or "none".
export function categoryIdOf(item, categories) {
  const ids = new Set(categories.list.map((c) => c.id));
  if (item?.category === "none") return "none";
  if (item?.category && ids.has(item.category)) return item.category;
  const byType = categories.byType[item?.type];
  return byType && ids.has(byType) ? byType : "none";
}

export const categoryName = (id, categories) => categories.list.find((c) => c.id === id)?.name ?? NO_CATEGORY.name;

// Save the setting and change classwork in one step (one Undo).
function change(label, work) {
  return write(["assignments"], async (tx) => {
    const settings = tx.objectStore(SETTINGS_STORE);
    const now = (await settings.get(SETTING)) ?? EMPTY;
    const next = await work({ list: [...(now.list ?? [])], byType: { ...(now.byType ?? {}) } }, tx);
    await settings.put(next, SETTING);
  }, { label }).then(() => document.dispatchEvent(new CustomEvent("settingschange", { detail: { name: SETTING } })));
}

export async function addCategory(name) {
  const record = { id: newId(), name: name.trim() || "New category" };
  await change("Add gradebook category", (c) => ({ ...c, list: [...c.list, record] }));
  return record;
}

export const renameCategory = (id, name) =>
  change("Rename gradebook category", (c) => ({ ...c, list: c.list.map((x) => (x.id === id ? { ...x, name: name.trim() || x.name } : x)) }));

export const moveCategory = (id, by) =>
  change("Reorder gradebook categories", (c) => {
    const i = c.list.findIndex((x) => x.id === id);
    const j = i + by;
    if (i >= 0 && j >= 0 && j < c.list.length) [c.list[i], c.list[j]] = [c.list[j], c.list[i]];
    return c;
  });

// type → category id ("" = none)
export const setTypeCategory = (type, id) =>
  change("Change gradebook category", (c) => {
    if (id) c.byType[type] = id;
    else delete c.byType[type];
    return c;
  });

// Delete a category; classwork that picked it goes back to its type's
// category, and types that used it to none. All in one step.
export const deleteCategory = (id) =>
  change("Delete gradebook category", async (c, tx) => {
    const items = tx.objectStore("assignments");
    for (const item of await items.getAll()) {
      if (item.category === id) {
        const { category, ...rest } = item;
        await items.put(rest);
      }
    }
    for (const [type, cid] of Object.entries(c.byType)) if (cid === id) delete c.byType[type];
    return { ...c, list: c.list.filter((x) => x.id !== id) };
  });

// How many pieces of classwork picked this category themselves.
export const pickedCount = (id, items) => items.filter((i) => i.category === id).length;

// ── Scores ─────────────────────────────────

const round1 = (n) => Math.round(n * 10) / 10;

// The percent one result counts as in a category, or null if it doesn't
// count (absent, not graded yet, or missing work that isn't counted).
export function countedPercent(r) {
  if (r.status === "absent") return null;
  if (r.status === "missing") return r.credit;
  return r.percent;
}

// One student's results grouped by category, in the list's order, with
// "No category" last (only when some work has none). Categories with no
// work in these results are left out unless `all` is true.
//   [{ id, name, percent (or null), pieces (counted), total (all pieces) }]
export function categoryScores(results, categories, { all = false } = {}) {
  const groups = new Map([...categories.list, NO_CATEGORY].map((c) => [c.id, { id: c.id, name: c.name, sum: 0, pieces: 0, total: 0 }]));
  for (const r of results) {
    const g = groups.get(categoryIdOf(r.task.item, categories));
    g.total += 1;
    const p = countedPercent(r);
    if (p === null || p === undefined) continue;
    g.sum += p;
    g.pieces += 1;
  }
  return [...groups.values()]
    .filter((g) => g.total || (all && g.id !== "none"))
    .map(({ sum, ...g }) => ({ ...g, percent: g.pieces ? round1(sum / g.pieces) : null }));
}

// The categories used by some of these tasks, in order (for table columns).
export function categoriesUsed(tasks, categories) {
  const used = new Set(tasks.map((t) => categoryIdOf(t.item, categories)));
  return [...categories.list, NO_CATEGORY].filter((c) => used.has(c.id));
}
