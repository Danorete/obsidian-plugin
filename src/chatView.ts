import { ItemView, MarkdownRenderer, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type ClaudeAssistantPlugin from "./main";
import { askClaude, ChatMessage } from "./claude";
import { CHAT_SYSTEM } from "./prompts";

export const CHAT_VIEW_TYPE = "claude-assistant-chat";

type ContextMode = "note" | "vault" | "none";

const MAX_NOTE_CHARS = 12000;

export class ChatView extends ItemView {
  private history: ChatMessage[] = [];
  private messagesEl!: HTMLElement;
  private inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private mode: ContextMode = "note";

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeAssistantPlugin) {
    super(leaf);
  }

  getViewType() { return CHAT_VIEW_TYPE; }
  getDisplayText() { return "Claude chat"; }
  getIcon() { return "message-square"; }

  async onOpen() {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("claude-chat");

    const toolbar = root.createDiv("claude-chat-toolbar");
    toolbar.createSpan({ text: "Context: " });
    const select = toolbar.createEl("select", { cls: "dropdown" });
    select.createEl("option", { value: "note", text: "Current note" });
    select.createEl("option", { value: "vault", text: "Whole vault" });
    select.createEl("option", { value: "none", text: "No notes" });
    select.value = this.mode;
    select.onchange = () => (this.mode = select.value as ContextMode);

    const clearBtn = toolbar.createEl("button", { text: "New chat" });
    clearBtn.onclick = () => {
      this.history = [];
      this.messagesEl.empty();
    };

    this.messagesEl = root.createDiv("claude-chat-messages");

    const inputRow = root.createDiv("claude-chat-input");
    this.inputEl = inputRow.createEl("textarea", {
      attr: { placeholder: "Ask about your notes… (Enter to send, Shift+Enter for new line)", rows: "3" },
    });
    this.sendBtn = inputRow.createEl("button", { text: "Send", cls: "mod-cta" });
    this.sendBtn.onclick = () => this.send();
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.send();
      }
    });
  }

  private async send() {
    const question = this.inputEl.value.trim();
    if (!question) return;
    this.inputEl.value = "";
    this.sendBtn.disabled = true;

    await this.addMessage("user", question);
    const thinking = this.messagesEl.createDiv({ cls: "claude-msg claude-msg-assistant", text: "Thinking…" });

    try {
      const context = await this.buildContext(question);
      // Notes are attached to the latest question only, so long chats stay small.
      const userTurn = context ? `${context}\n\n---\nQuestion: ${question}` : question;
      const reply = await askClaude(this.plugin.settings, CHAT_SYSTEM, [
        ...this.history,
        { role: "user", content: userTurn },
      ]);
      this.history.push({ role: "user", content: question }, { role: "assistant", content: reply });
      thinking.remove();
      await this.addMessage("assistant", reply);
    } catch (err) {
      thinking.remove();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(msg);
      await this.addMessage("assistant", `⚠️ ${msg}`);
    } finally {
      this.sendBtn.disabled = false;
    }
  }

  private async addMessage(role: "user" | "assistant", text: string) {
    const el = this.messagesEl.createDiv({ cls: `claude-msg claude-msg-${role}` });
    const sourcePath = this.app.workspace.getActiveFile()?.path ?? "";
    await MarkdownRenderer.render(this.app, text, el, sourcePath, this);
    if (role === "assistant") {
      const copy = el.createEl("button", { text: "Copy", cls: "claude-copy" });
      copy.onclick = () => {
        navigator.clipboard.writeText(text);
        new Notice("Copied");
      };
    }
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private async buildContext(question: string): Promise<string> {
    if (this.mode === "none") return "";

    if (this.mode === "note") {
      const file = this.plugin.lastMarkdownFile();
      if (!file) return "";
      const text = await this.app.vault.cachedRead(file);
      return `Current note: [[${file.basename}]]\n\n${text.slice(0, MAX_NOTE_CHARS)}`;
    }

    // Whole vault: simple keyword scoring to pick the most relevant notes.
    const files = await this.rankNotes(question, this.plugin.settings.vaultContextNotes);
    if (!files.length) return "";
    const parts = await Promise.all(
      files.map(async (f) => {
        const text = await this.app.vault.cachedRead(f);
        return `### [[${f.basename}]]\n${text.slice(0, Math.floor(MAX_NOTE_CHARS / files.length) + 1000)}`;
      })
    );
    return `Relevant notes from the vault:\n\n${parts.join("\n\n")}`;
  }

  private async rankNotes(question: string, limit: number): Promise<TFile[]> {
    const terms = question
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2 && !STOPWORDS.has(t));
    if (!terms.length) return [];

    const scored: { file: TFile; score: number }[] = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      const text = (await this.app.vault.cachedRead(file)).toLowerCase();
      const title = file.basename.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (title.includes(t)) score += 5;
        score += Math.min(text.split(t).length - 1, 10);
      }
      if (score > 0) scored.push({ file, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.file);
  }
}

const STOPWORDS = new Set(
  "the and for are but not you all any can had her was one our out has have what when where which who why how this that with from they them their there about into over does did your more some than then also just like make".split(" ")
);
