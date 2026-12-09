# Claude Assistant for Obsidian

An Obsidian plugin that brings Claude into your vault: chat with your notes, auto-summarize and tag them, make flashcards for class, and explain SQL, Python, and data.

## Features

| Feature | How to use it |
|---|---|
| **Chat about notes** | Click the 💬 ribbon icon (or run *Claude Assistant: Open chat panel*). Choose context: *Current note*, *Whole vault* (picks the most relevant notes by keyword), or *No notes*. |
| **Summarize, tag and link** | Run *Summarize, tag and link current note*. Adds a `[!summary]` callout at the top, merges tags into frontmatter, and links related notes that already exist. Run it again to refresh: the old summary is replaced. |
| **Study helper** | Run *Make flashcards and quiz from current note*. Creates `Flashcards/<note> - Flashcards.md` with `Question::Answer` cards (works with the Spaced Repetition plugin) and a 5-question quiz with hidden answers. |
| **Explain code** | Select a SQL, Python/pandas, R, or Excel snippet, then right-click and choose *Claude: explain code*. A collapsible explanation is inserted below the selection. |
| **Analyze data** | Select CSV text or a Markdown table, then right-click and choose *Claude: analyze data*. Or run *Analyze a CSV file in the vault* to get a full analysis note next to the CSV. |

## Install (development)

```bash
npm install
npm run build
```

Then copy `main.js`, `manifest.json` and `styles.css` into
`<your vault>/.obsidian/plugins/claude-assistant/`, reload Obsidian, and turn on **Claude Assistant** in *Settings → Community plugins*.

For live development, symlink this folder into `.obsidian/plugins/claude-assistant` and run `npm run dev` (rebuilds when you save). Install the *Hot Reload* plugin to reload automatically.

## Setup

1. Create an API key at <https://console.anthropic.com> (API usage is billed separately from a Claude.ai subscription).
2. Paste it into *Settings → Claude Assistant → Anthropic API key*.
3. Pick a model. **Haiku** is cheapest and works well for flashcards and tagging. **Sonnet** is a good default.

## Privacy

Note content you send (the current note, the top-matching notes in vault mode, your selection, or a CSV sample) goes to Anthropic's API. Nothing is sent unless you run a command or send a chat message. Your API key is saved in `.obsidian/plugins/claude-assistant/data.json`, so don't commit or publicly sync that file.

## Project layout

```
src/
  main.ts       plugin entry: commands, summarize/flashcards/data features
  chatView.ts   sidebar chat panel + vault note ranking
  claude.ts     Claude Messages API client (uses Obsidian requestUrl → no CORS issues)
  prompts.ts    system prompts for every feature (edit these to change behaviour)
  settings.ts   settings tab
```

## Ideas for v2
- Stream replies token-by-token
- Embedding-based search instead of keyword ranking for vault chat
- Generate charts (Mermaid / Charts plugin) from CSV analysis
