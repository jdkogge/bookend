# Rework plan (temporary, started 2026-12-11)

Work through one step per conversation. When a step is done, record its
decisions in DECISIONS.md, tick it here, commit. Delete this file when all
steps are done. (The earlier rework, Plans as folders, is finished; its
decisions are in DECISIONS.md.)

To start a step, clear the conversation (/clear) and say:
"Do step N from PLANS-REWORK.md."

## How tests work in each step

1. Mockup first if the screen is new or changes a lot; Jesse approves it.
2. Build, then Jesse tries it in the browser; fix what comes up.
3. Then, in the same conversation, update that area's tests (the design is
   settled and the changes are fresh). Commit.
- Shared steps live in tests/helpers.js (open a page, make a folder, open a
  student, open a print box...). When a screen changes, fix the helper, not
  every spec.
- Find things by what a teacher sees (role and visible label) and check
  saved data; avoid CSS classes and panel nesting.
- Few, broad tests per feature: the main path, plus the rules that matter
  (Undo, student view hiding things, shortcuts).
- Tests for a screen being retired get test.fixme("replaced in step N")
  right away instead of failing.
- While working: only that area's spec, Chromium. End of step: same spec in
  WebKit. Full suite only before pushing.

## Steps

- [x] 1. Page order and Students. Tabs can be dragged to reorder in the
  header (plus a ↑/↓ list in Setup, so it works from the keyboard;
  remembered). Classes is renamed Students; the whole tab hides in student
  view. Also: make tests/helpers.js and move the repeated steps from the
  specs into it (the rename touches many specs anyway).
- [x] 2. Calendar printing. New Print week… and Print month… on full
  letter paper. (Print day… keeps Slides and Slips until step 5, when they
  move to Teach; Jesse, 2026-12-11.)
- [x] 3. Teach: mockup. A new page (Teach, key T) that replaces the Calendar's Class
  view: a script for one class on one day, in vertical time blocks that
  fill the whole class length (transitions, discussions, who is talking,
  timing, checks for understanding, cues, goals, what the teacher says).
  Needs one of Jesse's real scripts as a model (made-up names in the mockup).
- [ ] 4. Teach: the page, edited from the keyboard (split from 4a,
  Jesse, 2026-12-11). Heading, timeline panel, script, now line, right
  panel, student-view agenda, the no-script choices. A script belongs to
  one class on a folder day, so it comes back when the folder is taught
  again; with no folder, to that class and date. Steps and sections are
  added, changed, moved and resized with keys; growing pushes later blocks
  by default, with Shift it cuts into the next one.
- [x] 4a. Dropped (Jesse, 2026-12-11): no dragging or resizing blocks
  with the mouse. Typing each step's minutes with the number keys works
  better, and minutes can be moved from one step to another by retyping.
