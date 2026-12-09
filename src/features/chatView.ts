import { ItemView, MarkdownRenderer, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { askLLM, ChatMessage, extractJson } from "../llm";
import { CHAT_SYSTEM, SESSION_LOG_SYSTEM } from "../prompts";
import { packContext, pickDeepDives, questionTerms } from "../lib/context";
import { readIndex } from "../lib/sessionLog";
import { writeSessionLog } from "./sessionLog";

export const CHAT_VIEW_TYPE = "claude-assistant-chat";

type ContextMode = "note" | "linked" | "vault" | "log" | "none";

const MAX_NOTE_CHARS = 12000;
/** "Note + linked notes": how many linked notes are sent, and the characters they share. */
const MAX_LINKED_NOTES = 12;
const LINKED_BUDGET = 12000;
/** "Daily log": how many recent daily notes are scanned, and how many are then read in full. */
const LOG_DAYS = 14;
const LOG_DEEP_DIVES = 2;
const MAX_TRANSCRIPT_CHARS = 20000;

export class ChatView extends ItemView {
  private history: ChatMessage[] = [];
  private messagesEl!: HTMLElement;
  private inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private logBtn!: HTMLButtonElement;
  private mode: ContextMode = "note";

  constructor(leaf: WorkspaceLeaf, private plugin: ClaudeObsidianPlugin) {
    super(leaf);
  }

  getViewType() { return CHAT_VIEW_TYPE; }
  getDisplayText() { return "AI chat"; }
  getIcon() { return "message-square"; }

  async onOpen() {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("claude-chat");

    const toolbar = root.createDiv("claude-chat-toolbar");
    toolbar.createSpan({ text: "Context: " });
    const select = toolbar.createEl("select", { cls: "dropdown" });
    select.createEl("option", { value: "note", text: "Current note" });
    select.createEl("option", { value: "linked", text: "Note + linked notes" });
    select.createEl("option", { value: "vault", text: "Whole vault" });
    select.createEl("option", { value: "log", text: "Daily log" });
    select.createEl("option", { value: "none", text: "No notes" });
    select.value = this.mode;
    select.onchange = () => (this.mode = select.value as ContextMode);

    this.logBtn = toolbar.createEl("button", {
      text: "Log chat",
      attr: { "aria-label": "Summarize this chat into today's daily note" },
    });
    this.logBtn.onclick = () => this.logChat();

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
      const reply = await askLLM(this.plugin.settings, CHAT_SYSTEM, [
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

  /** Summarizes the chat into one session-log entry (index line + detail) in today's daily note. */
  private async logChat() {
    if (!this.history.length) {
      new Notice("Nothing to log yet.");
      return;
    }
    this.logBtn.disabled = true;
    const notice = new Notice("AI is writing the log entry…", 0);
    try {
      const transcript = this.history
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
        .join("\n\n")
        .slice(-MAX_TRANSCRIPT_CHARS);
      const reply = await askLLM(this.plugin.settings, SESSION_LOG_SYSTEM, [{ role: "user", content: transcript }], { json: true });
      const entry = extractJson<{ title?: unknown; detail?: unknown }>(reply);
      const file = await writeSessionLog(this.plugin, String(entry.title ?? "Chat"), String(entry.detail ?? ""));
      new Notice(`Logged to ${file.basename}`);
    } catch (err) {
      this.plugin.showError(err);
    } finally {
      notice.hide();
      this.logBtn.disabled = false;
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

    if (this.mode === "linked") return this.linkedContext();
    if (this.mode === "log") return this.dailyLogContext(question);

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

  /** The current note plus the notes it links to: open a folder index note and the chat sees the whole folder. */
  private async linkedContext(): Promise<string> {
    const file = this.plugin.lastMarkdownFile();
    if (!file) return "";
    const text = await this.app.vault.cachedRead(file);
    let out = `Current note: [[${file.basename}]]\n\n${text.slice(0, MAX_NOTE_CHARS)}`;

    const linked = Object.keys(this.app.metadataCache.resolvedLinks[file.path] ?? {})
      .map((path) => this.app.vault.getAbstractFileByPath(path))
      .filter((f): f is TFile => f instanceof TFile && f.extension === "md" && f.path !== file.path);
    if (!linked.length) return out;

    const sent = linked.slice(0, MAX_LINKED_NOTES);
    const parts = await Promise.all(sent.map(async (f) => ({ title: f.basename, text: await this.app.vault.cachedRead(f) })));
    out += "\n\nNotes linked from it:\n\n" + packContext(parts, LINKED_BUDGET).map((p) => `### [[${p.title}]]\n${p.text}`).join("\n\n");

    const left = linked.slice(MAX_LINKED_NOTES);
    if (left.length) out += `\n\nAlso linked, not included: ${left.map((f) => `[[${f.basename}]]`).join(", ")}`;
    return out;
  }

  /**
   * Index first, detail second: sends the Index lines of the recent daily notes, and the full text
   * of only the days whose index matches the question.
   */
  private async dailyLogContext(question: string): Promise<string> {
    const recent = this.plugin.dailyNotes().slice(0, LOG_DAYS);
    if (!recent.length) return "";
    const heading = this.plugin.settings.sessionIndexHeading || undefined;

    const days = await Promise.all(
      recent.map(async ({ file }) => {
        const text = await this.app.vault.cachedRead(file);
        const lines = readIndex(text, heading);
        // Daily notes written before the session log existed have no index: use their opening text.
        const fallback = text.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/\s+/g, " ").trim().slice(0, 200);
        return { name: file.basename, text, lines: lines.length ? lines : fallback ? [`(no index) ${fallback}`] : [] };
      })
    );
    const listed = days.filter((d) => d.lines.length);
    if (!listed.length) return "";

    let out =
      "Daily log index, newest first. Each line is one logged work session:\n\n" +
      listed.map((d) => `### [[${d.name}]]\n${d.lines.join("\n")}`).join("\n\n");

    const picked = new Set(pickDeepDives(listed, questionTerms(question), LOG_DEEP_DIVES));
    const full = listed.filter((d) => picked.has(d.name)).map((d) => ({ title: d.name, text: d.text }));
    if (full.length) {
      out +=
        "\n\nFull notes for the days whose index matches the question:\n\n" +
        packContext(full, MAX_NOTE_CHARS).map((p) => `### [[${p.title}]] (full note)\n${p.text}`).join("\n\n");
    }
    return out;
  }

  private async rankNotes(question: string, limit: number): Promise<TFile[]> {
    const terms = questionTerms(question);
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
