# Bookended

(First called Grading Studio. The project folder, the IndexedDB name "grading-studio", and the "app" mark inside backup/setup files keep the old name so existing data and files still work.)

A free, local-first web app that helps a teacher plan lessons and assessments, grade scanned student work quickly, and see class data. Think "Lightroom for student work": a catalog of classes and assignments, a film-reel grading view, flags and ratings, and fast keyboard shortcuts.

## Audience
- Any teacher, any subject, any school or district. Nothing about a particular school, district, state, or subject is built into the app. Those details come from the teacher's own settings, setup files, and standards packs.
- Teachers are busy and mostly not technical. Setup must be quick, wording plain, and defaults sensible.
- Shared publicly: MIT license (LICENSE, "Copyright (c) 2026 Jesse Kogge"), a README for teachers and free static hosting still to come.

## Who works on this code
- Bookended was made by a teacher working with an AI coding assistant, and is meant to be changed the same way: by teachers who are not professional developers (see HOW-TO-CHANGE-BOOKENDED.md). Explain decisions briefly in plain language, keep code simple and readable, avoid unnecessary dependencies.
- The first user's own setup is the first real use and a good test of the general design, but it must not shape the app into a school-, district- or subject-specific tool.
- Lightroom's vocabulary and mental model are used where they fit (catalog, film strip, loupe, compare, flags, ratings).
- If a CLAUDE.local.md exists, it holds the current developer's personal notes (their school, setup, preferences). It is never committed or shared.

## Hard constraints
- Static, client-side only. No backend, no accounts, no analytics, and no network request that carries student data. Free libraries only, no paid APIs.
- Must work in current Safari (macOS) and current Chrome (Windows). Feature-detect and degrade gracefully. Safari lacks the File System Access API and Chrome's built-in Translator API, for example.
- Data stays on the device. Store in IndexedDB. Provide one-click export/import of the whole workspace as a single file, for backups and for moving between computers. Browsers (Safari especially) can clear site storage, so remind the user to back up periodically.
- No school-, district-, state-, or subject-specific data in the app code. Such data ships only as optional packs (standards) or lives in the user's own files (setup files).
- Keeping scans is optional per assignment: store them in the app, or keep only scores and re-open the PDF from the user's own storage when needed.
- Keyboard-first. Every common grading action has a shortcut, shortcuts are customizable, and a cheat sheet opens with the ? key.
- Reports are generated client-side as PDFs.
- Basics: visible focus states, readable contrast, usable at 125% zoom.

## Look and feel
- Minimalist, borderline ASCII/terminal-inspired, but still easy to read. Flat design: no shadows, gradients, rounded-corner cards, or decorative icons. Use text labels and simple glyphs (▸ ● ○ ✓) instead of icon sets.
- Structure comes from thin 1px borders and spacing. Panels are outlined boxes. Box-drawing characters (─ │ ┌ ┐) can be used for dividers and headers, but only as decoration (CSS or aria-hidden) so they don't clutter screen readers.
- Type: a simple serif that is not monospace, with a slightly typewriter or technical feel. Define it in one CSS variable (--font-body) so it is easy to swap later. Use a system serif stack by default (for example Iowan Old Style, Palatino, Georgia, serif). Do not load fonts from a CDN. If a custom font is added later, bundle it with the app. Use tabular numerals for scores and data.
- Keyboard shortcuts display as small bordered keys.
- Color: near-monochrome. Light theme is an off-white background with near-black text and gray borders. Dark theme is a near-black background with off-white text and gray borders. Use one restrained accent, sparingly. Flags are the only place with real color, and each flag also has a letter or shape so it is not color-only.
- Light/dark toggle in the header. Default to the system setting (prefers-color-scheme), then remember the user's choice. Define every color as a CSS variable so both themes stay in sync, and check contrast in both.
- Calm and dense: generous whitespace, one consistent spacing scale, left-aligned text, small uppercase labels for section headings.
- In the grader, the student work is the focus and the interface recedes. Show page images on a neutral gray surround in both themes so color judgments (of artwork especially) aren't distorted.
- Printed reports and PDFs use the same type and thin borders but are always light-themed.

