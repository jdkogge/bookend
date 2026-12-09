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
- [ ] 5–7 (one step, Jesse 2026-12-08). Build Plans to match
  mockups/plans-folders.html and its DECISIONS.md entries (2026-12-08). Words
  on screen: folder (was unit), classwork, shelf (was sorting folder); no
  "unit" left on screen anywhere in the app. Stored names stay.
  Already done (uncommitted work committed as "step 5 in progress"):
  shelf grid and Shelves left panel (All folders, built-in ◇ smart shelves,
  own shelves, smart shelves), the cover (title, grade, big idea typed on
  it; stack of sheets opens it), path line, Esc / M zoom flow remembered in
  classworkSelection.level, setPanels() in ui/layout.js, Plans wording.
  Still to do:
  - Open folder: timeline on top (draggable bars, quick-check row, weeks),
    classwork sheets, blank first sheet, materials checklists, Close folder
    strip; right panel and full-page classwork with every current classwork
    feature (scoring, dates by class, jobs, labels, print slips), Type as a
    dropdown at the top.
  - Cover: edit objectives, standards and targets on the cover (now they
    still live in the old unit editor).
  - Adding classwork: Add existing (search, filters up front), the
    standards add/drop prompt, shelves as a compact filter row.
  - "Unit" wording on other tabs (Schedule, Data, guides, Setup → Jobs).
  - Tests: many Plans tests still fail from the step 5 changes. Leave them
    until the build is done, then fix them in one pass (ask Jesse first).
  - DECISIONS.md entry; tick this step.
- [ ] 8. (Optional, ask Jesse) "Push this unit's remaining days" for when
  materials aren't in yet, reusing how sub days push.

## Batch 3: success criteria

- [ ] 9. Setting in Setup: call them "Learning targets" or "Success
  criteria" (same data; success criteria read as standard-aligned "I can…"
  statements). Every label in the app follows the setting.
- [ ] 10. Quick class check: a projected screen of the lesson's criteria;
  the teacher tallies hands for each (got it / almost / not yet). Saved per
  class and date; shows up in Data. Works for any quick group formative
  check. Visible in student view.

## Batch 4: student view

- [ ] 11. Header toggle replaces light/dark (light/dark moves to Setup and a
  shortcut). Student view hides anything sensitive: grades, scores, data,
  graded work/scans, student notes, flags, per-student stars. Everything
  else (schedule, slides, plans, class checks, jobs, seating) still works.
  Leaving student view asks to confirm (starts on Cancel).

## Later

- [ ] 12. Gradebook categories: each piece of work belongs to a category
  (Do-nows, Participation, Exit tickets...); Data/export gives one combined
  score per category per student for the official gradebook.
- [ ] 13. Export all lesson plans as one long PDF.
