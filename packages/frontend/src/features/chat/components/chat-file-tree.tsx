import type { ChatFileChange, ChatFileChangesData } from "@darkwrite/common";
import {
  ChevronRightIcon,
  FileIcon,
  FileMinusIcon,
  FilePlusIcon,
  FolderIcon,
  FolderTreeIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import { Button } from "@/components/ai-elements/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ai-elements/collapsible";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ai-elements/trace";

type FileNode =
  | { type: "folder"; name: string; path: string; children: FileNode[] }
  | { type: "file"; name: string; path: string; change: ChatFileChange };

/** Builds a folder tree from the changed files, relative to the agent's
 * folder. Folders with one child folder are merged, as editors show them. */
export function fileTreeOf(cwd: string, files: ChatFileChange[]): FileNode[] {
  const root: FileNode[] = [];
  const prefix = cwd.replace(/[\\/]+$/, "");
  for (const change of files) {
    const relative = change.path.startsWith(`${prefix}/`)
      ? change.path.slice(prefix.length + 1)
      : change.path.replace(/^[\\/]+/, "");
    const segments = relative.split(/[\\/]/).filter(Boolean);
    let level = root;
    let path = prefix;
    segments.forEach((segment, index) => {
      path = `${path}/${segment}`;
      if (index === segments.length - 1) {
        level.push({ type: "file", name: segment, path: change.path, change });
        return;
      }
      let folder = level.find(
        (node): node is Extract<FileNode, { type: "folder" }> =>
          node.type === "folder" && node.name === segment,
      );
      if (!folder) {
        folder = { type: "folder", name: segment, path, children: [] };
        level.push(folder);
      }
      level = folder.children;
    });
  }
  const compact = (nodes: FileNode[]): FileNode[] =>
    nodes.map((node) => {
      if (node.type === "file") return node;
      let current = node;
      while (
        current.children.length === 1 &&
        current.children[0].type === "folder"
      ) {
        const child = current.children[0];
        current = { ...child, name: `${current.name}/${child.name}` };
      }
      return { ...current, children: compact(current.children) };
    });
  return compact(root);
}

const CHANGE_ICONS = {
  added: FilePlusIcon,
  deleted: FileMinusIcon,
  modified: FileIcon,
  moved: FileIcon,
};

function FileTreeNode({ node }: { node: FileNode }) {
  const { t } = useTranslation();
  if (node.type === "folder")
    return (
      <Collapsible defaultOpen>
        <CollapsibleTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start font-normal aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50"
            />
          }
        >
          <ChevronRightIcon className="transition-transform group-data-panel-open/button:rotate-90" />
          <FolderIcon />
          {node.name}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="ml-4 flex flex-col">
            {node.children.map((child) => (
              <FileTreeNode key={child.path} node={child} />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  const { change } = node;
  const Icon = CHANGE_ICONS[change.kind];
  return (
    <Button
      variant="ghost"
      size="sm"
      className="w-full justify-start font-normal"
      title={t("chat.files.reveal")}
      disabled={change.kind === "deleted"}
      onClick={() =>
        DarkwriteAPIClient.desktop.shell.showItemInFolder(node.path)
      }
    >
      <Icon />
      <span className={change.kind === "deleted" ? "line-through" : undefined}>
        {node.name}
      </span>
      <span className="ml-auto flex gap-1 font-mono text-xs">
        {change.additions > 0 && (
          <span className="text-emerald-600 dark:text-emerald-400">
            +{change.additions}
          </span>
        )}
        {change.deletions > 0 && (
          <span className="text-destructive">−{change.deletions}</span>
        )}
      </span>
    </Button>
  );
}

/** The files the agent changed in a turn, as the AI Elements File Tree.
 * A file opens in the system file manager. */
export function ChatFileTree({ data }: { data: ChatFileChangesData }) {
  const { t } = useTranslation();
  if (data.files.length === 0) return null;
  const additions = data.files.reduce((sum, f) => sum + f.additions, 0);
  const deletions = data.files.reduce((sum, f) => sum + f.deletions, 0);
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <FolderTreeIcon />
            </TraceIcon>
            <TraceTitle>
              {t("chat.files.changed", {
                count: data.files.length,
                additions,
                deletions,
              })}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="flex max-w-md flex-col text-sm">
            {fileTreeOf(data.cwd, data.files).map((node) => (
              <FileTreeNode key={node.path} node={node} />
            ))}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
