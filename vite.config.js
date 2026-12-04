// Vite settings.
//
// pdf.js (the PDF viewer library) needs a few helper files at run time:
// decoders for compressed scans (WebAssembly), fonts, and color data.
// This serves them from the app itself (at pdfjs/...), both while
// developing and in the built app, so nothing is ever fetched from
// another website.

import { defineConfig } from "vite";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const PDFJS = "node_modules/pdfjs-dist";
const FOLDERS = ["wasm", "standard_fonts", "cmaps", "iccs"];

const TYPES = { ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript" };
const typeOf = (name) => TYPES[name.slice(name.lastIndexOf("."))] ?? "application/octet-stream";

function pdfjsFiles() {
  return {
    name: "pdfjs-files",
    configureServer(server) {
      server.middlewares.use("/pdfjs/", (req, res, next) => {
        const [folder, name] = decodeURIComponent(req.url.split("?")[0]).replace(/^\//, "").split("/");
        if (!FOLDERS.includes(folder) || !/^[\w.-]+$/.test(name ?? "")) return next();
        try {
          const data = readFileSync(join(PDFJS, folder, name));
          res.setHeader("Content-Type", typeOf(name));
          res.end(data);
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const folder of FOLDERS) {
        const dir = join(PDFJS, folder);
        for (const name of readdirSync(dir)) {
          if (!statSync(join(dir, name)).isFile()) continue;
          this.emitFile({ type: "asset", fileName: `pdfjs/${folder}/${name}`, source: readFileSync(join(dir, name)) });
        }
      }
    },
  };
}

// The source code download (About → Download the source code): a zip of
// the last commit, made with git. Only committed files go in, so private
// files that git ignores (setup/, CLAUDE.local.md, backups, scans) never do.
const SOURCE_ZIP = "bookended-source.zip";

function sourceZip() {
  const make = () => execFileSync("git", ["archive", "--format=zip", "--prefix=bookended/", "HEAD"], { maxBuffer: 1e9 });
  return {
    name: "source-zip",
    configureServer(server) {
      server.middlewares.use(`/${SOURCE_ZIP}`, (req, res) => {
        try {
          res.setHeader("Content-Type", "application/zip");
          res.end(make());
        } catch (error) {
          res.statusCode = 500;
          res.end(`Couldn't make the source zip: ${error.message}`);
        }
      });
    },
    generateBundle() {
      try {
        this.emitFile({ type: "asset", fileName: SOURCE_ZIP, source: make() });
      } catch (error) {
        this.warn(`The source code download wasn't made (is git installed?): ${error.message}`);
      }
    },
  };
}

// Working offline: after the app is built, list every file in it and write
// sw.js (from src/offline/service-worker.js) with that list and a version
// made from the files' contents. Any change to the app makes a new version,
// which is how browsers know to fetch the update. The source zip is left
// out: it's large and only useful online.
function offlineFiles() {
  let outDir = "dist";
  return {
    name: "offline-files",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const path = join(dir, name);
          if (statSync(path).isDirectory()) walk(path);
          else files.push(relative(outDir, path).split("\\").join("/"));
        }
      };
      walk(outDir);
      const keep = files.filter((f) => f !== "sw.js" && f !== SOURCE_ZIP).sort();
      const hash = createHash("sha1");
      for (const f of keep) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest("hex").slice(0, 12);
      const head = `const VERSION = ${JSON.stringify(version)};\nconst FILES = ${JSON.stringify(keep, null, 1)};\n\n`;
      writeFileSync(join(outDir, "sw.js"), head + readFileSync("src/offline/service-worker.js", "utf8"));
    },
  };
}

export default defineConfig({
  // Relative paths, so the built app works at any address, including a
  // sub-folder like jdkogge.github.io/bookend/.
  base: "./",
  plugins: [pdfjsFiles(), sourceZip(), offlineFiles()],
});
