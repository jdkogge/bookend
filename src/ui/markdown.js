// A very small Markdown reader for the About page (about.md): headings
// (#, ##, ###), paragraphs, lists (- item), highlighted lines (> text,
// shown in the accent color), **bold**, *italic*, and
// [links](https://...) (a link to a .zip file downloads it), and
// shortcuts written {key:id} (shown as keys; see keyed() in dom.js). It builds page elements directly (no HTML from the
// file is ever run), and <!-- notes --> are skipped.

import { h, keyCaps } from "./dom.js";

// Web links, email, page links, and files that come with the app (like
// the source code zip, which downloads).
const SAFE_LINK = /^(https?:|mailto:|#|[\w./-]+$)/i;

// **bold**, *italic*, [text](url), {key:id} inside a line.
function inline(text) {
  const out = [];
  const pattern = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)|\{key:([^}]+)\}/g;
  let at = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    if (m[5]) out.push(keyCaps(m[5]));
    else if (m[1]) out.push(h("strong", {}, inline(m[1])));
    else if (m[2]) out.push(h("em", {}, inline(m[2])));
    else if (SAFE_LINK.test(m[4])) {
      const attrs = /^https?:/i.test(m[4]) ? { target: "_blank", rel: "noopener" } : /\.zip$/i.test(m[4]) ? { download: "" } : {};
      out.push(h("a", { href: m[4], ...attrs }, m[3]));
    }
    else out.push(m[3]);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

export function renderMarkdown(source) {
  const lines = source.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  const blocks = [];
  let para = [];
  let highlight = false; // a paragraph whose lines start with ">"
  let list = null;
  const endPara = () => {
    if (para.length) blocks.push(h("p", highlight ? { class: "md-highlight" } : {}, inline(para.join(" "))));
    para = [];
    highlight = false;
  };
  const endList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const item = line.match(/^[-*]\s+(.*)$/);
    if (!line) {
      endPara();
      endList();
    } else if (heading) {
      endPara();
      endList();
      blocks.push(h(`h${heading[1].length}`, {}, inline(heading[2])));
    } else if (item) {
      endPara();
      list ??= h("ul", {});
      list.append(h("li", {}, inline(item[1])));
    } else {
      endList();
      const quoted = line.match(/^>\s?(.*)$/);
      if (quoted && para.length && !highlight) endPara();
      if (quoted) highlight = true;
      para.push(quoted ? quoted[1] : line);
    }
  }
  endPara();
  endList();
  return blocks;
}
