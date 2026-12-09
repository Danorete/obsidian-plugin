import { Notice, TFile, TFolder } from "obsidian";
import type ClaudeObsidianPlugin from "../main";
import { buildIndex, describeNote, NoteInfo, renderIndexBlock, upsertIndexBlock } from "../lib/folderIndex";
import { FolderPicker } from "./frontmatterBatch";

/** Builds or refreshes a folder's index note: `Folder/Folder.md`, linking every note with a one-line description. */
export function registerFolderIndex(plugin: ClaudeObsidianPlugin) {
  plugin.addCommand({
    id: "update-folder-index",
    name: "Build or update folder index note",
    callback: () => new FolderPicker(plugin.app, (folder) => updateFolderIndex(plugin, folder)).open(),
  });

  plugin.registerEvent(
    plugin.app.workspace.on("file-menu", (menu, file) => {
      if (!(file instanceof TFolder) || file.isRoot()) return;
      menu.addItem((i) =>
        i.setTitle("Build or update index note").setIcon("list-tree").onClick(() => updateFolderIndex(plugin, file))
      );
    })
  );
}

async function updateFolderIndex(plugin: ClaudeObsidianPlugin, folder: TFolder) {
  const { app } = plugin;
  if (folder.isRoot()) {
    new Notice("Pick a folder. The vault root has no index note.");
    return;
  }
  try {
    const hubPath = `${folder.path}/${folder.name}.md`;
    const prefix = `${folder.path}/`;
    const notes: NoteInfo[] = [];
    for (const f of app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(prefix) || f.path === hubPath) continue;
      notes.push({
        path: f.path,
        link: app.metadataCache.fileToLinktext(f, hubPath, true),
        description: describeNote(await app.vault.cachedRead(f), app.metadataCache.getFileCache(f)?.frontmatter),
      });
    }

    const groups = buildIndex(folder.path, notes);
    const block = renderIndexBlock(groups);
    const count = groups.reduce((n, g) => n + g.items.length, 0);

    const existing = app.vault.getAbstractFileByPath(hubPath);
    let hub: TFile;
    if (existing instanceof TFile) {
      hub = existing;
      // Only the generated block is replaced; anything you wrote around it stays.
      await app.vault.process(hub, (content) => upsertIndexBlock(content, block));
    } else {
      hub = await app.vault.create(hubPath, `# ${folder.name}\n\n${block}\n`);
    }
    await app.workspace.getLeaf(false).openFile(hub);
    new Notice(`${hub.basename}: index lists ${count} note${count === 1 ? "" : "s"}.`);
  } catch (err) {
    plugin.showError(err);
  }
}
