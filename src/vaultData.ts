import { App, TFile } from "obsidian";

export interface TypedNote {
  file: TFile;
  fm: Record<string, any>;
}

/** Notes whose frontmatter `type` equals `type` (case-insensitive). Uses the metadata cache — no file reads. */
export function notesOfType(app: App, type: string): TypedNote[] {
  const want = type.toLowerCase();
  const out: TypedNote[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm && String(fm.type ?? "").toLowerCase() === want) out.push({ file, fm });
  }
  return out;
}

/** Plain-object copy of a note's frontmatter (safe to pass to pure lib functions). */
export function frontmatterOf(app: App, file: TFile): Record<string, any> {
  return { ...(app.metadataCache.getFileCache(file)?.frontmatter ?? {}) };
}
