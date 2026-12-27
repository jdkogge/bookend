// Translating by copy and paste, for browsers without a translator: the
// English as one numbered list to paste into any translator, and the
// translated list read back.
//
//   [1] What is slip?
//   [2] Clay mixed with water.
//
// A translator keeps the numbers, so each line finds its box again.

// entries: [{ number, text }]
export const numberedList = (entries) => entries.map((e) => `[${e.number}] ${e.text}`).join("\n");

// Some translators change the brackets, or write numbers in the language's
// own digits (Arabic, Persian, Hindi, Bengali).
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xff10];
const plainDigits = (digits) =>
  Number([...digits].map((d) => {
    const zero = ZEROS.find((z) => d.codePointAt(0) >= z && d.codePointAt(0) < z + 10);
    return zero === undefined ? d : d.codePointAt(0) - zero;
  }).join(""));
const START = /^[\s\u200e\u200f]*[[［【]\s*(\p{Nd}+)\s*[\]］】][\s.:]*(.*)$/u;

// Answers a Map: number → translation. Numbers only go up, to `count` at
// most, so other brackets in the text aren't taken for one. A line without
// a number belongs to the text above it.
export function readNumberedList(text, count) {
  const found = new Map();
  let last = 0;
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(START);
    const number = match ? plainDigits(match[1]) : 0;
    if (number > last && number <= count) found.set((last = number), match[2]);
    else if (last) found.set(last, `${found.get(last)}\n${line}`);
  }
  for (const [number, t] of found) {
    if (t.trim()) found.set(number, t.trim());
    else found.delete(number);
  }
  return found;
}
