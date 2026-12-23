// Scans: the pages of student work for one classwork item in one class.
//
// scan: { id, itemId, classId, files: [file], pages: [page] }
//   file: { id, name, kind: "pdf" | "image", type, size, lastModified,
//           (the contents of kept files are in "scanFiles" as raw bytes,
//           which every browser can store, even Safari private windows)
//           pageCount, where: "app" | "file" }
//     where "app":  a copy is kept in the app ("scanFiles" store), so it's
//                   in backups and opens on any computer you import into.
//     where "file": only the teacher's own file holds it (a folder, a USB
//                   drive...). Chrome can remember the file (fileHandles
//                   store, this computer only); Safari asks for it again.
//                   Later, "drive" (Google Drive) can be another place.
//   page: { id, fileId, index (0-based page in the file), rotation (0, 90,
//           180, 270), hidden, studentId (null = not named yet) }
//
// One student can have several pages (all the pages named for them).

import { db, get, getAllByIndex, write, newId, HANDLES_STORE } from "./db.js";
import { pdfPageCount } from "../ui/scan-render.js";

const MAX_PHOTO_SIDE = 2400; // pixels; phone photos are shrunk to this
const PHOTO_QUALITY = 0.85;

export async function getScan(itemId, classId) {
  return (await getAllByIndex("scans", "itemId", itemId)).find((s) => s.classId === classId) ?? null;
}

export const saveScan = (scan, label = "Edit pages") =>
  write(["scans"], (tx) => tx.objectStore("scans").put({ ...scan, updatedAt: new Date().toISOString() }), { label });

// ── Adding files ───────────────────────────

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
const isHeic = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

// Phone photos are big; shrink them so the app (and backups) stay small.
// Returns the original file if it's already small enough.
async function shrinkPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // also applies the photo's own rotation
  } catch {
    throw new Error(
      isHeic(file)
        ? `${file.name} is an iPhone HEIC photo, which this browser can’t open. On the iPhone, choose Settings → Camera → Formats → Most Compatible, or AirDrop the photos to a Mac first.`
        : `${file.name} couldn’t be opened as a picture.`,
    );
  }
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1.5e6 && /jpe?g|png|webp/i.test(file.type)) {
    bitmap.close?.();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY));
  if (!blob) throw new Error(`${file.name} couldn’t be prepared.`);
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
}

// Add PDFs and photos to a task's scans (made if there are none yet).
//   files: File objects; handles: matching FileSystemFileHandles (Chrome,
//   when not keeping copies), or null.
//   keep: copy the files into the app (otherwise only remember them).
// Returns { scan, problems: ["…couldn’t be opened…"] }.
export async function addScanFiles({ itemId, classId, files, handles = null, keep = true }) {
  const problems = [];
  const prepared = [];
  for (const [i, original] of files.entries()) {
    // The bytes are read up front (the save can't wait on file reading).
    try {
      const pdf = isPdf(original);
      if (!pdf && !original.type.startsWith("image/") && !isHeic(original)) {
        problems.push(`${original.name} isn’t a PDF or a picture.`);
        continue;
      }
      // Kept photos are shrunk; files left on the computer are used as they are.
      const blob = !pdf && keep ? await shrinkPhoto(original) : original;
      if (!pdf && !keep) await shrinkPhoto(original); // still check it opens
      const pageCount = pdf ? await pdfPageCount(blob) : 1;
      prepared.push({
        file: {
          id: newId(),
          name: original.name,
          kind: pdf ? "pdf" : "image",
          type: blob.type || (pdf ? "application/pdf" : "image/jpeg"),
          size: blob.size,
          lastModified: original.lastModified,
          pageCount,
          where: keep ? "app" : "file",
        },
        blob,
        bytes: keep ? await blob.arrayBuffer() : null,
        handle: handles?.[i] ?? null,
      });
    } catch (error) {
      problems.push(error?.message?.includes(original.name) ? error.message : `${original.name} couldn’t be opened (${error?.message ?? "unknown problem"}).`);
    }
  }
  if (!prepared.length) return { scan: await getScan(itemId, classId), problems };

  const existing = await getScan(itemId, classId);
  const scan = existing ?? { id: newId(), itemId, classId, files: [], pages: [] };
  const next = { ...scan, files: [...scan.files], pages: [...scan.pages], updatedAt: new Date().toISOString() };
  for (const { file } of prepared) {
    next.files.push(file);
    for (let index = 0; index < file.pageCount; index++) {
      next.pages.push({ id: newId(), fileId: file.id, index, rotation: 0, hidden: false, studentId: null });
    }
  }
  const pagesAdded = prepared.reduce((n, p) => n + p.file.pageCount, 0);
  await write(
    ["scans", "scanFiles"],
    async (tx) => {
      for (const { file, bytes } of prepared) {
        if (keep) await tx.objectStore("scanFiles").put({ id: file.id, bytes, name: file.name, type: file.type, size: file.size });
      }
      await tx.objectStore("scans").put(next);
    },
    { label: `Add ${pagesAdded} ${pagesAdded === 1 ? "page" : "pages"}` },
  );
  for (const { file, blob, handle } of prepared) {
    rememberBlob(file.id, blob);
    if (handle) await saveHandle(file.id, handle);
  }
  return { scan: next, problems };
}

