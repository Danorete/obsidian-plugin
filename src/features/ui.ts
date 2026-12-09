// Small DOM helpers shared by the dashboard-style views (job analytics, grades, skills).
import type ClaudeObsidianPlugin from "../main";

export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Opens (or reveals) a custom view in a tab. */
export async function openView(plugin: ClaudeObsidianPlugin, type: string) {
  const { workspace } = plugin.app;
  const existing = workspace.getLeavesOfType(type)[0];
  if (existing) return workspace.revealLeaf(existing);
  const leaf = workspace.getLeaf("tab");
  await leaf.setViewState({ type, active: true });
  workspace.revealLeaf(leaf);
}

export function tile(parent: HTMLElement, value: string, label: string) {
  const t = parent.createDiv("co-an-tile");
  t.createDiv({ text: value, cls: "co-an-tile-value" });
  t.createDiv({ text: label, cls: "co-an-tile-label" });
}

export function section(parent: HTMLElement, title: string, desc?: string) {
  parent.createEl("h4", { text: title, cls: "co-an-h" });
  if (desc) parent.createDiv({ text: desc, cls: "co-muted co-an-desc" });
}

/**
 * Horizontal bar rows: label | bar | value. The rows double as the table view.
 * `showPct` true → "n · share%"; false → "n"; or a function for a custom value label.
 */
export function bars(
  parent: HTMLElement,
  rows: [string, number][],
  max: number,
  title?: string,
  showPct: boolean | ((n: number, share: number) => string) = true
) {
  if (title) section(parent, title);
  const fmt = typeof showPct === "function" ? showPct : showPct ? (n: number, s: number) => `${n} · ${pct(s)}` : (n: number) => String(n);
  const table = parent.createDiv({ cls: "co-an-bars", attr: { role: "table" } });
  for (const [label, n] of rows) {
    const row = table.createDiv({ cls: "co-an-row", attr: { role: "row" } });
    row.createDiv({ text: label, cls: "co-an-label", attr: { role: "cell" } });
    const track = row.createDiv({ cls: "co-an-track", attr: { role: "cell" } });
    const share = max ? n / max : 0;
    const value = fmt(n, share);
    const fill = track.createDiv({ cls: "co-an-fill", attr: { "aria-label": `${label}: ${value}` } });
    fill.style.width = `${Math.max(share * 100, n ? 0.5 : 0)}%`;
    row.createDiv({ text: value, cls: "co-an-value", attr: { role: "cell" } });
  }
}
