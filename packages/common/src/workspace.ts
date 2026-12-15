import type { WorkspaceConfig } from "@/workspace-config";

export interface Workspace {
  id: string;
  name: string;
  iconUrl?: string | null;
  createdAt: string;
  config: WorkspaceConfig;
}

/** @deprecated use `Workspace` instead */
export type WorkspaceDTO = Workspace;

export interface WorkspaceResponseDTO {
  workspace: Workspace;
}

export interface WorkspacesResponseDTO {
  workspaces: Workspace[];
}

/** The name the server gives the workspace it creates on first start.
 * Onboarding renames it; a server whose workspace still has this name has
 * not been set up yet. */
export const DEFAULT_WORKSPACE_NAME = "My Workspace";
