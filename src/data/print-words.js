// The fixed words on slips, learning goals, slides and quizzes ("Name", "Exit
// ticket"), in the teacher's languages. Spanish comes ready-made; the
// teacher can change any of it, and fill in other languages, in Setup →
// Languages.
//
// Kept in one data setting (part of backups): "printWords" =
//   { [language code]: { [the English]: the translation } }
// Only what the teacher changed is stored. "" means: English only.

import { getSetting, SETTINGS_STORE } from "./db.js";

export const PRINT_WORDS = [
  "Name", "Date", "Class",
  "Do-now", "Do-now / warm-up", "Exit ticket", "Feedback",
  "Partner A", "Partner B", "what I did well", "what I can do better", "what I will change",
  "Standard", "Standards", "Objective", "Objectives",
  "Learning target", "Learning targets", "Success criterion", "Success criteria",
  "Tick each box when you can do it.",
  "Agenda", "The week ahead",
  "points", "Choose all that apply.", "True", "False", "Word bank",
  "Vocabulary",
  // The family slip (data/family-slip.js)
  "For your family", "Ask your child", "From your child", "Teacher’s note", "Contact",
  "I made", "The hardest part was", "Ask me about",
  "Family reply", "Cut here and send back.",
  "We talked about this work.", "Please contact me.", "I have a skill or tradition to share.",
  "Comments, in any language",
];

const READY = {
  es: {
    "Name": "Nombre", "Date": "Fecha", "Class": "Clase",
    "Do-now": "Actividad inicial", "Do-now / warm-up": "Actividad inicial", "Exit ticket": "Boleto de salida", "Feedback": "Comentarios",
    "Partner A": "Compañero/a A", "Partner B": "Compañero/a B",
    "what I did well": "lo que hice bien", "what I can do better": "lo que puedo mejorar", "what I will change": "lo que voy a cambiar",
    "Standard": "Estándar", "Standards": "Estándares", "Objective": "Objetivo", "Objectives": "Objetivos",
    "Learning target": "Meta de aprendizaje", "Learning targets": "Metas de aprendizaje",
    "Success criterion": "Criterio de éxito", "Success criteria": "Criterios de éxito",
    "Tick each box when you can do it.": "Marca cada casilla cuando puedas hacerlo.",
    "Agenda": "Plan del día", "The week ahead": "La próxima semana",
    "points": "puntos", "Choose all that apply.": "Elige todas las que correspondan.",
    "True": "Verdadero", "False": "Falso", "Word bank": "Banco de palabras",
    "Vocabulary": "Vocabulario",
    "For your family": "Para su familia", "Ask your child": "Pregúntele a su hijo/a", "From your child": "De su hijo/a",
    "Teacher’s note": "Nota del docente", "Contact": "Contacto",
    "I made": "Hice", "The hardest part was": "Lo más difícil fue", "Ask me about": "Pregúntame sobre",
    "Family reply": "Respuesta familiar", "Cut here and send back.": "Corte aquí y devuelva esta parte.",
    "We talked about this work.": "Hablamos de este trabajo.", "Please contact me.": "Por favor, comuníquese conmigo.",
    "I have a skill or tradition to share.": "Tengo una habilidad o tradición para compartir.",
    "Comments, in any language": "Comentarios, en cualquier idioma",
  },
};

// { [English]: translation } for one language.
export async function printWords(code) {
  return { ...READY[code], ...((await getSetting("printWords")) ?? {})[code] };
}

// Inside a write(): changes = [{ code, english, text }].
export async function putPrintWords(tx, changes) {
  const store = tx.objectStore(SETTINGS_STORE);
  const all = { ...(await store.get("printWords")) };
  for (const c of changes) all[c.code] = { ...all[c.code], [c.english]: c.text.trim() };
  await store.put(all, "printWords");
}
