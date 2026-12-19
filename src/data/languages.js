// The languages the teacher translates student materials into (Setup →
// Languages). Optional; the list starts empty.
//
// Kept in one data setting (part of backups): "languages" =
//   [{ code, name }]   code: the web's short code ("es"), which the
//                      browser's translator and spelling check use. A
//                      language typed by hand gets "x-" and its name.
// Removing a language hides its translations; adding it back shows them.

import { getSetting, setDataSetting } from "./db.js";

export const LANGUAGE_CHOICES = [
  ["sq", "Albanian"], ["am", "Amharic"], ["ar", "Arabic"], ["bn", "Bengali"], ["bs", "Bosnian"],
  ["bg", "Bulgarian"], ["my", "Burmese"], ["zh", "Chinese (Simplified)"], ["zh-Hant", "Chinese (Traditional)"],
  ["fa", "Dari / Farsi"], ["nl", "Dutch"], ["tl", "Filipino / Tagalog"], ["fr", "French"], ["de", "German"],
  ["el", "Greek"], ["gu", "Gujarati"], ["ht", "Haitian Creole"], ["hi", "Hindi"], ["hmn", "Hmong"],
  ["it", "Italian"], ["ja", "Japanese"], ["ko", "Korean"], ["ne", "Nepali"], ["ps", "Pashto"],
  ["pl", "Polish"], ["pt", "Portuguese"], ["pa", "Punjabi"], ["ro", "Romanian"], ["ru", "Russian"],
  ["so", "Somali"], ["es", "Spanish"], ["sw", "Swahili"], ["ta", "Tamil"], ["te", "Telugu"],
  ["th", "Thai"], ["tr", "Turkish"], ["uk", "Ukrainian"], ["ur", "Urdu"], ["vi", "Vietnamese"], ["yo", "Yoruba"],
].map(([code, name]) => ({ code, name }));

export const listLanguages = async () => (await getSetting("languages", [])) ?? [];

// Adds one from the list, or one typed by name. Already there: nothing changes.
export async function addLanguage({ code, name }) {
  const known = LANGUAGE_CHOICES.find((l) => l.code === code || l.name.toLowerCase() === name?.trim().toLowerCase());
  const language = known ?? { code: `x-${name.trim().toLowerCase()}`, name: name.trim() };
  const languages = await listLanguages();
  if (!languages.some((l) => l.code === language.code)) await setDataSetting("languages", [...languages, language]);
  return language;
}

export async function removeLanguage(code) {
  await setDataSetting("languages", (await listLanguages()).filter((l) => l.code !== code));
}
