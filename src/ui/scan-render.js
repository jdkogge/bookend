// Drawing scanned pages (PDF pages and photos) onto the screen.
//
// PDFs are read with pdf.js (Mozilla's PDF reader, bundled with the app).
// Its helper files are served by the app itself (see vite.config.js), so
// nothing is fetched from anywhere else.
//
//   await drawPage(canvas, { blob, kind, index, rotation }, { width, height })
//     draws one page to fit inside width × height (CSS pixels), sharp on
//     high-resolution screens.
//   await thumbnail({ blob, kind, index, rotation }, fileId) -> data: URL

// pdf.js is big, so it's only loaded the first time a PDF is opened.
// The "legacy" build fills in newer JavaScript features that pdf.js uses,
// so PDFs also open in browsers a version or two behind (e.g. Safari 18).
let pdfjs = null;
function loadPdfjs() {
  pdfjs ??= Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return pdfjs;
}

const helperUrl = (folder) => new URL(`pdfjs/${folder}/`, document.baseURI).href;
const PDF_OPTIONS = () => ({
  wasmUrl: helperUrl("wasm"),
  standardFontDataUrl: helperUrl("standard_fonts"),
  cMapUrl: helperUrl("cmaps"),
  iccUrl: helperUrl("iccs"),
  isEvalSupported: false,
});

// Open PDFs, one per file (the same Blob is only read once).
const pdfs = new WeakMap(); // Blob -> Promise<PDFDocumentProxy>

function openPdf(blob) {
  if (!pdfs.has(blob)) {
    const promise = Promise.all([loadPdfjs(), blob.arrayBuffer()]).then(([lib, data]) => lib.getDocument({ data: new Uint8Array(data), ...PDF_OPTIONS() }).promise);
    promise.catch(() => pdfs.delete(blob));
    pdfs.set(blob, promise);
  }
  return pdfs.get(blob);
}

export async function pdfPageCount(blob) {
  const pdf = await openPdf(blob);
  return pdf.numPages;
}

// Pictures, decoded once.
const bitmaps = new WeakMap(); // Blob -> Promise<ImageBitmap>
function openImage(blob) {
  if (!bitmaps.has(blob)) {
    const promise = createImageBitmap(blob);
    promise.catch(() => bitmaps.delete(blob));
    bitmaps.set(blob, promise);
  }
  return bitmaps.get(blob);
}

// Size of the page after rotation, in its own units.
async function naturalSize({ blob, kind, index, rotation }) {
  if (kind === "pdf") {
    const page = await (await openPdf(blob)).getPage(index + 1);
    const v = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
    return { width: v.width, height: v.height, page };
  }
  const bitmap = await openImage(blob);
  const turned = rotation % 180 !== 0;
  return { width: turned ? bitmap.height : bitmap.width, height: turned ? bitmap.width : bitmap.height, bitmap };
}

// Each canvas draws one thing at a time; a newer request cancels an older one.
const running = new WeakMap(); // canvas -> pdf.js render task

// Draw a page into `canvas`, fitting inside box (CSS pixels).
// box: { width, height } (height optional: fit to width only).
// Returns the drawn size in CSS pixels.
export async function drawPage(canvas, source, box) {
  const size = await naturalSize(source);
  const scale = Math.min(box.width / size.width, box.height ? box.height / size.height : Infinity);
  const cssWidth = Math.max(1, Math.floor(size.width * scale));
  const cssHeight = Math.max(1, Math.floor(size.height * scale));
  const ratio = Math.min(window.devicePixelRatio || 1, 3);

  running.get(canvas)?.cancel();
  // Draw on a spare canvas first, so the old picture stays until the new one is ready.
  const spare = document.createElement("canvas");
  spare.width = Math.floor(cssWidth * ratio);
  spare.height = Math.floor(cssHeight * ratio);
  const ctx = spare.getContext("2d");

  if (source.kind === "pdf") {
    const viewport = size.page.getViewport({ scale: scale * ratio, rotation: (size.page.rotate + source.rotation) % 360 });
    const task = size.page.render({ canvasContext: ctx, canvas: spare, viewport });
    running.set(canvas, task);
    try {
      await task.promise;
    } catch (error) {
      if (error?.name === "RenderingCancelledException") return null;
      throw error;
    } finally {
      if (running.get(canvas) === task) running.delete(canvas);
    }
  } else {
    const { bitmap } = size;
    ctx.save();
    ctx.translate(spare.width / 2, spare.height / 2);
    ctx.rotate((source.rotation * Math.PI) / 180);
    const turned = source.rotation % 180 !== 0;
    const w = turned ? spare.height : spare.width;
    const h = turned ? spare.width : spare.height;
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  canvas.width = spare.width;
  canvas.height = spare.height;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  canvas.getContext("2d").drawImage(spare, 0, 0);
  return { width: cssWidth, height: cssHeight };
}

// Small pictures for the film strip, remembered for this visit.
const thumbs = new Map(); // "fileId:index:rotation" -> Promise<data URL>
const THUMB_SIZE = 160;

export function thumbnail(source, fileId) {
  const key = `${fileId}:${source.index}:${source.rotation}`;
  if (!thumbs.has(key)) {
    const canvas = document.createElement("canvas");
    const promise = drawPage(canvas, source, { width: THUMB_SIZE, height: THUMB_SIZE }).then(() => canvas.toDataURL("image/jpeg", 0.8));
    promise.catch(() => thumbs.delete(key));
    thumbs.set(key, promise);
  }
  return thumbs.get(key);
}
