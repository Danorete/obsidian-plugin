import { App, Modal, moment, normalizePath, Notice, requestUrl, Setting, TFile } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { formatGitHubSection, GitHubTarget, parseGitHubUrl, renderTemplate, repoKey, safeFileName } from "../lib/github";
import { replaceSection } from "../lib/sections";
import { notesOfType } from "../vaultData";

const API = "https://api.github.com";
const README_CHARS = 4000;
const MAX_FILES = 50;

/** #11 — Paste a GitHub repo / PR / issue URL and get a structured review note. */
export function registerGitHubNotes(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "import-github",
    name: "Import GitHub repo / PR / issue as a note",
    callback: () => new GitHubImportModal(plugin.app, plugin).open(),
  });

  plugin.addCommand({
    id: "refresh-project-github",
    name: "Refresh current project from GitHub",
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      const repo = file && repoKey(plugin.app.metadataCache.getFileCache(file)?.frontmatter?.repo);
      if (!file || !repo) return false;
      if (!checking) {
        refreshProjectNote(plugin, file)
          .then(() => new Notice(`Updated ${file.basename} from GitHub.`))
          .catch((e) => plugin.showError(e));
      }
      return true;
    },
  });

  plugin.addCommand({
    id: "refresh-all-projects-github",
    name: "Refresh all projects from GitHub",
    callback: () => refreshAllProjects(plugin),
  });
}

/** Project notes (type: project) that have a GitHub `repo` property. */
function projectsWithRepo(plugin: ClaudeObsidianPlugin) {
  return notesOfType(plugin.app, "project").filter((n) => repoKey(n.fm.repo));
}

async function refreshAllProjects(plugin: ClaudeObsidianPlugin) {
  const projects = projectsWithRepo(plugin);
  if (!projects.length) return new Notice("No project notes with a GitHub `repo` property.");
  const notice = new Notice(`Refreshing ${projects.length} projects from GitHub…`, 0);
  let ok = 0;
  const failed: string[] = [];
  for (const p of projects) {
    try {
      await refreshProjectNote(plugin, p.file);
      ok++;
    } catch (e) {
      failed.push(`${p.file.basename}: ${e instanceof Error ? e.message : e}`);
      if (String(e).includes("rate limit")) break; // no point continuing
    }
  }
  notice.hide();
  new Notice(`Updated ${ok} project(s).${failed.length ? ` ${failed.length} failed — see console.` : ""}`, 8000);
  if (failed.length) console.warn("[Claude-Obsidian] GitHub refresh failures:\n" + failed.join("\n"));
}

/** Writes a "## GitHub" section (before "## Log" if present) and a `last_push` property. */
export async function refreshProjectNote(plugin: ClaudeObsidianPlugin, file: TFile) {
  const repo = repoKey(plugin.app.metadataCache.getFileCache(file)?.frontmatter?.repo);
  if (!repo) throw new Error(`${file.basename} has no GitHub repo property.`);
  const base = `/repos/${repo}`;
  const r = await gh(plugin, base);
  const [languages, commits, pulls] = await Promise.all([
    gh(plugin, `${base}/languages`).catch(() => ({})),
    gh(plugin, `${base}/commits?per_page=5`).catch(() => []),
    gh(plugin, `${base}/pulls?state=open&per_page=10`).catch(() => []),
  ]);
  const body = formatGitHubSection({
    fullName: r.full_name,
    url: r.html_url,
    pushedAt: date(r.pushed_at),
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    openIssues: Math.max(0, (r.open_issues_count ?? 0) - (Array.isArray(pulls) ? pulls.length : 0)),
    archived: !!r.archived,
    languages,
    commits: (Array.isArray(commits) ? commits : []).map((c: any) => ({
      date: date(c.commit?.author?.date),
      message: c.commit?.message ?? "",
      sha: c.sha,
      url: c.html_url,
    })),
    pulls: (Array.isArray(pulls) ? pulls : []).map((p: any) => ({ number: p.number, title: p.title, url: p.html_url })),
    today: moment().format("YYYY-MM-DD"),
  });
  await plugin.app.vault.process(file, (c) => replaceSection(c, "## GitHub", body, "## Log"));
  await plugin.app.fileManager.processFrontMatter(file, (fm) => {
    fm.last_push = date(r.pushed_at);
  });
}

class GitHubImportModal extends Modal {
  private url = "";
  private button!: HTMLButtonElement;