## How to work
1. Read this file. Before changing an area, read its entries in DECISIONS.md (search for the area's name).
2. For bigger features, ask clarifying questions and propose a short plan first; wait for approval.
3. Build in small steps. After each, say how to run and test it.
4. While working, run only the tests for the area being changed; run the full suite (npx playwright test) once before pushing.
5. Commit to git after each working step. Push only when asked.
6. Record decisions in DECISIONS.md (dated). Only rules that apply everywhere go in this file.

## Rules for the code (everywhere)
- Stack: Vite + plain JavaScript, no UI framework; idb for IndexedDB; Playwright (Chromium + WebKit) for tests; hash routes (#/calendar). Code file names keep old names (calendar.js = Schedule, classwork.js = Plans, settings.js = Setup).
- Replace element contents with fill() from ui/dom.js, never replaceChildren. Build elements with h(); never pass an array to element.append() (it prints as text).
- Every save goes through write() in data/db.js: one write() = one Undo step, and deletions are noted for merging backups. Deleting something deletes what belongs to it in the same write().
- Every common action has a shortcut, listed in its page's cheatSheet (a test checks). A shortcut that can't act yet calls cantDo(message) from ui/toolbar.js to say why and what to do; it never does nothing silently.
- Shortcuts named in text are written {key:id} (a shortcut id, or a key name like Enter) and shown with keyed(), keyCaps() or keyText() from ui/dom.js; cantDo, announce and confirm messages accept {key:id} too. Never type a shortcut's letter into text (a test checks), so keys look the same everywhere and follow customized shortcuts.
- A box that adds or saves one entry (a note in a log) saves on Enter; Shift+Enter is a new line (enterSaves() in ui/dom.js). Long autosaving fields keep Enter as a new line. Deleting an item in a list is a × that shows on hover or focus.
- Anything about one student (scores, scans, notes, check-ins, flags, their stars) is marked private (class "private", or private: true on a page or action) so student view hides it (ui/student-view.js). Class-wide numbers can show.
- Confirmations start on Cancel. One-line boxes for any name (a student's, a flag's, a class's) are nameBox() from ui/dom.js, so Safari doesn't offer Contacts (a test checks).
- Colors are CSS variables, checked for contrast in both themes. Printing is always light.
- Tests start from tests/fixtures/storage.json (guides off, About and welcome already seen); only the tests for those features turn them back on. Examples and test data use made-up names, never anything from setup/.
- Nothing personal in committed files (personal notes live in CLAUDE.local.md; setup/, backups and scans are git-ignored). Git: push only main, never the old-history branch.

## Out of scope for now
- OCR or handwriting recognition of student work.
- Accounts, cloud sync, multi-user features, and a family-facing class page. These need district privacy decisions first.
- Google Drive integration.
- Any feature that sends student work to an external service.

## Milestones (details in DECISIONS.md)
1. Foundation ✓: themes, classes and rosters, schedules (regular, A/B or block, rotations), standards and targets, units and classwork, rubrics, scheduling, stars, sub days, folders, Schedule week/month/day.
2. Rubric library (reuse rubrics across classwork). Rubrics are digital only.
3. Grader ✓ (steps 1–4: keyboard grading, scans and pages, naming pages, flags, full screen); step 5 left: more storage options (USB, later Google Drive).
4. Data: per-student and class views, trends, CSV export (export ✓; more views to come).
5. Assignment report PDFs and a translation toggle for text.
6. Later: compare view, assessment blueprint, criterion-across-class grid.
7. Sharing: README for teachers (license ✓, hosting ✓ at bookended.app).

## Open questions
- Whether to request a Young Audiences, Inc. license to bundle full NCAS performance standards before going public.
- How standards packs map levels (e.g. NCAS high school Proficient/Accomplished/Advanced) to class grades.
- A real Aspen gradebook import sample (for an Aspen CSV preset).
- Privacy guidance to include in the README for teachers in other districts.
