// Pure helpers for the inbox sorter: vault vocabulary and validating AI suggestions.

const SKIP_FOLDER = /^(attachments|scripts|templates|copilot|\.)/i;

/** Folders worth filing into (depth ≤ maxDepth), excluding the inbox and tooling folders. */
export function folderCandidates(folders: string[], inbox: string, maxDepth = 2): string[] {
  return [...new Set(folders)]
    .filter((f) => f && f !== "/" && f !== inbox && !f.startsWith(inbox + "/"))
    .filter((f) => !SKIP_FOLDER.test(f) && f.split("/").length <= maxDepth)
    .sort();
}

/** Most common frontmatter keys per type (keys used by at least a quarter of that type's notes), top `limit`. */
export function typeSchemas(frontmatters: Record<string, unknown>[], limit = 10): Record<string, string[]> {
  const counts = new Map<string, { n: number; keys: Map<string, number> }>();
  for (const fm of frontmatters) {
    const type = String(fm.type ?? "").trim().toLowerCase();
    if (!type) continue;
    if (!counts.has(type)) counts.set(type, { n: 0, keys: new Map() });
    const c = counts.get(type)!;
    c.n++;
    for (const k of Object.keys(fm)) if (k !== "type" && k !== "position") c.keys.set(k, (c.keys.get(k) ?? 0) + 1);
  }
  const out: Record<string, string[]> = {};
  for (const [type, c] of [...counts.entries()].sort((a, b) => b[1].n - a[1].n)) {
    out[type] = [...c.keys.entries()]
      .filter(([, n]) => n >= Math.max(1, c.n / 4))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([k]) => k);
  }
  return out;
}

export interface InboxSuggestion {
  path: string;
  folder: string | null; // null = keep in inbox
  type: string | null;
  properties: Record<string, string | number | boolean | string[]>;
  reason: string;
}

const SAFE_KEY = /^[A-Za-z_][\w-]{0,39}$/;

/** Validates one AI suggestion against the vault: folder must exist, properties must be simple values. */
export function normalizeSuggestion(raw: any, path: string, folders: string[], types: string[]): InboxSuggestion {
  const lower = new Map(folders.map((f) => [f.toLowerCase(), f]));
  const f = String(raw?.folder ?? "").trim().replace(/^\/|\/$/g, "");
  const folder = lower.get(f.toLowerCase()) ?? null;
  const t = String(raw?.type ?? "").trim().toLowerCase();
  const type = t && (types.includes(t) || /^[a-z][a-z-]{1,24}$/.test(t)) ? t : null;
  const properties: InboxSuggestion["properties"] = {};
  const props = raw?.properties && typeof raw.properties === "object" ? raw.properties : {};
  for (const [k, v] of Object.entries(props).slice(0, 10)) {
    if (!SAFE_KEY.test(k) || k === "type" || k === "position") continue;
    if (typeof v === "string" && v.trim() && v.length <= 200) properties[k] = v.trim();
    else if (typeof v === "number" || typeof v === "boolean") properties[k] = v;
    else if (Array.isArray(v)) {
      const items = v.map(String).map((s) => s.trim()).filter((s) => s && s.length <= 80).slice(0, 10);
      if (items.length) properties[k] = items;
    }
  }
  return { path, folder, type, properties, reason: String(raw?.reason ?? "").trim().slice(0, 200) };
}

/** Destination path in `folder` for a note named `name`, avoiding `exists` collisions with " 2", " 3"… */
export function destination(folder: string, name: string, exists: (p: string) => boolean): string {
  const base = `${folder}/${name}`;
  if (!exists(`${base}.md`)) return `${base}.md`;
  let i = 2;
  while (exists(`${base} ${i}.md`)) i++;
  return `${base} ${i}.md`;
}
