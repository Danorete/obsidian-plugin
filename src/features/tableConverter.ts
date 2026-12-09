import { Editor, Notice } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { parseTabular, toMarkdownTable } from "../lib/table";

/** #2 — Convert CSV / JSON (selection or clipboard) into an aligned Markdown table. No AI needed. */
export function registerTableConverter(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "convert-selection-to-table",
    name: "Convert selection (CSV/JSON) to Markdown table",
    editorCheckCallback: (checking, editor) => {
      if (!editor.getSelection().trim()) return false;
      if (!checking) convert(editor, editor.getSelection());
      return true;
    },
  });

  plugin.addCommand({
    id: "paste-clipboard-as-table",
    name: "Paste clipboard (CSV/JSON) as Markdown table",
    editorCallback: async (editor) => {
      let text = "";
      try {
        text = await navigator.clipboard.readText();
      } catch (_) {
        new Notice("Could not read the clipboard.");
        return;
      }
      convert(editor, text);
    },
  });
}

function convert(editor: Editor, text: string) {
  try {
    const table = parseTabular(text);
    editor.replaceSelection(toMarkdownTable(table) + "\n");
    new Notice(`Table created: ${table.rows.length} rows × ${table.headers.length} columns.`);
  } catch (err) {
    // Bad input: leave the note untouched.
    new Notice(`Not converted — ${err instanceof Error ? err.message : String(err)}`, 6000);
  }
}
