# Rework plan (temporary, started 2026-12-08)

Work through one step per conversation. When a step is done, record its
decisions in DECISIONS.md, tick it here, commit. Delete this file when all
steps are done.

To start a step, clear the conversation (/clear) and say:
"Do step N from PLANS-REWORK.md."

## Batch 1: bugs and small fixes

- [x] 1. Student notes (Classes → student panel): no special shortcut needed.
  The new-note box saves when you click or tab away (blank = nothing saved),
  and any note in the log can be edited later (click it, edit, click away
  saves; one Undo step). Keep ⌘/Ctrl+Enter working, but don't rely on it.
  Also: Print slips shows only for do-nows and exit tickets; Edit rubric
  shows only on classwork that has a rubric (never on a unit); class name box
  gets a made-up teacher example ("e.g. 7th – Ms. Rivera"); clearer wording
  for "Add it to folders…".
- [x] 2. Setup file with a standards pack didn't load in Chrome on Windows
  (reported secondhand, may be user error). Reproduce in Chrome: file picker
  accept list, MIME type on Windows, byte-order mark, line endings, error
  message shown when a file can't be read. Then: stars given to the whole
  class count toward each student's total.

## Batch 2: Plans as folders and pages

Idea (Jesse): Lightroom isn't intuitive to most teachers. Mimic physical
planning: a unit is a folder, classwork are pages inside it. Minimalist
"paper" look within the flat style rules (thin 1px lines, no shadows or
gradients): the unit is drawn as a folder (outline with a tab) whose cover
has the unit's info "written on it"; opening it shows its pages. A new
folder opens to one blank page prompting the first classwork. Timeline in a
natural spot (a strip across the top or bottom of the open folder).
Materials kept clearly separate and organized.

Master copies (Jesse): a unit's classwork is the master version. A unit can
be reused as a rough version for another grade (e.g. Fiber art: weaving,
sewing, knitting), and each copy is then edited freely: its own standards,
objectives, targets/success criteria. Lists show masters, not every copy;
each copy remembers what it was based on.

Standards scope: set on the unit (the folder cover); a page ticks which of
the unit's standards/targets it covers, labeled "Covers (from <unit>)".
Copying a page into a unit whose standards differ asks once: add them to
the unit, or drop them.

- [x] 3. Mockup only: a static HTML sketch of the shelf of folders, a closed
  folder cover, an open folder with pages and timeline, and the right
  panel. Jesse approves or adjusts before any building. No app code.
  (Approved 2026-12-08: mockups/plans-folders.html; details in DECISIONS.md.
  Old sorting folders are now shelves.)
- [x] 4. Data: "based on" link on copies, "Reuse unit for another grade…"
  (copies the unit and its pages), lists show masters only. Tests.
  (Done 2026-12-08: Shift+R in today's Plans; details in DECISIONS.md.)
- [x] 5–7 (one step, Jesse 2026-12-08). Build Plans to match
  mockups/plans-folders.html. Built 2026-12-08: open folder (timeline,
  sheets, materials, Close folder), right panel and full page, cover
  editing, Add existing with filters, standards prompt, "unit" wording on
  every tab. Details in DECISIONS.md ("Plans as folders, built").
  - [x] Fixes after trying it (2026-12-08): mockup left panel, no built-in
    shelves, drag folders onto/off shelves, drawing and key cap fixes;
    new tests/plans.spec.js (DECISIONS.md, "Plans fixes after trying it").
  - [ ] Still to do: update the Plans tests that broke (classwork,
    folders, guides, labels, multiselect, reuse, reuse-unit, scheduling,
    undo...) in one pass. Ask Jesse first.
    In progress 2026-12-09 (Jesse: folder design settled, fix the tests).
    Passing in Chromium: undo, grade-bands, calendar, multiselect, guides,
    rubrics, jobs (Day view jobs → Class view right panel), reuse,
    reuse-unit, folders. tests/classwork.spec.js is rewritten for the
    folder design; 8 of 15 pass. Left to fix there:
    - objectives test: no "Saved" status on the cover; poll the data instead.
    - duplicate test: check where "Duplicate folder" lands (path line), then adjust.
    - old-assignments test: the converted folder has no classwork; drop the "(1 classwork)" check.
    - new-target typing and target wording tests time out; find the step (#u-targets input).
    - stepping test: wait for the cover before reload.
    - Shift+P test: message is now "Slips are for do-nows, exit tickets and Feedback".
    Then: run labels and scheduling specs (not checked yet), run WebKit
    for all of these, then the full suite once.
- [ ] 8. (Optional, ask Jesse) "Push this unit's remaining days" for when
  materials aren't in yet, reusing how sub days push.

## Batch 3: success criteria

- [ ] 9. Setting in Setup: call them "Learning targets" or "Success
  criteria" (same data; success criteria read as standard-aligned "I can…"
  statements). Every label in the app follows the setting.
- [x] 10. Quick class check: a projected screen of the lesson's criteria;
  the teacher tallies hands for each (got it / almost / not yet). Saved per
  class and date; shows up in Data. Works for any quick group formative
  check. Visible in student view.
  Where it lives (Jesse, 2026-12-08): not Grades (that's per student, and
  hidden in student view). Taken from a new Schedule **Class** view; results
  in Data (Assignment view: each criterion's tally; Class overview: an
  insight line), maybe a one-line "Last check" on the sheet in Plans. A
  check goes with one classwork page (its criteria), today's page first.
  - 10a. Schedule → Class: one class on one day, the screen used while
    teaching (the Day view stays the all-classes overview and gets less
    crowded). Opened from a class name on the Day view or a key. Shows the
    folder (day N of M), that day's classwork with its success criteria,
    do-now/exit ticket questions, materials, jobs. Decided (Jesse): ←/→ =
    previous/next class today in bell order, Shift+←/→ = this class's
    previous/next meeting. The Day view keeps a short summary per class
    (time, folder and day, classwork titles); jobs, full materials and
    questions move to the Class view; the printed Roadmap is unchanged.
    The Class view is also where projected slides start (a Slides/Project
    button). Mockup first.
    Mockup ready for review (2026-12-08): mockups/schedule-class.html.
    [x] Built 2026-12-09 (DECISIONS.md, "Schedule → Class view"). No
    Project/slides button (Jesse: slides stay pictures to copy into
    Google Slides); V cycles Week/Month/Day/Class.
  - 10b. The quick class check itself, started from the Class view.
    [x] Built 2026-12-09 (DECISIONS.md, "Class check").
  - 10c. Results in Data (and Plans, if wanted).
    [x] Built 2026-12-09 (DECISIONS.md, "Class check results").

## Batch 4: student view

- [x] 11. Header toggle replaces light/dark (light/dark moves to Setup and a
  shortcut). Student view hides anything sensitive: grades, scores, data,
  graded work/scans, student notes, flags, per-student stars. Everything
  else (schedule, slides, plans, class checks, jobs, seating) still works.
  Leaving student view asks to confirm (starts on Cancel).
  [x] Built 2026-12-09 (DECISIONS.md, "Student view"). Jesse: class-wide
  data (averages, counts, spread) still shows on Data; Setup stays; Shift+X.

## Later

- [x] 12. Gradebook categories: each piece of work belongs to a category
  (Do-nows, Participation, Exit tickets...); Data/export gives one combined
  score per category per student for the official gradebook.
  [x] Built 2026-12-09 (DECISIONS.md, "Gradebook categories").
- [ ] 13. Export all lesson plans as one long PDF.
