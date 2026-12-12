// The Progress graph (Data → Progress): several lines over the same dates.
//
//   progressChart({ dates, series, summary })
//     dates:  [{ label: "Dec 9", hands: 26 | null }], oldest first, evenly
//             spaced (a long gap between checks doesn't squash the rest).
//     series: [{ key, name, short, points: [percent | null, …],
//                tips: [text | null, …], marks: [{ index, percent, tip }] }]
//             short: the letter (A, B…) drawn once, at the line's first
//             point, or a word (Got it…) drawn once, after its last point. marks: extra filled squares (graded work), not
//             joined to the line.
//     summary: what the graph shows, for screen readers.
//
// Every line looks the same (Jesse): solid, in the text color. They're
// told apart by the name at the first point and by highlighting: each line
// is a <g data-series="key">, and the page adds "is-on" to one of them
// (and "has-highlight" to the graph) to bring it forward and fade the rest.
// A dotted line marks 50%.

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, ...children) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
};

const W = 520;
const H = 250;

export function progressChart({ dates, series, summary }) {
  const wordLabels = series.some((s) => s.short.length > 2);
  const PAD = { top: 12, right: wordLabels ? 64 : 16, bottom: 40, left: 40 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const inset = 16; // room for the first and last labels
  const x = (i) => PAD.left + inset + (dates.length === 1 ? (plotW - 2 * inset) / 2 : ((plotW - 2 * inset) * i) / (dates.length - 1));
  const y = (p) => PAD.top + plotH - (plotH * p) / 100;

  const grid = [0, 25, 50, 75, 100].map((v) =>
    svg(
      "g",
      { class: v === 50 ? "progress-half" : "progress-grid" },
      svg("line", { x1: PAD.left, x2: W - PAD.right, y1: y(v), y2: y(v) }),
      svg("text", { x: PAD.left - 6, y: y(v) + 4, "text-anchor": "end" }, `${v}%`),
    ),
  );

  // Dates along the bottom (every few when there are many), with the
  // hands counted that day under each when there's room.
  const every = Math.ceil(dates.length / 8);
  const xLabels = dates.map((d, i) =>
    i % every === 0 || i === dates.length - 1
      ? svg(
          "g",
          { class: "progress-x" },
          svg("text", { x: x(i), y: H - PAD.bottom + 16, "text-anchor": "middle" }, d.label),
          every === 1 && d.hands !== null ? svg("text", { x: x(i), y: H - PAD.bottom + 30, "text-anchor": "middle" }, `${d.hands} ${d.hands === 1 ? "hand" : "hands"}`) : null,
        )
      : null,
  );

  const lines = series.map((s) => {
    const pts = s.points.map((p, i) => (p === null ? null : { i, p })).filter(Boolean);
    const d = pts.map(({ i, p }, n) => `${n ? "L" : "M"}${x(i)},${y(p)}`).join(" ");
    const first = pts[0];
    const last = pts[pts.length - 1];
    const letter = s.short.length <= 2;
    return svg(
      "g",
      { class: "progress-series", "data-series": s.key },
      d ? svg("path", { class: "progress-hit", d }) : null,
      d ? svg("path", { class: "progress-line", d }) : null,
      pts.map(({ i, p }) =>
        i === first.i && letter
          ? null
          : svg("circle", { class: "progress-dot", cx: x(i), cy: y(p), r: 3 }, s.tips[i] ? svg("title", {}, s.tips[i]) : null),
      ),
      s.marks.map((m) =>
        svg("rect", { class: "progress-mark", x: x(m.index) + (s.points[m.index] !== null ? 5 : -3.5), y: y(m.percent) - 3.5, width: 7, height: 7 }, svg("title", {}, m.tip)),
      ),
      first
        ? letter
          ? svg(
              "g",
              { class: "progress-name" },
              svg("circle", { cx: x(first.i), cy: y(first.p), r: 8 }),
              svg("text", { x: x(first.i), y: y(first.p) + 4, "text-anchor": "middle" }, s.short),
              s.tips[first.i] ? svg("title", {}, s.tips[first.i]) : null,
            )
          : svg("text", { class: "progress-word", x: x(last.i) + 8, y: y(last.p) + 4 }, s.short, s.tips[last.i] ? svg("title", {}, s.tips[last.i]) : null)
        : null,
    );
  });

  return svg(
    "svg",
    { class: "progress-chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": summary },
    grid,
    xLabels,
    lines,
  );
}
