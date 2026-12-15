import type { DwResultAsync } from "@darkwrite/common";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { INotesTools } from "./notes-tools";

const asToolResult = async (result: DwResultAsync<string>) =>
  (await result).match(
    (text) => ({ content: [{ type: "text" as const, text }] }),
    (error) => ({
      isError: true,
      content: [
        {
          type: "text" as const,
          text: error.cause ? `${error.message} ${error.cause}` : error.message,
        },
      ],
    }),
  );

const workspaceId = z
  .string()
  .optional()
  .describe("Workspace to use. Defaults to the first workspace.");

/** The notes tools as an MCP server. */
function notesMcpServer(tools: INotesTools, version: string) {
  const server = new McpServer({ name: "darkwrite-notes", version });

  server.registerTool(
    "list_workspaces",
    { description: "List the workspaces notes live in." },
    () => asToolResult(tools.listWorkspaces()),
  );
  server.registerTool(
    "list_notes",
    {
      description:
        "List notes with their ids, titles and parents. Archived notes are left out unless asked for.",
      inputSchema: { workspaceId, includeArchived: z.boolean().optional() },
    },
    (args) => asToolResult(tools.listNotes(args)),
  );
  server.registerTool(
    "search_notes",
    {
      description: "Find notes whose title or text contains the query.",
      inputSchema: { query: z.string().min(1), workspaceId },
    },
    (args) => asToolResult(tools.searchNotes(args)),
  );
  server.registerTool(
    "read_note",
    {
      description: "Read a note as Markdown, with its title and parent.",
      inputSchema: { id: z.string() },
    },
    (args) => asToolResult(tools.readNote(args)),
  );
  server.registerTool(
    "create_note",
    {
      description:
        "Create a note. Give parentId to nest it under another note.",
      inputSchema: {
        title: z.string(),
        markdown: z.string().optional(),
        parentId: z.string().nullable().optional(),
        workspaceId,
      },
    },
    (args) => asToolResult(tools.createNote(args)),
  );
  server.registerTool(
    "update_note",
    {
      description:
        "Rename a note, or replace its whole text with new Markdown. People with the note open see the change at once.",
      inputSchema: {
        id: z.string(),
        title: z.string().optional(),
        markdown: z.string().optional(),
      },
    },
    (args) => asToolResult(tools.updateNote(args)),
  );
  server.registerTool(
    "append_to_note",
    {
      description: "Add Markdown to the end of a note.",
      inputSchema: { id: z.string(), markdown: z.string() },
    },
    (args) => asToolResult(tools.appendToNote(args)),
  );
  server.registerTool(
    "move_note",
    {
      description:
        "Move a note under another note, or to the top level with parentId null.",
      inputSchema: { id: z.string(), parentId: z.string().nullable() },
    },
    (args) => asToolResult(tools.moveNote(args)),
  );
  server.registerTool(
    "archive_note",
    {
      description:
        "Move a note to Archived. Notes cannot be deleted for good with these tools.",
      inputSchema: { id: z.string() },
    },
    (args) => asToolResult(tools.archiveNote(args)),
  );

  return server;
}

/** Answers one MCP request over Streamable HTTP. Stateless: every request
 * gets its own server, since the tools keep no session state. */
export async function handleNotesMcpRequest(
  request: Request,
  tools: INotesTools,
  version: string,
) {
  const server = notesMcpServer(tools, version);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  await server.close();
  return response;
}
