// One student's scores over time: a small dot-and-line chart.
//
//   scoreChart(points, { overall })
//     points: [{ label, date (short text), percent (0-100) | null, status }]
//             in order, oldest first. Missing shows as "M" on the 0% line;
//             absent as a gray "A"; not-yet-scored work is left out.
//     overall: the student's overall %, drawn as a dashed line.
//
// One series, so no legend. Drawn in the theme's text and border colors
// (CSS variables), so it works in light and dark. Each dot can be hovered
// or reached with Tab, and says what it is; the table under the chart on
// the student page has the same numbers as text.

import { h } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, ...children) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c);
  return el;
};

const HEIGHT = 180;
const PAD = { top: 12, right: 16, bottom: 28, left: 40 };

export function scoreChart(points, { overall = null } = {}) {
  const shown = points.filter((p) => p.percent !== null || p.status);
  const width = Math.max(320, Math.min(760, PAD.left + PAD.right + shown.length * 56));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (shown.length === 1 ? plotW / 2 : (plotW * i) / (shown.length - 1));
  const y = (pct) => PAD.top + plotH - (plotH * pct) / 100;

  const tip = h("div", { class: "chart-tip", hidden: true, "aria-hidden": "true" });
  const showTip = (p, cx, cy) => {
    tip.textContent = `${p.label} · ${p.date} · ${p.text}`;
    tip.hidden = false;
    tip.style.left = `${cx}px`;
    tip.style.top = `${cy}px`;
  };
  const hideTip = () => (tip.hidden = true);

  // Recessive grid: 0, 50, 100%.
  const grid = [0, 50, 100].map((v) =>
    svg(
      "g",
      { class: "chart-grid" },
      svg("line", { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v) }),
      svg("text", { x: PAD.left - 6, y: y(v) + 4, "text-anchor": "end" }, `${v}%`),
    ),
  );

  // The line joins scored work only.
  const scored = shown.map((p, i) => ({ p, i })).filter(({ p }) => p.percent !== null);
  const line = scored.length > 1 ? svg("path", { class: "chart-line", d: scored.map(({ p, i }, n) => `${n ? "L" : "M"}${x(i)},${y(p.percent)}`).join(" ") }) : null;

  const overallLine =
    overall !== null
      ? svg(
          "g",
          { class: "chart-overall" },
          svg("line", { x1: PAD.left, x2: width - PAD.right, y1: y(overall), y2: y(overall) }),
          svg("text", { x: width - PAD.right, y: y(overall) - 5, "text-anchor": "end" }, `overall ${Math.round(overall)}%`),
        )
      : null;

  // Dates under the first and last points (and all of them when few).
  const labelEvery = shown.length <= 8 ? 1 : shown.length - 1;
  const xLabels = shown.map((p, i) =>
    i % labelEvery === 0 || i === shown.length - 1 ? svg("text", { class: "chart-x", x: x(i), y: HEIGHT - 8, "text-anchor": "middle" }, p.date) : null,
  );

  const marks = shown.map((p, i) => {
    const cx = x(i);
    const text = p.percent !== null ? `${Math.round(p.percent)}%` : p.status === "missing" ? "missing" : "absent";
    const cy = p.percent !== null ? y(p.percent) : y(0);
    const mark =
      p.percent !== null
        ? svg("circle", { class: "chart-dot", cx, cy, r: 4 })
        : svg("text", { class: p.status === "missing" ? "chart-missing" : "chart-absent", x: cx, y: cy - 4, "text-anchor": "middle" }, p.status === "missing" ? "M" : "A");
    const point = { ...p, text };
    // A bigger, invisible target than the mark itself.
    const g = svg(
      "g",
      { class: "chart-point", tabindex: "0", role: "img", "aria-label": `${p.label}, ${p.date}: ${text}` },
      svg("circle", { class: "chart-hit", cx, cy, r: 12 }),
      mark,
    );
    g.addEventListener("pointerenter", () => showTip(point, cx, cy));
    g.addEventListener("pointerleave", hideTip);
    g.addEventListener("focus", () => showTip(point, cx, cy));
    g.addEventListener("blur", hideTip);
    return g;
  });

  const scoredOnly = scored.map(({ p }) => Math.round(p.percent));
  const summary = scoredOnly.length
    ? `Scores over time, ${scoredOnly.length} scored: from ${scoredOnly[0]}% to ${scoredOnly[scoredOnly.length - 1]}%.`
    : "No scored work yet.";

  const chart = svg(
    "svg",
    { class: "score-chart", width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, role: "group", "aria-label": summary },
    grid,
    overallLine,
    line,
    xLabels,
    marks,
  );
  return h("div", { class: "chart-wrap" }, chart, tip);
}