  constructor(app: App, private plugin: ClaudeObsidianPlugin) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText("Import from GitHub");
    let input: HTMLInputElement | null = null;
    new Setting(this.contentEl)
      .setName("URL")
      .setDesc("A repository, pull request or issue — e.g. github.com/owner/repo/pull/12, or owner/repo")
      .addText((t) => {
        input = t.inputEl;
        t.inputEl.style.width = "100%";
        t.setPlaceholder("https://github.com/owner/repo").onChange((v) => (this.url = v));
        t.inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            this.submit();
          }
        });
      });
    new Setting(this.contentEl).addButton((b) => {
      this.button = b.buttonEl;
      b.setButtonText("Import").setCta().onClick(() => this.submit());
    });
    window.setTimeout(() => input?.focus(), 0);
  }

  private async submit() {
    if (!this.url.trim() || this.button.disabled) return;
    let target: GitHubTarget;
    try {
      target = parseGitHubUrl(this.url);
    } catch (e) {
      new Notice(e instanceof Error ? e.message : String(e));
      return;
    }
    this.button.disabled = true;
    this.button.setText("Importing…");
    try {
      const file = await importTarget(this.plugin, target);
      await this.app.workspace.getLeaf("tab").openFile(file);
      this.close();
    } catch (err) {
      this.plugin.showError(err);
      this.button.disabled = false;
      this.button.setText("Import");
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

// ---------- GitHub API ----------

export async function gh(plugin: ClaudeObsidianPlugin, path: string, raw = false): Promise<any> {
  const headers: Record<string, string> = {
    Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (plugin.settings.githubToken) headers.Authorization = `Bearer ${plugin.settings.githubToken}`;
  const res = await requestUrl({ url: API + path, headers, throw: false });

  if (res.status === 404) {
    throw new Error(
      plugin.settings.githubToken
        ? "GitHub: not found. Check the URL, and that your token can read this repository."
        : "GitHub: not found. If it's a private repo, add a personal access token in settings."
    );
  }
  if (res.status === 401) throw new Error("GitHub: the access token in settings is invalid or expired.");
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers["x-ratelimit-reset"] ?? res.headers["X-RateLimit-Reset"]);
    const when = reset ? ` Try again ${moment.unix(reset).fromNow()}.` : "";
    throw new Error(`GitHub: rate limit reached.${when} Adding a token in settings raises the limit.`);
  }
  if (res.status >= 400) throw new Error(`GitHub error: HTTP ${res.status}`);
  return raw ? res.text : res.json;
}

const date = (iso?: string | null) => (iso ? moment(iso).format("YYYY-MM-DD") : "");
const labelsOf = (l: { name: string }[] = []) => l.map((x) => x.name).join(", ");
const bullets = (rows: [string, unknown][]) =>
  rows.filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => `- **${k}:** ${v}`).join("\n");

interface NoteData {
  fileName: string;
  vars: Record<string, string>;
}

export async function importTarget(plugin: ClaudeObsidianPlugin, target: GitHubTarget): Promise<TFile> {
  const { app, settings } = plugin;
  if (target.kind === "repo") {
    const key = `${target.owner}/${target.repo}`.toLowerCase();
    const project = projectsWithRepo(plugin).find((p) => repoKey(p.fm.repo) === key);
    if (project) {
      await refreshProjectNote(plugin, project.file);
      new Notice(`${project.file.basename} already tracks this repo — refreshed its GitHub section.`);
      return project.file;
    }
  }
  let data: NoteData;
  if (target.kind === "repo") data = await repoNote(plugin, target.owner, target.repo);
  else if (target.kind === "pull") data = await pullNote(plugin, target.owner, target.repo, target.number);
  else data = await issueNote(plugin, target.owner, target.repo, target.number);

  const folder = normalizePath(settings.githubFolder || "GitHub");

  // Already imported? Open the existing note instead of making a duplicate.
  const existing = app.vault
    .getMarkdownFiles()
    .find((f) => f.path.startsWith(folder + "/") && app.metadataCache.getFileCache(f)?.frontmatter?.url === data.vars.url);
  if (existing) {
    new Notice(`Already imported — opened ${existing.basename}.`);
    return existing;
  }

  await plugin.ensureFolder(folder);
  const path = plugin.uniquePath(`${folder}/${safeFileName(data.fileName)}.md`);
  const content = renderTemplate(settings.githubTemplate, {
    ...data.vars,
    imported: moment().format("YYYY-MM-DD"),
  });
  const file = await app.vault.create(path, content);
  new Notice(`Created ${file.basename}`);
  return file;
}

