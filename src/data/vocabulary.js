// A folder's vocabulary list: the words students need for its work.
//
//   unit.vocabulary = [{ id, word, meaning, image, translations }]
//     meaning: a plain definition. image: null, or a picture kept the same
//     way as an assessment question's (see questions.js): shrunk, its bytes
//     on the word itself, so copies and backups bring it along.
//     translations: see translations.js (of word and meaning).
//
// Folders from before 2026-12-27 have no list (the same as an empty one).

import { get, newId } from "./db.js";
import { saveUnit, asksQuestion } from "./classwork.js";

export const newWord = () => ({ id: newId(), word: "", meaning: "", image: null });
export const vocabularyOf = (unit) => unit.vocabulary ?? [];
// The ones with a word written: what shows on the cover, prints and goes on slides.
export const writtenWords = (unit) => vocabularyOf(unit).filter((w) => w.word.trim());
// The words a do-now or exit ticket asks about (Room to answer → Vocabulary):
// item.wordIds, in the list's own order. Looked up when shown or printed, so
// a corrected word is right on the slip too. Empty in another folder.
export const MAX_SLIP_WORDS = 5; // each needs room to write on a half page
export const slipWords = (item, unit) => (unit && asksQuestion(item.type) && item.space === "vocabulary" ? writtenWords(unit).filter((w) => item.wordIds?.includes(w.id)) : []);
export const isBlankWord = (w) => !w.word.trim() && !w.meaning.trim() && !w.image;

// Take the picture off one word (Manage storage). One Undo step.
export async function removeWordImage(unitId, wordId) {
  const unit = await get("units", unitId);
  const word = unit && vocabularyOf(unit).find((w) => w.id === wordId);
  if (!word?.image) return;
  word.image = null;
  await saveUnit(unit, { label: "Delete image" });
}
