// Turns the drawing (black on white) into: a black-on-transparent logo,
// a 32 px tab icon, a 180 px iPhone icon, and 192 and 512 px app icons
// (for public/manifest.webmanifest), all on an off-white square.
// The logo is trimmed tight to the drawing (no empty margin), so in the
// header its bottom sits on the name's baseline and the name can lean
// right against it, like books against a bookend.
//
// Run from the project folder with one of the drawings:
//   node branding/make-logo.mjs branding/logo-solid.png .
//   node branding/make-logo.mjs branding/logo-dots.png .
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const [src, outDir] = process.argv.slice(2);
const data = "data:image/png;base64," + readFileSync(src).toString("base64");
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(async (data) => {
  const img = new Image();
  img.src = data;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  // Darkness becomes opacity; the color is black.
  let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
  for (let i = 0; i < d.data.length; i += 4) {
    const lum = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
    const a = Math.max(0, Math.min(255, Math.round((255 - lum) * 1.15)));
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 0;
    d.data[i + 3] = a;
    if (a > 40) {
      const p = i / 4, px = p % c.width, py = Math.floor(p / c.width);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  x.putImageData(d, 0, 0);
  const w = maxX - minX + 1, hgt = maxY - minY + 1;
  const draw = (size, pad, bg) => {
    const k = document.createElement("canvas");
    k.width = k.height = size;
    const g = k.getContext("2d");
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
    const inner = size - pad * 2, s = inner / Math.max(w, hgt);
    g.imageSmoothingQuality = "high";
    g.drawImage(c, minX, minY, w, hgt, (size - w * s) / 2, (size - hgt * s) / 2, w * s, hgt * s);
    return k.toDataURL("image/png").split(",")[1];
  };
  // The header logo: 1024 px tall, as wide as the drawing needs.
  const logo = document.createElement("canvas");
  logo.height = 1024;
  logo.width = Math.round((w * 1024) / hgt);
  const lg = logo.getContext("2d");
  lg.imageSmoothingQuality = "high";
  lg.drawImage(c, minX, minY, w, hgt, 0, 0, logo.width, logo.height);
  return {
    logo: logo.toDataURL("image/png").split(",")[1],
    logoRatio: `${logo.width} / ${logo.height}`,
    fav32: draw(32, 2, "#f7f5f0"),
    fav16: draw(16, 1, "#f7f5f0"),
    touch: draw(180, 22, "#f7f5f0"),
    app192: draw(192, 24, "#f7f5f0"),
    app512: draw(512, 64, "#f7f5f0"),
  };
}, data);
writeFileSync(`${outDir}/src/assets/logo.png`, Buffer.from(out.logo, "base64"));
writeFileSync(`${outDir}/public/favicon-32.png`, Buffer.from(out.fav32, "base64"));
writeFileSync(`${outDir}/public/favicon-16.png`, Buffer.from(out.fav16, "base64"));
writeFileSync(`${outDir}/public/apple-touch-icon.png`, Buffer.from(out.touch, "base64"));
writeFileSync(`${outDir}/public/icon-192.png`, Buffer.from(out.app192, "base64"));
writeFileSync(`${outDir}/public/icon-512.png`, Buffer.from(out.app512, "base64"));

// favicon.ico (the classic icon file some browsers, Safari especially,
// still look for): the 16 and 32 px PNGs inside an .ico wrapper.
const pngs = [Buffer.from(out.fav16, "base64"), Buffer.from(out.fav32, "base64")];
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2); // an icon
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach((png, i) => {
  const size = i === 0 ? 16 : 32;
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4); // color planes
  header.writeUInt16LE(32, at + 6); // bits per pixel
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
writeFileSync(`${outDir}/public/favicon.ico`, Buffer.concat([header, ...pngs]));
await browser.close();

// Browsers keep tab icons for a long time. Give the icons' links in
// index.html a new "?v=" each time they change, so browsers fetch them again.
const version = createHash("sha1").update(Buffer.from(out.fav32 + out.fav16 + out.touch, "base64")).digest("hex").slice(0, 8);
const indexPath = `${outDir}/index.html`;
const html = readFileSync(indexPath, "utf8").replace(/(favicon-32\.png|favicon-16\.png|favicon\.ico|apple-touch-icon\.png)(\?v=\w+)?/g, `$1?v=${version}`);
writeFileSync(indexPath, html);
// The header logo's shape (width / height) goes into base.css, so the logo
// box fits the drawing exactly.
const cssPath = `${outDir}/src/styles/base.css`;
writeFileSync(cssPath, readFileSync(cssPath, "utf8").replace(/(--logo-ratio:\s*)[^;]+;/, `$1${out.logoRatio};`));
console.log(`Logo and icons made (icon version ${version}, logo shape ${out.logoRatio}). Reload the app to see them.`);
