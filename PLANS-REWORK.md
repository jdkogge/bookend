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
- [ ] **V2. Vocabulary list** on the folder (mockup first). Each entry is a
  word and a plain definition; a picture maybe later. It opens in its own
  window, like GRASPS and Learning goals; the cover shows just the words.
  Uses: a word wall page to print, a slide, and translations through the
  existing translation boxes.
- [ ] **V3. Using the vocabulary.** (a) Do-nows and exit tickets: Room to
  answer gains Vocabulary: pick 3-5 of the folder's words, and the slip
  prints each with room to answer. One quick score or not graded, as now.
  (b) Assessments: "Add from vocabulary..." builds a matching question from
  the list.
- [ ] **V4. Class checks on the timeline** (mockup first). A "Class checks"
  row under Do-nows and Exit tickets on the folder's timeline. A planned
  check sits on a class day and moves with the folder's schedule; Teach
  shows it that day with its button; once taken, its mark fills in (○ → ●).
  Checks that weren't planned can still be taken any time.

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
