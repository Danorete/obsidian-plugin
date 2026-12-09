import { normalizePath, Notice, SuggestModal, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM } from "../llm";
import { LINKEDIN_POST_SYSTEM } from "../prompts";
import { draftNote, fullPost, parseDraft, POST_STYLES, postContext } from "../lib/linkedin";
import { todayIso } from "../lib/dates";

/** Drafts a LinkedIn post from the current note (or the selected text), saves it as a draft note and copies it. */
export function registerLinkedInPost(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "linkedin-post",
    name: "AI: Draft LinkedIn post from this note",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") return false;
      if (!checking) {
        const selection = plugin.app.workspace.activeEditor?.editor?.getSelection() ?? "";
        new StylePicker(plugin, (style) => draft(plugin, file, style, selection)).open();
      }
      return true;
    },
  });
  plugin.settingSections.push((tab) => {
    tab.heading("LinkedIn posts");
    tab.text("Drafts folder", "Where post drafts are saved.", "linkedinFolder", "LinkedIn Drafts");
    tab.text(
      "About you",
      "One line the AI uses for context and voice, e.g. 'Data analytics student at Georgia State, starting a finance analytics internship'. Leave empty to skip.",
      "linkedinAbout"
    );
  });
}

class StylePicker extends SuggestModal<string> {
  constructor(plugin: ClaudeObsidianPlugin, private onPick: (style: string) => void) {
    super(plugin.app);
    this.setPlaceholder("What kind of post?");
  }
  getSuggestions(query: string) {
    const q = query.toLowerCase();
    return Object.keys(POST_STYLES).filter((k) => POST_STYLES[k].label.toLowerCase().includes(q));
  }
  renderSuggestion(id: string, el: HTMLElement) {
    el.createDiv({ text: POST_STYLES[id].label });
    el.createEl("small", { text: POST_STYLES[id].desc, cls: "co-muted" });
  }
  onChooseSuggestion(id: string) {
    this.onPick(id);
  }
}

async function draft(plugin: ClaudeObsidianPlugin, file: TFile, style: string, selection: string) {
  const notice = new Notice("Drafting LinkedIn post…", 0);
  try {
    const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const ctx = postContext(file.basename, fm, await plugin.app.vault.read(file), { selection, about: plugin.settings.linkedinAbout });
    const user = `POST STYLE: ${POST_STYLES[style].guidance}\n\n${ctx}`;
    const d = parseDraft(await askLLM(plugin.settings, LINKEDIN_POST_SYSTEM, [{ role: "user", content: user }], { json: true, maxTokens: 1500 }));
    if (!d.post) throw new Error("The AI returned an empty post. Try again.");

    const folder = plugin.settings.linkedinFolder.trim() || "LinkedIn Drafts";
    // Never overwrite an earlier draft the user may have edited.
    const path = plugin.uniquePath(normalizePath(`${folder}/${file.basename} - LinkedIn.md`));
    const note = await plugin.writeNote(path, draftNote(file.basename, style, d, todayIso()));
    let copied = false;
    try {
      await navigator.clipboard.writeText(fullPost(d));
      copied = true;
    } catch {
      // Clipboard can be blocked (e.g. window not focused); the note still has it.
    }
    new Notice(`Draft saved to ${note.basename}${copied ? " and copied. Review it, then paste into LinkedIn." : "."}`);
  } catch (e) {
    plugin.showError(e);
  } finally {
    notice.hide();
  }
}
