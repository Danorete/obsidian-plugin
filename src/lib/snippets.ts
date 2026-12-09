// Pure helper that pulls fenced code blocks out of a Markdown note.

export interface Snippet {
  lang: string;
  code: string;
  path: string;
  heading: string;
  line: number; // 0-based line of the opening fence
}

export function extractSnippets(content: string, path: string, minLines = 1): Snippet[] {
  const lines = content.split("\n");
  const out: Snippet[] = [];
  let heading = "";
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) {
      heading = h[1].trim();
      continue;
    }
    const open = lines[i].match(/^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/);
    if (!open) continue;
    const fence = open[1];
    const start = i;
    const body: string[] = [];
    i++;
    while (i < lines.length && !lines[i].trimStart().startsWith(fence)) {
      body.push(lines[i]);
      i++;
    }
    const lang = (open[2] || "text").toLowerCase();
    if (body.length >= minLines && lang !== "dataview" && lang !== "query") {
      out.push({ lang, code: body.join("\n"), path, heading, line: start });
    }
  }
  return out;
}
