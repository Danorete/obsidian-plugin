import { normalizePath, Notice, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM } from "../llm";
import { PORTFOLIO_README_SYSTEM } from "../prompts";
import { cleanModelOutput } from "../lib/cleanup";
import { projectContext, readmeNote } from "../lib/readme";
import { todayIso } from "../lib/dates";

/** #16 — Draft a portfolio README from a project note; saved as a note and copied to the clipboard. */
export function registerReadmeGenerator(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "portfolio-readme",
    name: "AI: Portfolio README from this project",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || String(plugin.app.metadataCache.getFileCache(file)?.frontmatter?.type ?? "").toLowerCase() !== "project") return false;
      if (!checking) generate(plugin, file);
      return true;
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("Portfolio README");
    tab.text("README folder", "Where README drafts are saved. Empty = next to the project note.", "readmeFolder");
  });
}

async function generate(plugin: ClaudeObsidianPlugin, file: TFile) {
  const notice = new Notice("Drafting README…", 0);
  try {
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const ctx = projectContext(file.basename, fm, await plugin.app.vault.read(file));
    const readme = cleanModelOutput(await askLLM(plugin.settings, PORTFOLIO_README_SYSTEM, [{ role: "user", content: ctx }], { maxTokens: 3000 }));
    if (!readme) throw new Error("The AI returned an empty README.");

    const folder = plugin.settings.readmeFolder.trim() || (file.parent && file.parent.path !== "/" ? file.parent.path : "");
    // Never overwrite an earlier draft the user may have edited.
    const path = plugin.uniquePath(normalizePath(`${folder ? folder + "/" : ""}${file.basename} - README.md`));
    const note = await plugin.writeNote(path, readmeNote(file.basename, readme, todayIso()));
    let copied = false;
    try {
      await navigator.clipboard.writeText(readme + "\n");
      copied = true;
    } catch {
      // Clipboard can be blocked (e.g. window not focused); the note still has it.
    }
    new Notice(`README saved to ${note.basename}${copied ? " and copied — paste it into README.md on GitHub." : "."}`);
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}
