# How to change Bookended with AI

Bookended was made by a teacher working with Claude, an AI from Anthropic. You can
change it the same way: describe what you want in plain words, and the AI writes
the code. You don't need to know how to program.

This guide uses **Claude Code**, which is part of the Claude desktop app. Other
AI coding tools (Cursor, GitHub Copilot, and others) work in a similar way.

---

## Before you start: keep student information private

- **Never paste or upload real student names, grades, backups, or scans into an
  AI tool.** The AI only needs the code. Your Bookended data stays in your browser
  and isn't in this folder.
- When you test your changes, use made-up classes and names.
- Check your school's or district's rules about AI tools before you begin.

---

## What you need

- A Mac or Windows computer.
- A paid Claude plan (Pro or higher). Claude Code isn't included in the free plan.
- About 30 minutes the first time.

---

## Step 1: Get the code

1. On Bookended's About page, click **Download the source code**.
2. Open the downloaded file (`bookended-source.zip`). Your computer unzips it into
   a folder called **bookended**.
3. Move the **bookended** folder somewhere easy to find, like your Documents folder.

## Step 2: Install the tools (one time only)

1. **Node.js** runs Bookended on your computer while you work on it.
   Go to **nodejs.org**, download the version marked **LTS**, and install it
   like any other program (keep the default choices).
2. **The Claude desktop app.** Download it from **claude.com/download**,
   install it, open it, and sign in.
3. **Windows only:** if Claude later says "Git is required", install
   **Git for Windows** from **git-scm.com** (keep the default choices).

## Step 3: Open Bookended in Claude Code

1. In the Claude app, click the **Code** tab at the top of the sidebar.
2. In the row under the message box, click the first button and choose the top
   entry under **Local**.
3. Click the folder button next to it, choose **Open folder…**, and pick your
   **bookended** folder.

## Step 4: See Bookended running

Type this message and press Enter:

> Read CLAUDE.md and HOW-TO-CHANGE-BOOKENDED.md. Then install what Bookended needs
> and start it so I can see it.

Claude will ask before running commands on your computer. Read what it wants to
do, and click to allow it. When it's done, Bookended opens in a browser view. This
is your own copy, with its own empty data.

## Step 5: Ask for a change

Describe what you want, like you'd explain it to a helpful colleague:

> On the Classes tab, I'd like a "Seating chart" button that shows the roster as
> a grid of desks I can drag students between.

> Add a "Late" status next to Missing and Absent in Grades, shown as L in the
> export.

Good habits:

- **One change at a time.** Try it, then ask for the next one.
- **Say what you see.** "The button is there but nothing happens when I click it"
  helps Claude fix things quickly.
- **Ask questions.** "Why did you do it that way?" or "Explain that in plain
  words" are always fine.
- **Ask Claude to run the tests** after a change. Bookended comes with tests that
  check it still works in Chrome and Safari.
- **Save as you go.** Ask Claude to "commit this change with a short
  description". That saves a checkpoint you can go back to.
- **Undo a bad turn.** "Undo the last change" or "go back to the last
  checkpoint" both work.

## Step 6: Use your changed version

- While Claude Code is running Bookended, you can use your copy in the browser view
  or at the address Claude gives you (it starts with `http://localhost`).
- Your changed copy keeps its data separately from the Bookended you use online.
  To move your classes and grades over, use **Settings → Backup**: export in one,
  import in the other.
- To put your version online for yourself or others, ask Claude:
  > Help me publish my version of Bookended for free with GitHub Pages.

## Sharing what you made

Bookended is open source under the MIT license (see the LICENSE file): you may
use, change and share it. If you build something other teachers would like, share
it with them, or with the people who made Bookended.

---

## What's in this folder (for the curious)

- **CLAUDE.md**: the project brief. It describes what Bookended is and its rules
  (for example: student data never leaves the computer). Claude reads it first.
- **DECISIONS.md**: every design decision, area by area. Claude reads the part
  it needs before changing something. When you make a big decision, ask Claude
  to add it there.
- **about.md**: the text of the About page.
- **src/**: the app's code. **tests/**: the automatic checks.
- **LICENSE**: the MIT license.
