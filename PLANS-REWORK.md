# Plan: vocabulary and do-nows (2026-12-27, Jesse approved)

One step per conversation. To start one, clear the conversation (/clear) and
say: "Do step V1 from PLANS-REWORK.md." V3 needs V2; the others can go in
any order. When a step is done, record its decisions in DECISIONS.md, tick
it here, commit. (Earlier reworks are finished; see DECISIONS.md.)

## Each step

1. Mockup first if the screen is new or changes a lot; Jesse approves it.
2. Build, then Jesse tries it in the browser; fix what comes up.
3. Then, in the same conversation, update that area's tests: few and broad
   (the main path, Undo, student view, shortcuts), finding things by what a
   teacher sees. Shared steps live in tests/helpers.js. Run that spec in
   Chromium while working and in WebKit at the end; the full suite only
   before pushing.

## Steps

- [x] **V1. Room to answer** on do-nows and exit tickets: a menu with Writing
  lines (as now, the default) or Blank space (to sketch, diagram or
  brainstorm), like the one on assessment questions. Shows on the printed
  half-page slip.
- [x] **V2. Vocabulary list** on the folder (mockup first). Each entry is a
  word, a plain definition and a picture if wanted. It opens in its own
  window, like GRASPS and Learning goals; the cover shows just the words.
  Uses: a word wall page to print, a slide, and translations through the
  existing translation boxes.
- [x] **V3. Using the vocabulary.** (a) Do-nows and exit tickets: Room to
  answer gains Vocabulary: pick 3-5 of the folder's words, and the slip
  prints each with room to answer. One quick score or not graded, as now.
  (b) Assessments: "Add from vocabulary..." builds a matching question from
  the list.
- [x] **V4. Class checks on the timeline** (mockup first). A "Class checks"
  row under Do-nows and Exit tickets on the folder's timeline. A planned
  check sits on a class day and moves with the folder's schedule; Teach
  shows it that day with its button; once taken, its mark fills in (○ → ●).
  Checks that weren't planned can still be taken any time.
- [ ] **V5. Outline on the timeline** (mockup approved 2026-12-27:
  mockups/outline-timeline.html). An optional first draft of where classwork
  will go and how many days a project might take. A quiet "Outline" button
  at the right above the timeline shows or hides an Outline row above
  Classwork; off by default, and hiding it keeps the draft. It must work in
  an empty folder too (the timeline doesn't show there today).
  - Drag across empty days to draw a part, type its name, {key:Enter}. Drag
    to move it, its right edge for its days; the arrow keys, ⌫ and
    double-click (rename) work as on classwork. Parts don't overlap: a
    longer one slides later parts along; a shorter one leaves a gap.
  - Looks: gray italic words over a thin line ("Research · 4"), no boxes.
  - "+ Make classwork" on a selected part adds classwork with its name on
    its days; the part stays.
  - Only a guide: it never moves classwork, never shows on the Calendar or
    in Teach, and doesn't count toward the folder's days when scheduling.
    With it on, the folder's line says "5 class days · 12 outlined".
  - To settle while building: a shortcut for the button (O is Add
    objective), and drawing a part from the keyboard.

Why:
- A class check is a mark on the timeline, not a type of classwork: it only
  counts hands, so scoring, slips, scans, missing work and export don't
  apply to it.
- Do-nows stay one slip with one quick score. No matching or multiple choice
  in them, or they become a second assessment builder. Vocabulary in a
  do-now is quick recall or practice; to know who knows which words, use an
  assessment (scored by question).

## Later

- (Optional) "Push this folder's remaining days" for when materials aren't
  in yet, reusing how sub days push.
- Export all lesson plans as one long PDF.
