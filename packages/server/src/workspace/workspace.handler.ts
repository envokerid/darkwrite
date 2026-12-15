import {
  type CreateWorkspaceDTO,
  CreateWorkspaceDTOSchema,
  type IWorkspaceAPI,
  okVoid,
  type UpdateWorkspaceDTO,
  UpdateWorkspaceDTOSchema,
  validateSchema,
} from "@darkwrite/common";
import type { IEventHub } from "@/events/event-hub";
import type { IWorkspaceService } from "./workspace.service";
import { workspaceToDto } from "./workspace-mapper";

export function WorkspaceAPI(
  workspaceService: IWorkspaceService,
  events: IEventHub,
): IWorkspaceAPI {
  const changed = () => events.broadcast({ type: "workspaces.changed" });

  const create = (dto: CreateWorkspaceDTO) =>
    validateSchema(CreateWorkspaceDTOSchema)(dto)
      .asyncAndThen((dto) => workspaceService.createWorkspace(dto))
      .map(workspaceToDto)
      .map((workspace) => ({ workspace }))
      .andTee(changed);

  const deleteWorkspace = (id: string) =>
    workspaceService.deleteWorkspace(id).andThen(okVoid).andTee(changed);

  const getAll = () =>
    workspaceService
      .getWorkspaces()
      .map((w) => ({ workspaces: w.map(workspaceToDto) }));

  const update = (id: string, dto: UpdateWorkspaceDTO) =>
    validateSchema(UpdateWorkspaceDTOSchema)(dto)
      .asyncAndThen((dto) => workspaceService.update(id, dto))
      .map(workspaceToDto)
      .map((workspace) => ({ workspace }))
      .andTee(changed);

  return { create, delete: deleteWorkspace, getAll, update };
}