// Remove all of a task's scans (grades stay).
export async function removeScan(scan) {
  await write(["scans", "scanFiles"], async (tx) => {
    for (const f of scan.files) await tx.objectStore("scanFiles").delete(f.id);
    await tx.objectStore("scans").delete(scan.id);
  }, { label: "Remove scans" });
}

// Remove several tasks' scans at once: one Undo step (Manage storage).
export async function removeScans(list) {
  await write(["scans", "scanFiles"], async (tx) => {
    for (const scan of list) {
      for (const f of scan.files) await tx.objectStore("scanFiles").delete(f.id);
      await tx.objectStore("scans").delete(scan.id);
    }
  }, { label: list.length === 1 ? "Remove scans" : `Remove ${list.length} sets of scans` });
}

// For deletes elsewhere (classwork, classes): remove scans matching a test,
// with their files, inside the caller's save step.
export async function removeScansWhere(tx, test) {
  const scans = tx.objectStore("scans");
  for (const scan of await scans.getAll()) {
    if (!test(scan)) continue;
    for (const f of scan.files) await tx.objectStore("scanFiles").delete(f.id);
    await scans.delete(scan.id);
  }
}

// ── Getting a file's contents ──────────────

// Files opened during this visit (including ones not kept in the app).
const session = new Map(); // fileId -> Blob
const rememberBlob = (fileId, blob) => session.set(fileId, blob);

// The file's contents, or null if the teacher needs to open it again.
export async function fileBlob(file) {
  if (session.has(file.id)) return session.get(file.id);
  if (file.where === "app") {
    const record = await get("scanFiles", file.id);
    const data = record?.bytes ?? record?.blob; // (blob: an older way of storing)
    if (data) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: record.type });
      session.set(file.id, blob);
      return blob;
    }
    return null;
  }
  // Chrome: a remembered file can be read without asking, if still allowed.
  const handle = await loadHandle(file.id);
  if (handle && (await handle.queryPermission?.({ mode: "read" })) === "granted") {
    try {
      const blob = await handle.getFile();
      session.set(file.id, blob);
      return blob;
    } catch {
      return null; // moved or deleted
    }
  }
  return null;
}

// Ask for a remembered file (needs a click: browsers ask permission).
// Returns true if it opened.
export async function reopenWithHandle(file) {
  const handle = await loadHandle(file.id);
  if (!handle) return false;
  try {
    if ((await handle.requestPermission?.({ mode: "read" })) !== "granted") return false;
    session.set(file.id, await handle.getFile());
    return true;
  } catch {
    return false;
  }
}

// The teacher picked the file again. Returns a warning if it looks different.
export function reopenWithFile(file, picked) {
  session.set(file.id, picked);
  if (picked.name !== file.name || picked.size !== file.size) {
    return `That file (${picked.name}) isn’t exactly the one added before (${file.name}). Check the pages match.`;
  }
  return null;
}

export const hasRememberedFile = async (file) => Boolean(await loadHandle(file.id));

async function saveHandle(fileId, handle) {
  try {
    await (await db()).put(HANDLES_STORE, handle, fileId);
  } catch {
    // Safari can't store file handles; it will ask for the file instead.
  }
}

async function loadHandle(fileId) {
  try {
    return (await (await db()).get(HANDLES_STORE, fileId)) ?? null;
  } catch {
    return null;
  }
}

// ── Small helpers ──────────────────────────

export const pageLabel = (scan, page) => {
  const file = scan.files.find((f) => f.id === page.fileId);
  if (!file) return "";
  return file.pageCount > 1 ? `${file.name}, page ${page.index + 1}` : file.name;
};

export function formatSize(bytes) {
  // One decimal only for small numbers: "1.2 MB", "50 MB", "120 GB".
  const show = (n, unit) => `${n < 10 ? Number(n.toFixed(1)) : Math.round(n)} ${unit}`;
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  if (bytes < 1e9) return show(bytes / 1e6, "MB");
  return show(bytes / 1e9, "GB");
}

// Can this browser remember files on the computer (Chrome, Edge)?
export const canRememberFiles = () => typeof window.showOpenFilePicker === "function";
