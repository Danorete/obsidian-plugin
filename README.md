# Claude-Obsidian

An Obsidian plugin for studying, data analytics and everyday note workflows. The AI features use **Claude** or a free local **Ollama** model. Everything else works offline with no API key.

Works on desktop and mobile (Ollama is desktop only). Built with the native Obsidian API only: no React and no Node `fs`.

## Features

### AI (Claude API or Ollama)
| Command | What it does |
|---|---|
| **AI: Open chat panel** (💬 ribbon) | Chat in the sidebar about the *current note*, the *whole vault* (sends the most relevant notes, ranked by keyword), or *no notes*. |
| **AI: Summarize, tag and link current note** | Adds an `[!summary]` callout under the frontmatter, merges tags into the frontmatter (preferring **tags you already use** in the vault, up to *Max tags*), and links related existing notes. Run it again to replace the old summary. |
| **AI: Make flashcards and quiz** | Creates `Flashcards/<note> - Flashcards.md` with `Question::Answer` cards (works with the Spaced Repetition plugin) and a 5-question quiz. |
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
| **Carry forward unfinished tasks** (📅 ribbon) | Finds your most recent daily note before today and copies its `- [ ]` tasks (subtasks keep their indentation; tasks inside code blocks are skipped) under `## Carry-Forward` in today's note. Today's note is created if needed, and duplicates are skipped. Optionally marks the old tasks as `- [>]`. |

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
Bump `version` in `manifest.json`, `package.json` and `versions.json`, merge to `main`, then create a tag with the same version (e.g. `0.3.0`, no `v`) — on GitHub: *Releases → Draft a new release → Choose a tag → type 0.3.0 → Publish*. The **Release** workflow builds and attaches the three files automatically.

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
| **Open project dashboard** (▦ ribbon) | A live sidebar board of every note in `Projects/`. Cards are grouped by the `status` property (default order *Active → Blocked → Shipped*; others go under *Other*), sorted by `priority` (high/medium/low or 1/2/3), and show a progress bar from `- [ ]` / `- [x]` tasks (`[-]` cancelled and `[>]` forwarded don't count). Click a card to open it (Ctrl/Cmd-click for a new tab), click a group title to collapse it. Updates automatically as you edit. Optionally hide the last group (Shipped). |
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

Data leaves your computer only when you run an **AI** command or send a chat message, and only to the provider you chose: Anthropic, or your own machine for Ollama. What's sent is the current note, the top-matching notes, your selection, or a CSV sample. The GitHub importer only contacts api.github.com, and only when you import something. Every other feature is fully offline. Your API key and GitHub token are stored in `.obsidian/plugins/claude-obsidian/data.json`, so don't commit or publicly sync that file.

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
    githubNotes.ts        GitHub repo / PR / issue importer
  lib/                    pure logic with no Obsidian imports (unit-tested)
    table.ts  tasks.ts  snippets.ts  frontmatter.ts  projects.ts  github.ts
test/                     node:test unit tests → npm test
```

## Development

```bash
npm test
```

```bash
npm run build
```

`npm test` runs 22 unit tests covering the CSV/JSON parser, task carry-forward, snippet extraction, frontmatter rules, project grouping and GitHub URL parsing. GitHub Actions runs the tests and build on every pull request. `npm run build` type-checks and bundles the plugin.

> Note: if you ever submit to the Obsidian community plugin directory, its guidelines ask that plugin IDs and names not contain "obsidian", so you'd need to rename the ID then.
