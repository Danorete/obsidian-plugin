import { TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { appendToSection } from "../lib/sections";
import { todayIso } from "../lib/dates";
import { toApplication, ApplicationRecord } from "../lib/jobs";
import { notesOfType } from "../vaultData";

/** Appends "- YYYY-MM-DD: text" to the note's ## Timeline section (created if missing). */
export async function addTimelineEntry(plugin: ClaudeObsidianPlugin, file: TFile, text: string, date = todayIso()) {
  await plugin.app.vault.process(file, (c) => appendToSection(c, "## Timeline", [`- ${date}: ${text}`]));
}

export function allApplications(plugin: ClaudeObsidianPlugin): ApplicationRecord[] {
  return notesOfType(plugin.app, "application").map((n) => toApplication(n.file.path, n.fm));
}

export function fileOf(plugin: ClaudeObsidianPlugin, path: string): TFile | null {
  const f = plugin.app.vault.getAbstractFileByPath(path);
  return f instanceof TFile ? f : null;
}
