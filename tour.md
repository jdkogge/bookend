<!--
The tour: short popups that show people around Bookended.

How to edit:
- "# App" is the tour of the whole app (from the welcome box, or
  Setup → Guides → Take the tour). Each other "# Page" is that page's
  tour, shown the first time the page opens.
- Each "## Heading" is one popup: the heading is its title, and the
  text under it is what it says. Keep it to a sentence or two.
  **bold** and *italic* work.
- Write keyboard shortcuts as {key:id}, for example {key:backup} or
  {key:Enter}, never as typed letters. They show as keys and follow
  any keys the teacher changes. The ids are in the ? list's code
  (src/views/*.js and src/main.js).
- The "@ ..." line says what the popup points at (leave it as it is
  unless you know CSS). With no "@" line, the popup sits in the middle.
  If what it points at isn't on the page yet, that popup is skipped,
  and shows once it's there (say, after a class is added).
- To change the order, move the "##" blocks. To remove one, delete it.
-->

# App

## A quick look around
Here are the main parts of Bookended. Press {key:ArrowRight} or {key:Enter} for the next tip, {key:Escape} to stop.

## Your pages
@ .app-tabs
Calendar, Teach, Plans, Students, Grades, and Data. Each tab has a key: {key:go-calendar} {key:go-teach} {key:go-classwork} {key:go-classes} {key:go-grades} {key:go-data}. Drag a tab to move it (or use Setup → Appearance).

## Actions and keys
@ .toolbar
Each page’s **actions** are in this row, with their keys. Press {key:cheatsheet} any time to see them all.

## Setup
@ .header-link[data-path="settings"]
Your school year, bell schedule, standards, flags and color labels. **Start here if the app is new** ({key:go-settings}).

## Undo
@ .undo-buttons
Any change can be undone ({key:undo}) until you close the tab.

## Your data stays here
**Everything is saved in this browser on this computer only**: no account, nothing sent anywhere. Another computer or browser starts empty. Back up now and then with {key:backup} or **Setup → Backup**, and load that file to move your work.

## That’s it
Each page has its own short tour the first time you open it. Turn tours off, or take this one again, in **Setup → Guides**.

# Calendar

## Your classes
@ .side-panel-left
Click a class to see only that one. ⌘-click (Ctrl on Windows) adds or hides one. **All classes** brings them all back.

## The calendar
@ .workspace-center
Units run across each class’s real meeting days with that day’s classwork. Drag classwork to move it. {key:calendar-toggle} switches week, month, and day. A class’s name on the Day view opens its day in Teach.

## The day
@ .side-panel-right
Click a day or class to see its plan: notes, materials, check-ins and jobs. **Print day…** ({key:calendar-print}) prints a roadmap for the day.

# Teach

## The timeline
@ .side-panel-left
The whole class from top to bottom, one block per section, sized by its minutes. During class a line shows where you are. Click a section to go to it.

## The script
@ .workspace-center
What happens in this class, step by step: what you say, cues, checks for understanding, jobs. {key:teach-add-step} adds a step, {key:teach-edit} changes the selected one, and typing a number sets its minutes. It belongs to this class's folder day, so it comes back the next time you teach it. {key:teach-go-to} goes to any class and day, past or far ahead. {key:teach-copy} copies it to your other classes; {key:teach-print} prints it, makes slides, or prints a slip for this class.

## Getting ready
@ .side-panel-right
Documents and preparation to tick off for this class, its jobs this week, who to check in with, and a day note.

# Plans

## Folders and classwork
@ .side-panel-left
**A folder holds one unit**: its lessons and other classwork. One-off classwork can stay outside a folder. **Search, filter, and add** classwork to folders ({key:classwork-add-to-folder}). Drag and drop to reorganize folders.

## The timeline
@ .timeline-grid
One row per piece of classwork, across class days D1, D2… {key:classwork-earlier} {key:classwork-later} move it; {key:classwork-shorter} {key:classwork-longer} make it shorter or longer.

## Details
@ .side-panel-right
Edit the selected classwork: notes, standards, scoring and color labels ({key:classwork-label}, then a number).

## Schedule it
@ .toolbar
**Schedule…** ({key:classwork-schedule}) puts a folder on your classes’ real days. Change the folder and every class updates.

# Grades

## To grade
@ .side-panel-left
Classwork that’s ready to grade, newest first.

## Grading
@ .workspace-center
Number keys enter grades. Add scans (PDFs or photos) with {key:grades-add-scans}, name each page’s student with {key:Enter}, and switch to the roster with {key:grades-view}.

## The student
@ .side-panel-right
Grades, any notes, and custom flags ({key:grades-flag}, then a number) for the current student.

# Data

## Pick a class
@ .side-panel-left
Choose a class, then a student or a piece of classwork.

## The class
@ .workspace-center
Every student’s scores, insights, and how the class is doing on each standard and “I can…” statement. Press {key:data-view} to cycle between class view, student view, and assignment view.

## Export and print
@ .toolbar
**Export grades…** ({key:data-export}) makes a CSV for your gradebook. **Print…** ({key:data-print}) prints what’s on screen, and in the Assignment view **Curve…** ({key:data-curve}) adjusts scores.

# Students

## Your classes
@ .side-panel-left
In grade order. {key:classes-new} adds a class; {key:Backspace} deletes the open one (it asks first).

**Try using {key:classes-new} to make a new class now.**

## Add students
@ .add-students
Type a name and press {key:Enter}, or paste a whole list.

## The roster
@ .roster
Click a student for their stars and notes. Shift-click selects several.

## Jobs
@ .class-jobs
Classroom jobs rotate every week by themselves; {key:classes-jobs} changes this week’s. Add new jobs and arrangements in Setup → Jobs.

# Setup

## Sections
@ .settings-page
Each line opens a section. The first time, work through the School calendar sections from top to bottom.

## Backup
@ #backup
Save everything as **one file**, or load a backup or setup file.

## Guides and tours
@ #guides
Turn guides and tours on or off, or take the tour again.
