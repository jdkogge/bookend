// The browser's own translator (Chrome on a computer has one; Safari
// doesn't). It runs on this computer: Chrome downloads a language once,
// and the text being translated is never sent anywhere. Bookended never
// uses an online translation service.

const FROM = "en";
export const hasTranslator = () => "Translator" in globalThis;
const usable = (code) => hasTranslator() && !code.startsWith("x-");

// "ready", "download" (Chrome fetches the language first) or "no".
export async function translatorState(code) {
  if (!usable(code)) return "no";
  try {
    const state = await globalThis.Translator.availability({ sourceLanguage: FROM, targetLanguage: code });
    return state === "available" ? "ready" : state === "unavailable" ? "no" : "download";
  } catch {
    return "no"; // a language it doesn't know
  }
}

// Call this straight from a click: Chrome only starts a download then.
// onProgress gets 0–100. Answers { translate(text), destroy() }.
export function startTranslator(code, onProgress) {
  return globalThis.Translator.create({
    sourceLanguage: FROM,
    targetLanguage: code,
    monitor: (m) => m.addEventListener("downloadprogress", (e) => onProgress(Math.round(e.loaded * 100))),
  });
}
