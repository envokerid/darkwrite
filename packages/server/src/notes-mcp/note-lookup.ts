import {
  type DarkwriteServerAPI,
  type DwResultAsync,
  dwErrAsync,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";

type Api = Pick<DarkwriteServerAPI, "note" | "workspace">;

/** Finds workspaces and notes for the agent tools. */
export function NoteLookup(api: Api) {
  /** The given workspace, or the first one. */
  const workspaceIdOr = (workspaceId?: string): DwResultAsync<string> =>
    workspaceId
      ? okAsync(workspaceId)
      : api.workspace
          .getAll()
          .andThen(({ workspaces }) =>
            workspaces[0]
              ? okAsync(workspaces[0].id)
              : dwErrAsync("The server has no workspace."),
          );

  const notesIn = (workspaceId?: string) =>
    workspaceIdOr(workspaceId).andThen((id) =>
      api.note.getAllByWorkspaceId(id).map(({ notes }) => Object.values(notes)),
    );

  const noteById = (id: string) =>
    api.workspace
      .getAll()
      .andThen(({ workspaces }) =>
        ResultAsync.combine(
          workspaces.map((w) => api.note.getAllByWorkspaceId(w.id)),
        ),
      )
      .andThen((lists) => {
        const note = lists.map(({ notes }) => notes[id]).find(Boolean);
        return note ? okAsync(note) : dwErrAsync(`There is no note ${id}.`);
      });

  return { workspaceIdOr, notesIn, noteById };
}