async function repoNote(plugin: ClaudeObsidianPlugin, owner: string, repo: string): Promise<NoteData> {
  const r = await gh(plugin, `/repos/${owner}/${repo}`);
  let readme = "";
  try {
    readme = String(await gh(plugin, `/repos/${owner}/${repo}/readme`, true));
  } catch (_) {
    /* no README */
  }
  const details = bullets([
    ["Owner", r.owner?.login],
    ["Language", r.language],
    ["Stars", r.stargazers_count?.toLocaleString()],
    ["Forks", r.forks_count?.toLocaleString()],
    ["Open issues", r.open_issues_count],
    ["License", r.license?.spdx_id],
    ["Default branch", r.default_branch],
    ["Last push", date(r.pushed_at)],
    ["Topics", (r.topics ?? []).join(", ")],
    ["Homepage", r.homepage],
  ]);
  let description = r.description || "_No description._";
  if (readme) {
    const excerpt = readme.length > README_CHARS ? readme.slice(0, README_CHARS) + "\n\n…(truncated)" : readme;
    description += "\n\n> [!abstract]- README\n" + excerpt.split("\n").map((l) => `> ${l}`).join("\n");
  }
  return {
    fileName: `${owner}-${repo}`,
    vars: {
      title: r.full_name,
      url: r.html_url,
      repo: r.full_name,
      type: "repo",
      status: r.archived ? "archived" : "active",
      created: date(r.created_at),
      author: r.owner?.login ?? "",
      labels: (r.topics ?? []).join(", "),
      details,
      description,
    },
  };
}

async function pullNote(plugin: ClaudeObsidianPlugin, owner: string, repo: string, n: number): Promise<NoteData> {
  const p = await gh(plugin, `/repos/${owner}/${repo}/pulls/${n}`);
  let files: { filename: string; additions: number; deletions: number; status: string }[] = [];
  try {
    files = await gh(plugin, `/repos/${owner}/${repo}/pulls/${n}/files?per_page=${MAX_FILES}`);
  } catch (_) {
    /* file list is optional */
  }
  const status = p.merged_at ? "merged" : p.draft && p.state === "open" ? "draft" : p.state;
  let details = bullets([
    ["Author", p.user?.login && `@${p.user.login}`],
    ["Branch", `\`${p.head?.ref}\` → \`${p.base?.ref}\``],
    ["Changes", `+${p.additions} / −${p.deletions} in ${p.changed_files} file${p.changed_files === 1 ? "" : "s"}, ${p.commits} commit${p.commits === 1 ? "" : "s"}`],
    ["Labels", labelsOf(p.labels)],
    ["Reviewers", (p.requested_reviewers ?? []).map((u: { login: string }) => `@${u.login}`).join(", ")],
    ["Merged", date(p.merged_at)],
  ]);
  if (files.length) {
    details +=
      "\n\n### Changed files\n" +
      files.map((f) => `- \`${f.filename}\` (${f.status}, +${f.additions}/−${f.deletions})`).join("\n");
    if (p.changed_files > files.length) details += `\n- …and ${p.changed_files - files.length} more`;
  }
  return {
    fileName: `${repo} PR ${n} - ${p.title}`,
    vars: {
      title: `${p.title} (#${n})`,
      url: p.html_url,
      repo: `${owner}/${repo}`,
      type: "pull-request",
      status,
      created: date(p.created_at),
      author: p.user?.login ?? "",
      labels: labelsOf(p.labels),
      details,
      description: p.body?.trim() || "_No description._",
    },
  };
}

async function issueNote(plugin: ClaudeObsidianPlugin, owner: string, repo: string, n: number): Promise<NoteData> {
  const i = await gh(plugin, `/repos/${owner}/${repo}/issues/${n}`);
  // owner/repo#N can be a PR: the issues endpoint returns PRs too.
  if (i.pull_request) return pullNote(plugin, owner, repo, n);
  const details = bullets([
    ["Author", i.user?.login && `@${i.user.login}`],
    ["Labels", labelsOf(i.labels)],
    ["Assignees", (i.assignees ?? []).map((u: { login: string }) => `@${u.login}`).join(", ")],
    ["Comments", i.comments],
    ["Closed", date(i.closed_at)],
  ]);
  return {
    fileName: `${repo} issue ${n} - ${i.title}`,
    vars: {
      title: `${i.title} (#${n})`,
      url: i.html_url,
      repo: `${owner}/${repo}`,
      type: "issue",
      status: i.state === "closed" && i.state_reason ? `closed (${i.state_reason})` : i.state,
      created: date(i.created_at),
      author: i.user?.login ?? "",
      labels: labelsOf(i.labels),
      details,
      description: i.body?.trim() || "_No description._",
    },
  };
}
