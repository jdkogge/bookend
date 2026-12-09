// Student view: for showing the screen to a class (a projector, a shared
// screen). It hides anything about one student: grades and scores, graded
// work and scans, student notes and check-ins, flags, each student's stars.
// Class-wide numbers (averages, the spread of scores, class checks) still
// show, and so does everything else (schedule, slides, plans, jobs, seating).
//
// How it works:
// - <html data-student-view="on"> while it's on. index.html sets it before
//   the page draws, so a reload never flashes private things.
// - Anything with class "private" is hidden by CSS (base.css).
// - Pages that show more than that check isStudentView() as they draw, and
//   the page is drawn again when it changes ("studentviewchange").
// - Turning it on is instant; turning it off asks first (starts on Cancel).

import { confirmAction } from "./confirm.js";
import { announce, cantDo } from "./toolbar.js";

const KEY = "studentView";

export function isStudentView() {
  return document.documentElement.dataset.studentView === "on";
}

function apply(on) {
  if (on) document.documentElement.dataset.studentView = "on";
  else delete document.documentElement.dataset.studentView;
  try {
    if (on) localStorage.setItem(KEY, "on");
    else localStorage.removeItem(KEY);
  } catch {
    // can't remember; still switches for this visit
  }
  document.dispatchEvent(new CustomEvent("studentviewchange", { detail: on }));
}

export async function toggleStudentView() {
  if (!isStudentView()) {
    apply(true);
    announce("Student view: grades, notes, flags and each student’s data are hidden. {key:student-view} leaves it.");
    return;
  }
  const leave = await confirmAction({
    title: "Leave student view?",
    message: "Grades, notes, flags and each student’s data will show again. Stop sharing your screen first if students can see it.",
    confirmLabel: "Leave student view",
  });
  if (!leave) return;
  apply(false);
  announce("Left student view.");
}

// For shortcuts and buttons that would show private things.
export function hiddenInStudentView() {
  return cantDo("Hidden in student view. Leave it with {key:student-view} first.");
}
