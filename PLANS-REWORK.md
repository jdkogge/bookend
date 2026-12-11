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

- [ ] 1. Page order and Students. Tabs can be dragged to reorder in the
  header (plus a ↑/↓ list in Setup, so it works from the keyboard;
  remembered). Classes is renamed Students; the whole tab hides in student
  view. Also: make tests/helpers.js and move the repeated steps from the
  specs into it (the rename touches many specs anyway).
- [ ] 2. Schedule printing. Print day… makes only the Roadmap (no slides or
  slips; those move to Prepare). New Print week… and Print month… on full
  letter paper.
- [ ] 3. Prepare: mockup. A new page that replaces the Schedule's Class
  view: a script for one class on one day, in vertical time blocks that
  fill the whole class length (transitions, discussions, who is talking,
  timing, checks for understanding, cues, goals, what the teacher says).
  Needs one of Jesse's real scripts as a model (made-up names in the mockup).
- [ ] 4. Prepare: blocks. A script belongs to a folder day, so it comes back
  when the folder is taught again. Blocks can be selected, dragged, and
  resized; other blocks get pushed by default; Shift-drag cuts over them,
  like clips on a video timeline.
- [ ] 5. Prepare: copy, print, slips, slides. Copy a script to another
  class and change its timing. Print the script (a "program" for the
  class). Make slides… and Print slips… move here, only for the class being
  prepared; the slips menu is reorganized to be simpler. The Class view is
  retired.
- [ ] 6. Students. Double-click a student to open their panel as a full
  page. Daily notes can track behavior by day, printable as a dated log to
  help fill in escalation forms (IEP, 504...). No district form built in.
- [ ] 7. Data. Success criteria / learning target results over time as a
  climbing graph (keep "weakest"), plus more views: what the class did well
  and where it needs growth, to show students.

## Open questions (answer before the step that needs them)

- Step 2: what a printed week or month shows (classes × days grid, or a box
  per day), portrait or landscape.
- Step 3: is Prepare also the screen kept open while teaching (a "now" line;
  class check, materials, jobs, check-in move here), or only for planning
  and printing? Do the day's classwork pieces appear as starting blocks?
- Step 4: Shift-drag fully covering a block: delete it, or keep it at zero
  minutes?
- Step 5: copying to a class of a different length: stretch blocks to fit,
  or keep times? What feels overwhelming in Print slips now?
- Step 6: behavior notes as a tag on the existing daily notes, with
  "Print log…" for a date range?
- Step 7: graph from class checks, rubric scores on criteria, or both? Per
  class, per student, or both? Class-wide strengths visible in student view?

## Later

- (Optional) "Push this folder's remaining days" for when materials aren't
  in yet, reusing how sub days push.
- Export all lesson plans as one long PDF.
