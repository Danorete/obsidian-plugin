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

## Install

```bash
npm install
```

```bash
npm run build
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/claude-obsidian/`, reload Obsidian, and turn on **Claude-Obsidian** in *Settings → Community plugins*.

For development, symlink this folder into `.obsidian/plugins/claude-obsidian`, run `npm run dev`, and use the *Hot Reload* plugin.

## AI setup

**Claude:** create a key at <https://console.anthropic.com> (billed separately from a Claude.ai subscription) and paste it in settings. Haiku is the cheapest model and is good enough for tagging and flashcards.

**Ollama (free, local):** install from <https://ollama.com>, run `ollama pull llama3.1`, choose *Ollama* as the provider. If you get a 403 error, let Obsidian talk to Ollama by starting it with:

```bash
OLLAMA_ORIGINS="app://obsidian.md*" ollama serve
```

## Privacy

Data leaves your computer only when you run an **AI** command or send a chat message, and only to the provider you chose: Anthropic, or your own machine for Ollama. What's sent is the current note, the top-matching notes, your selection, or a CSV sample. Every other feature is fully offline. Your API key is stored in `.obsidian/plugins/claude-obsidian/data.json`, so don't commit or publicly sync that file.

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
  lib/                    pure logic with no Obsidian imports (unit-tested)
    table.ts  tasks.ts  snippets.ts  frontmatter.ts
test/                     node:test unit tests → npm test
```

## Development

```bash
npm test
```

```bash
npm run build
```

`npm test` runs 16 unit tests covering the CSV/JSON parser, task carry-forward, snippet extraction and frontmatter rules. `npm run build` type-checks and bundles the plugin.

> Note: if you ever submit to the Obsidian community plugin directory, its guidelines ask that plugin IDs and names not contain "obsidian", so you'd need to rename the ID then.
