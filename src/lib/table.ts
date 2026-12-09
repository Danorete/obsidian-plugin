// Pure helpers for converting CSV / JSON text into a padded Markdown table.
// No Obsidian imports, so this file can be unit-tested with plain Node.

export interface Table {
  headers: string[];
  rows: string[][];
}

/** RFC-4180 style CSV parser: quoted fields, escaped quotes (""), commas/newlines inside quotes. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const src = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const delim = delimiter ?? detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"' && field === "") {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new Error("Malformed CSV: a quoted field is never closed.");
  row.push(field);
  rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

/** Picks tab, semicolon or comma based on the first line (outside quotes). */
export function detectDelimiter(text: string): string {
  const firstLine = text.split("\n")[0].replace(/"[^"]*"/g, "");
  const counts: [string, number][] = [",", "\t", ";"].map((d) => [d, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Accepts a JSON array of objects (or a single object). Nested values are stringified. */
export function parseJsonTable(text: string): Table {
  const data: unknown = JSON.parse(text);
  const items = Array.isArray(data) ? data : [data];
  if (!items.length) throw new Error("JSON array is empty.");
  if (!items.every((x) => x !== null && typeof x === "object" && !Array.isArray(x))) {
    throw new Error("JSON must be an object or an array of objects.");
  }
  const headers: string[] = [];
  for (const item of items as Record<string, unknown>[]) {
    for (const key of Object.keys(item)) if (!headers.includes(key)) headers.push(key);
  }
  const rows = (items as Record<string, unknown>[]).map((item) => headers.map((h) => cellToString(item[h])));
  return { headers, rows };
}

/** Detects JSON vs CSV and returns a table. Throws a friendly Error on bad input. */
export function parseTabular(text: string): Table {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Nothing to convert.");
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      return parseJsonTable(trimmed);
    } catch (e) {
      throw new Error(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const rows = parseCsv(trimmed);
  if (rows.length < 2) throw new Error("CSV needs a header row and at least one data row.");
  const [headers, ...body] = rows;
  if (headers.length < 2 && body.every((r) => r.length < 2)) {
    throw new Error("Could not find columns. Is this really CSV?");
  }
  return { headers, rows: body };
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
}

/** Builds an aligned Markdown table. Short rows are padded with empty cells. */
export function toMarkdownTable({ headers, rows }: Table): string {
  const width = Math.max(headers.length, ...rows.map((r) => r.length));
  const norm = (r: string[]) => Array.from({ length: width }, (_, i) => escapeCell(r[i] ?? ""));
  const head = norm(headers.map((h, i) => h || `Column ${i + 1}`));
  const body = rows.map(norm);
  const widths = head.map((_, i) => Math.max(3, head[i].length, ...body.map((r) => r[i].length)));
  const line = (cells: string[]) => "| " + cells.map((c, i) => c.padEnd(widths[i])).join(" | ") + " |";
  const sep = "| " + widths.map((w) => "-".repeat(w)).join(" | ") + " |";
  return [line(head), sep, ...body.map(line)].join("\n");
}
