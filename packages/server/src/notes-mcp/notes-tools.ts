import { randomUUID } from "node:crypto";
import {
  type DarkwriteServerAPI,
  type DwResultAsync,
  dwErrAsync,
  Note,
  Rank,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";
import type { INoteMarkdown } from "./note-markdown";

type Api = Pick<DarkwriteServerAPI, "note" | "workspace">;

/** How much of a note's text a search result shows around the match. */
const SNIPPET_RADIUS = 80;

const json = (value: unknown) => JSON.stringify(value, null, 2);

/**
 * What agents can do with notes: chat agents through the server's MCP
 * endpoint, and outside agents through the same endpoint with the access
 * token. Every change goes through the note API, so open apps see it at
 * once. Agents can archive notes but never delete them for good.
 */
export function NotesTools(api: Api, markdown: INoteMarkdown) {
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

  const markdownOf = (id: string) =>
    api.note
      .getDocument(id)
      .map(({ document }) => markdown.toMarkdown(document.contents));

  const summary = (note: Note) => ({
    id: note.id,
    title: note.title || "Untitled",
    parentId: note.parentId,
    archived: !!note.isTrashed,
    modifiedAt: note.modifiedAt,
  });

  return {
    listWorkspaces: () =>
      api.workspace
        .getAll()
        .map(({ workspaces }) =>
          json(workspaces.map((w) => ({ id: w.id, name: w.name }))),
        ),

    listNotes: (args: { workspaceId?: string; includeArchived?: boolean }) =>
      notesIn(args.workspaceId).map((notes) =>
        json(
          notes
            .filter((n) => args.includeArchived || !n.isTrashed)
            .map(summary),
        ),
      ),

    searchNotes: (args: { query: string; workspaceId?: string }) => {
      const query = args.query.toLowerCase();
      return notesIn(args.workspaceId)
        .map((notes) => notes.filter((n) => !n.isTrashed))
        .andThen((notes) =>
          notes.reduce<DwResultAsync<object[]>>(
            (results, note) =>
              results.andThen((found) =>
                markdownOf(note.id)
                  .orElse(() => okAsync(""))
                  .map((text) => {
                    const at = text.toLowerCase().indexOf(query);
                    const inTitle = note.title.toLowerCase().includes(query);
                    if (at === -1 && !inTitle) return found;
                    const snippet =
                      at === -1
                        ? text.slice(0, SNIPPET_RADIUS * 2)
                        : text.slice(
                            Math.max(0, at - SNIPPET_RADIUS),
                            at + query.length + SNIPPET_RADIUS,
                          );
                    return [...found, { ...summary(note), snippet }];
                  }),
              ),
            okAsync([]),
          ),
        )
        .map(json);
    },

    readNote: (args: { id: string }) =>
      noteById(args.id).andThen((note) =>
        markdownOf(note.id).map(
          (text) => `${json(summary(note))}\n\n---\n\n${text}`,
        ),
      ),

    createNote: (args: {
      title: string;
      markdown?: string;
      parentId?: string | null;
      workspaceId?: string;
    }) =>
      workspaceIdOr(args.workspaceId)
        .andThen((workspaceId) =>
          api.note.create(
            Note.new({
              id: randomUUID(),
              title: args.title,
              parentId: args.parentId ?? null,
              workspaceId,
              // the server places it at the end of its layer
              orderHint: Rank.default().get(),
            }),
          ),
        )
        .andThen((note) =>
          args.markdown
            ? api.note
                .setDocument(
                  note.id,
                  JSON.stringify({
                    contents: markdown.fromMarkdown(args.markdown),
                    customizations: {},
                  }),
                )
                .map(() => note)
            : okAsync(note),
        )
        .map((note) => json({ created: summary(note) })),

    updateNote: (args: { id: string; title?: string; markdown?: string }) =>
      noteById(args.id)
        .andThen((note) =>
          args.title === undefined
            ? okAsync(note)
            : api.note
                .patchAll([{ id: note.id, title: args.title }])
                .map(() => note),
        )
        .andThen((note) =>
          args.markdown === undefined
            ? okAsync(note)
            : api.note
                .getDocument(note.id)
                .andThen(({ document }) =>
                  api.note.setDocument(
                    note.id,
                    JSON.stringify({
                      ...document,
                      contents: markdown.fromMarkdown(args.markdown ?? ""),
                    }),
                  ),
                )
                .map(() => note),
        )
        .map((note) => `Updated "${args.title ?? note.title}".`),

    appendToNote: (args: { id: string; markdown: string }) =>
      api.note
        .getDocument(args.id)
        .andThen(({ document }) =>
          api.note.setDocument(
            args.id,
            JSON.stringify({
              ...document,
              contents: {
                type: "doc",
                content: [
                  ...(document.contents.content ?? []),
                  ...(markdown.fromMarkdown(args.markdown).content ?? []),
                ],
              },
            }),
          ),
        )
        .map(() => "Appended."),

    moveNote: (args: { id: string; parentId: string | null }) =>
      api.note.move(args.id, args.parentId, "end").map(() => "Moved."),

    archiveNote: (args: { id: string }) =>
      api.note
        .patchAll([
          {
            id: args.id,
            isTrashed: true,
            trashedAt: new Date().toISOString(),
          },
        ])
        .map(() => "Moved to Archived. Someone can restore it from there."),
  };
}

export type INotesTools = ReturnType<typeof NotesTools>;
