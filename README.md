# Claude-Obsidian

An Obsidian plugin for studying, data analytics and everyday note workflows. The AI features use **Claude** or a free local **Ollama** model. Everything else works offline with no API key.

Works on desktop and mobile (Ollama is desktop only). Built with the native Obsidian API only: no React and no Node `fs`.

## Features

### AI (Claude API or Ollama)
| Command | What it does |
|---|---|
| **AI: Open chat panel** (💬 ribbon) | Chat in the sidebar. Pick the context: the *current note*; the *note + linked notes* (open a folder index note and the chat sees the whole folder, up to 12 linked notes sharing a fixed size budget); the *whole vault* (the most relevant notes, ranked by keyword); the *daily log* (see below); or *no notes*. |
| **Log chat** (button in the chat panel) | Summarizes the chat into one entry in today's daily note: a one-line title in the index and a short detail block. |
| **AI: Summarize, tag and link current note** | Adds an `[!summary]` callout under the frontmatter, merges tags into the frontmatter (preferring **tags you already use** in the vault, up to *Max tags*), and links related existing notes. Run it again to replace the old summary. |
| **AI: Make flashcards and quiz** | Adds a `## Flashcards` section to the note itself, tagged `#flashcards/<class>` (from the note's `class` property), so Spaced Repetition shows one deck per class. Running it again only adds new questions. A setting switches back to a separate `Flashcards/<note> - Flashcards.md` note. |
| **AI: Explain selected code** | Select SQL, pandas, R or Excel code and run this (or right-click → *AI: explain code*). You get a step-by-step explanation, things to watch out for, and a practice idea. |
| **AI: Analyze selected data / a CSV file** | Gives column types, quick stats, insights and a suggested next query. |

### Data tools (offline)
| Command | What it does |
|---|---|
| **Convert selection (CSV/JSON) to Markdown table** | Detects CSV, TSV or semicolon-separated text, or a JSON array of objects. Follows RFC-4180 quoting, escapes `\|`, stringifies nested JSON, and pads columns to line up. Bad input shows a notice and leaves the note unchanged. |
| **Paste clipboard (CSV/JSON) as Markdown table** | Same conversion, taking the text from your clipboard. |
| **Search code snippets** | Searches every fenced code block in the vault. Filter by language with the pills (`sql`, `python`, …). **Enter** copies the snippet, **Shift+Enter** opens the note at that block. The index is cached and refreshed when files change. |

### Productivity (offline)
| Command | What it does |
|---|---|
| **Quick log entry** | Opens a small popup with a category and a text box. Enter appends `- 2026-12-08 22:05 \| [Study] text` to your log file, creating the file if it's missing. Assign it a hotkey. |
| **Batch update frontmatter in a folder** | Pick a folder, then add/set, rename or delete a property. A **live dry-run count** ("Will update 24 of 30 notes") shows before you confirm. List properties like `tags` get new items merged in and never lose existing ones. Other properties are skipped unless *Overwrite existing* is on. |
| **Log session entry to today's daily note** | Type a title and an optional detail. The title goes in an `## Index` list at the top of today's note (`- 14:05 — [[#Title]]`) and the detail goes under `## Detail` at the end. The rest of the note is left as it is. Anything that looks like an API key or token is replaced with `[redacted]`, and so are the keys saved in this plugin's settings. |
| **Build or update folder index note** | Pick a folder (or right-click it → *Build or update index note*). Creates or refreshes `Folder/Folder.md`: a link to every note in the folder, each with a one-line description. Only the block between the two `folder-index` markers is rewritten, so your own text in that note stays. |
| **Vault consolidation report** | Writes `Vault Consolidation Report.md`: numbered copies (`Name 2` next to `Name`), very short notes, and notes with no links in or out. It only lists them. Nothing is merged or deleted. Running it again rewrites the same note. |
| **Carry forward unfinished tasks** (📅 ribbon) | Finds your most recent daily note before today and copies its `- [ ]` tasks (subtasks keep their indentation; tasks inside code blocks are skipped) under `## Carry-Forward` in today's note. Today's note is created if needed, and duplicates are skipped. Optionally marks the old tasks as `- [>]`. |

### Job search
Works with application notes that have `type: application` (company, role, status, applied, source, location, `## Timeline`…).

| Command | What it does |
|---|---|
| **Open job search analytics** (📊 ribbon) | Live view: applications sent, response and interview rates, median days to a reply, and breakdowns by source, role type, location and month, with a date-range filter. **Save as note** writes a snapshot to `Dashboards/`. |
| **Show application follow-ups** | Status-bar count plus a list of applications whose next step is due or that have gone quiet for N days (default 14). Open, *Contacted today* (logs it) or *Snooze 7 days*. |
| *(automatic)* Status timeline | When you change an application's `status`, `stage` or `next_step`, a dated line like `- 2026-12-09: status applied → interviewing` is added to its `## Timeline`. Can be turned off. |
| **Find duplicate applications** | Flags the same company + role in the same hiring cycle (also warns when you create one). |
| **AI: New application from job posting** | Paste a posting → a complete application note in your vault's format, with skills linked to your skill notes, competencies, and a 1–5 fit score with reasons. **AI: Score fit** does the same for an existing note. |
| **Suggest STAR stories for this job** | Ranks your `type: story` notes against the job (competencies, keywords, strength), then the AI picks 3 with a reason and an opening line. Writes `## Suggested stories`. |
| **Story gap report** | Which competencies jobs keep asking for that your story bank covers weakly or not at all → `Dashboards/Story Gaps.md`. |

### Study
| Command | What it does |
|---|---|
| **AI: Clean up lecture note (with preview)** | Turns raw lecture text into headings, bullets, key terms and callouts. A side-by-side preview shows what % of the original's words survived and warns (listing missing words) below 85%. The raw text is kept in a folded callout. |
| **Quiz me on this note's flashcards / on a deck** | A quiz modal for `Question::Answer` cards: Space shows the answer, 1 = got it, 2 = again (comes back a few cards later), with a summary of misses. |
| **AI: Exam prep pack for a class** | Gathers the class note, its folder and every note whose `class` links to it, asks what the exam covers, and writes a study guide: what to know (with source links), likely questions, practice problems with folded answers, weak spots, and flashcards. |
| **Open grades & GPA** | Classes by term with editable grade/credits cells (saved to the class note), term and cumulative GPA, plus "what do I need on the final?" and "what GPA do I need next term?" calculators. Classes without `credits` count as 3. |

### Career & portfolio
| Command | What it does |
|---|---|
| **Open skills evidence matrix** | For each `type: skill` note: projects, stories and classes that link to it (proof) vs. how many applications ask for it. Proven / thin / no proof, with next moves. |
| **AI: Resume bullets from this project** | 3 resume bullets (action verb, tools, impact; placeholders like `[X%]` instead of invented numbers) added to `Resume Bullet Bank.md`. **Insert resume bullet from bank** searches and inserts one at the cursor. |
| **AI: Portfolio README from this project** | A recruiter-friendly README drafted only from the project note, saved next to it and copied to the clipboard. |
| **AI: Draft LinkedIn post from this note** | Pick a style (project showcase, lesson learned, milestone, tips, or let the AI choose) and get a post drafted only from the note, or only from the selected text. Emails, phone numbers and private properties like `salary` and `contact` are never sent. Saved to `LinkedIn Drafts/` with 3 alternative opening lines, hashtags, warnings for length and placeholders, and a pre-posting checklist. The post is copied to your clipboard. Set *About you* in settings for better voice. |
| **Refresh current / all projects from GitHub** | Updates a project note's `## GitHub` section (description, languages, last push, open issues/PRs, recent commits) from its `repo` property. |

### Vault upkeep
| Command | What it does |
|---|---|
| **Review stale tasks** | One at a time through overdue tasks (📅/⏳ in the past) and tasks untouched for N days: Done (✅ date), due next week, Drop (`[-]` ❌ date), Skip, Skip note, Open. Uses the Tasks plugin format. |
| **AI: Sort inbox** | Suggests a folder, type and properties for each inbox note, using your real folders and each type's usual properties. Change the folder, then Accept (moves it, updates links, never overwrites properties) or Skip. |
| **Check note properties** | Checks required keys, allowed values (your status lists), dates and number ranges per type, with one-click fixes for the obvious ones. Rules are editable JSON in settings. |
| **Update weekly review stats** | Adds `## 📊 Week in numbers` to the weekly note: applications sent, status changes, interviews, tasks completed, projects worked on, lecture notes per class. |

### Daily log, index notes and AI agents

These three features follow one rule: **a short index first, the detail only when it is needed.** That keeps a vault easy to scan for you, for the chat panel, and for an outside agent such as Claude Code that reads the vault as plain files.

- **Daily log.** Each daily note starts with an `## Index` of one line per work session. The chat's *Daily log* context sends the index lines of the last 14 daily notes, then the full text of only the (at most two) days whose index matches your question. Daily notes with no index contribute their first 200 characters.
- **Folder index notes.** The description on each line comes from the note's `description` or `summary` property, else its AI summary, else its first line of ordinary text. A subfolder that has its own index note is listed as one link to that note, so large folders stay readable.
- **Consolidation.** Fewer, better-linked notes are easier to search than many small ones. Use the report to decide what to merge into an existing note.

To point an agent at the vault, tell it to read a folder's index note first and open only the notes it needs, and to check the `## Index` of recent daily notes before reading a whole day.

```markdown
## Index
- 09:40 — [[#Fixed CSV quoting bug]]
- 14:05 — [[#Drafted pricing page]]

## Detail
### Fixed CSV quoting bug
- Quoted commas were split into two columns. Fixed in the parser.
### Drafted pricing page
- First draft done. Still open: annual discount.
```

## Install (no terminal needed)

**Option A — BRAT (easiest, auto-updates):**
1. In Obsidian: *Settings → Community plugins → Browse*, install and enable **BRAT**.
2. Run the command *BRAT: Add a beta plugin for testing* and paste `Danorete/obsidian-plugin`.
3. Enable **Claude-Obsidian** in *Settings → Community plugins*. BRAT keeps it updated when new releases come out.

**Option B — manual download:**
1. Open the [latest release](https://github.com/Danorete/obsidian-plugin/releases/latest) and download `main.js`, `manifest.json` and `styles.css`.
2. Put them in `<your vault>/.obsidian/plugins/claude-obsidian/` (create the folder; `.obsidian` is hidden — on Mac press `Cmd+Shift+.` in Finder to show hidden files; on Windows tick *View → Hidden items*).
3. Restart Obsidian and enable **Claude-Obsidian** in *Settings → Community plugins*.

### Publishing a release (maintainer)
Bump `version` in `manifest.json`, `package.json` and `versions.json`, merge to `main`, then create a tag with the same version (e.g. `0.4.0`, no `v`) — on GitHub: *Releases → Draft a new release → Choose a tag → type 0.4.0 → Publish*. The **Release** workflow builds and attaches the three files automatically.

### Building from source (developers)
```bash
npm install
```
```bash
npm run build
```
For live development, symlink this folder into `.obsidian/plugins/claude-obsidian`, run `npm run dev`, and use the *Hot Reload* plugin.

### Projects & GitHub
| Command | What it does |
|---|---|
| **Open project dashboard** (▦ ribbon) | A live sidebar board of your project notes (the configured folder, or auto-detected from `type: project` notes). Cards are grouped by the `status` property (default order *Active → Blocked → Shipped*; others go under *Other*), sorted by `priority` (high/medium/low or 1/2/3), and show a progress bar from `- [ ]` / `- [x]` tasks (`[-]` cancelled and `[>]` forwarded don't count). Click a card to open it (Ctrl/Cmd-click for a new tab), click a group title to collapse it. Updates automatically as you edit. Optionally hide the last group (Shipped). |
| **Import GitHub repo / PR / issue as a note** | Paste a URL (or `owner/repo`, `owner/repo#12`) and get a note in `GitHub/` with frontmatter (`url`, `repo`, `type`, `status`, `created`), key facts (stars, language, topics — or branch, +/− lines, changed files, reviewers for PRs), the description or README, and a `## Review Notes` section. Importing the same URL again opens the existing note. The note layout is a customizable template in settings. Public repos need no token; add a read-only personal access token for private repos and higher rate limits. |

Example project note:
```markdown
---
status: Active
priority: high
---
- [x] Collect data
- [ ] Clean data
- [ ] Build dashboard
```

## AI setup

**Claude:** create a key at <https://console.anthropic.com> (billed separately from a Claude.ai subscription) and paste it in settings. Haiku is the cheapest model and is good enough for tagging and flashcards.

**Ollama (free, local):** install from <https://ollama.com>, run `ollama pull llama3.1`, choose *Ollama* as the provider. If you get a 403 error, let Obsidian talk to Ollama by starting it with:

```bash
OLLAMA_ORIGINS="app://obsidian.md*" ollama serve
```

## Privacy

Data leaves your computer only when you run an **AI** command or send a chat message, and only to the provider you chose: Anthropic, or your own machine for Ollama. What's sent is what the command needs: the current note (and, in *Note + linked notes*, the notes it links to), the top-matching notes, recent daily notes (*Daily log*), your selection, a CSV sample, a class's notes (exam prep), your story list (story matcher), or inbox notes plus your folder names (inbox sorter). **Log chat** sends the chat itself to get a summary. The GitHub features only contact api.github.com, and only when you run them. Every other feature is fully offline. Your API key and GitHub token are stored in `.obsidian/plugins/claude-obsidian/data.json`, so don't commit or publicly sync that file.

## Project layout

```
src/
  main.ts                 plugin entry: registers each feature + shared helpers
  settings.ts             settings tab (sections per feature)
  llm.ts                  Claude Messages API + Ollama client (via requestUrl)
  prompts.ts              system prompts for the AI features
  features/
    ai.ts                 summarize/tag, flashcards, explain code, analyze data
    chatView.ts           sidebar chat
    tableConverter.ts     CSV/JSON → Markdown table
    snippetSearch.ts      code snippet search modal
    quickLog.ts           quick log modal
    frontmatterBatch.ts   batch frontmatter updater
    carryForward.ts       daily-note task carry-forward
    projectDashboard.ts   project health sidebar view
    githubNotes.ts        GitHub repo / PR / issue importer + project refresh
    jobAnalytics.ts  followUps.ts  autoTimeline.ts  duplicates.ts  jobPosting.ts
    storyMatcher.ts  storyGaps.ts                          job search
    lectureCleanup.ts  flashcards.ts  examPrep.ts  grades.ts   study
    skillsMatrix.ts  bulletBank.ts  readmeGenerator.ts         career
    staleTasks.ts  inboxSorter.ts  propertyChecker.ts  weeklyStats.ts   upkeep
    sessionLog.ts  folderIndex.ts  consolidation.ts            daily log and index notes
    ui.ts                 shared view helpers (tiles, bar rows)
  lib/                    pure logic with no Obsidian imports (unit-tested)
test/                     node:test unit tests → npm test
```

## Development

```bash
npm test
```

```bash
npm run build
```

`npm test` runs 115 unit tests covering the pure logic in `src/lib/`, from the CSV/JSON parser and task carry-forward to the session log, folder index notes, chat context packing and the consolidation report. GitHub Actions runs the tests and build on every pull request. `npm run build` type-checks and bundles the plugin.

> Note: if you ever submit to the Obsidian community plugin directory, its guidelines ask that plugin IDs and names not contain "obsidian", so you'd need to rename the ID then.
