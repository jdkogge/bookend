// Read a text file the way a teacher's computer might have saved it.
//
// Most files are UTF-8, but Windows programs also save text as UTF-16
// (Notepad's "Unicode") or as the older "ANSI" (Windows-1252), and Excel
// often saves CSV files that way. Safari and Chrome's file.text() only
// understands UTF-8, so a file saved another way fails or shows garbled
// dashes and quotes. This looks at the first bytes to tell which it is.

export async function readText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const [a, b, c] = bytes;
  if (a === 0xef && b === 0xbb && c === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  if (a === 0xff && b === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (a === 0xfe && b === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Not valid UTF-8: most likely an older Windows ("ANSI") file.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// A short guess at what a file that isn't valid JSON actually is, so the
// error message can say what to do. Returns a sentence, or "".
export function guessWhatItIs(text) {
  const start = text.trimStart().slice(0, 20);
  if (!text.trim()) return "The file is empty.";
  if (start.startsWith("PK")) return "It looks like a Word document or a zip file. Choose the .json file itself.";
  if (start.startsWith("{\\rtf")) return "It was saved as rich text (from WordPad or TextEdit). Save it as plain text, or use the original .json file.";
  if (start.startsWith("%PDF")) return "It’s a PDF. Choose the .json file instead.";
  if (start.startsWith("<")) return "It looks like a web page, not the file itself. Download the file again and choose that.";
  if (!start.startsWith("{") && /[,\t]/.test(text.split(/\r?\n/)[0])) {
    return "It looks like a spreadsheet (CSV). To add standards from a spreadsheet, use “Import a CSV file…” in Setup → Standards.";
  }
  return "";
}
