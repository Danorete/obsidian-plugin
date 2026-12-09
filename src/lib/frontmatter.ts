// Pure rules for the batch frontmatter updater. Used for both the dry-run count and the real edit.

export type FmAction =
  | { kind: "set"; key: string; value: unknown; overwrite: boolean }
  | { kind: "rename"; key: string; newKey: string; overwrite: boolean }
  | { kind: "delete"; key: string };

/** "true" → true, "42" → 42, "[a, b]" or "a, b" for list keys → array, else string. */
export function parseValue(raw: string, listKey = false): unknown {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]")) return splitItems(v.slice(1, -1));
  if (listKey) return splitItems(v);
  if (v === "true" || v === "false") return v === "true";
  if (v !== "" && !isNaN(Number(v))) return Number(v);
  return v;
}

function splitItems(s: string): string[] {
  return s.split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}

export const LIST_KEYS = new Set(["tags", "aliases", "cssclasses"]);

/**
 * Mutates `fm` and returns true if anything changed.
 * - set: if the existing value is a list, new items are appended (never duplicated or dropped);
 *        otherwise an existing value is only replaced when `overwrite` is on.
 * - rename: skipped if the new key already exists, unless `overwrite` is on.
 * - delete: removes the key.
 */
export function applyAction(fm: Record<string, unknown>, a: FmAction): boolean {
  const has = Object.prototype.hasOwnProperty.call(fm, a.key);
  switch (a.kind) {
    case "set": {
      const current = fm[a.key];
      if (has && Array.isArray(current)) {
        const items = Array.isArray(a.value) ? a.value : [a.value];
        const merged = [...current];
        for (const it of items) if (!merged.includes(it)) merged.push(it);
        if (merged.length === current.length) return false;
        fm[a.key] = merged;
        return true;
      }
      if (has && !a.overwrite) return false;
      if (has && JSON.stringify(current) === JSON.stringify(a.value)) return false;
      fm[a.key] = a.value;
      return true;
    }
    case "rename": {
      if (!has || a.key === a.newKey) return false;
      if (Object.prototype.hasOwnProperty.call(fm, a.newKey) && !a.overwrite) return false;
      fm[a.newKey] = fm[a.key];
      delete fm[a.key];
      return true;
    }
    case "delete": {
      if (!has) return false;
      delete fm[a.key];
      return true;
    }
  }
}