- [ ] 4b. Teach: on tables. Two new line kinds, Out and Away ("Out:
  pencils", "Away: pencils"), filled in with a table job like Job lines
  ("● Yellows put pencils away"). From them each section heading shows
  what's on the tables ("On tables: artwork, sleeves"), and so does the
  now step. A Preparation item can be marked "not with" another (pencils
  not with clay); a section where both would be out gets a small warning
  ("pencils still out"). No new mockup: shown in the script as it is.
- [ ] 5. Teach: copy, print, slips, slides. Copy a script to another
  class and change its timing. Print the script (a "program" for the
  class). Make slides… and Print slips… move here, only for the class being
  prepared; the slips menu is reorganized to be simpler. The Class view is
  retired, and Print day… then makes only the Roadmap.
- [x] 6. Students. Double-click a student to open their panel as a full
  page. Daily notes can track behavior by day, printable as a dated log to
  help fill in escalation forms (IEP, 504...). No district form built in.
- [x] 7. Data. Success criteria / learning target results over time as a
  climbing graph (keep "weakest"), plus more views: what the class did well
  and where it needs growth, to show students.

## Answers so far (Jesse, 2026-12-11)

- Step 2: Print week and Print month are a classes × days grid, landscape.
- Step 3, the model script: setup/sample-class-script.pdf (git-ignored,
  personal; the mockup uses made-up names). How it's built:
  - Heading: the day's title, the class(es) and total minutes (46).
  - An overview: each section with its minutes (Do now 7, Artwork
    transition 4, Success criteria check-in 7, Group check-in 8, Feedback
    transition 4, Feedback 14, Conclusion 2). Transitions are in italics.
  - Two checklists: Documents (do-now slip, success criteria slip,
    feedback slip) and Preparation (colors on tables, slides, schedule on
    the board...), ticked as they're done.
  - Then each section (a big block) holds smaller steps (small blocks),
    nested in bullets. Many steps carry their own minutes, and they add up
    to the section's minutes. The steps are a mix of what the teacher says
    (in quotes), cues ("Attention getter", "When I say go"), checks for
    understanding (CFU), pauses, and jobs ("X will pass out artwork
    trays", "X will collect do-nows"). The X's could be filled in from
    that week's jobs.
- Step 3: Teach is also the screen kept open while teaching (a "now"
  line; class check, materials, jobs and check-in move here from the Class
  view), and any day can be opened ahead to prepare it.
- Step 3/4: blocks come in two sizes: sections (big blocks, which may start
  from the day's classwork) filled with steps (small blocks).
- Step 4: a block fully covered by a Shift-drag is deleted, and the message
  line at the top (where Undo messages show) says so; Undo brings it back.
- Step 3 mockup (approved, mockups/teach.html): timeline of sections only, in a foldable left panel; Documents and Preparation per class (ticks per meeting), Preparation merges Materials; student view shows the agenda, also a slide in step 5.
- Step 4 (Jesse, 2026-12-11): one script per class (7A and 7B can differ;
  copy and adjust, e.g. longer independent work for a longer class). Line
  kinds: the small word in the margin picks the kind; typing "say:" (etc.)
  at the start of a line switches it.
- Step 4b (Jesse, 2026-12-11): track what's on the tables and warn on clashes, e.g. pencils put away while working with clay. Its own step after 4, since step 4 doesn't need it.
- Step 5: copying to a class of a different length keeps the times. Print
  slips today shows too many choices in one view: use drop-down menus
  instead (no Shift-click to pick several).
- Step 5 (Jesse, 2026-12-11): copy both ways: "Copy to…" from a script
  (ticked classes; same folder day, else that class's meeting on the date;
  replacing asks) and "Copy from…" on a day with no script. Teach's Print…
  slips: one drop-down, one slip at a time with its sheet count. The Class
  view's "Add on this day" buttons are not kept (the Day view and Plans add
  those). The printed program: mockup first (mockups/teach-print.html).
- Step 5 change (Jesse, 2026-12-11): Teach's Print… slips are a checklist
  after all, not a drop-down: it lists only the class shown on that day, so
  it stays short.
- Class check change (Jesse, 2026-12-11): a class check covers the folder
  running that day (all its learning targets, no objective rows), not one
  piece of classwork, so a day's check shows where the class is on the
  whole folder; no folder, no class check. Results by folder target in
  Data → Class overview and beside each target on the folder's cover.
- Step 6: behavior notes are the existing daily notes, changed so that all
  of one student's notes can be seen together and exported (a date range).
- Step 7: two graph modes. (a) Tick objectives → one line per criterion in
  them. (b) Tick criteria → one line per level (got it / almost / not yet).
  Class-wide only (class checks are a class tally, never per student), and
  visible in student view. A short note on the page: hand-raise tallies can
  be skewed when students raise hands twice or not at all.

## Vocabulary and do-nows (planned 2026-12-27, Jesse approved)

One step per conversation. To start one, say: "Do step V1 of the vocabulary
and do-nows plan in PLANS-REWORK.md." V3 needs V2; the others can go in any
order.

- [ ] **V1. Room to answer** on do-nows and exit tickets: a menu with Writing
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
