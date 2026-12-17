import type { DwResultAsync } from "@darkwrite/common";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { IMediaTools } from "./media-tools";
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

const reference = z
  .object({
    embedId: z
      .string()
      .optional()
      .describe(
        "An image or video in a note. read_note shows them as ![](embed://<embedId>).",
      ),
    url: z.string().optional().describe("An http(s) address of the file."),
    path: z
      .string()
      .optional()
      .describe("An absolute path to a file in your chat's folder."),
    role: z
      .enum(["image", "mask", "start_frame", "last_frame", "reference"])
      .optional(),
  })
  .describe("Give exactly one of embedId, url or path.");

const placement = {
  noteId: z
    .string()
    .optional()
    .describe("Add the results to the end of this note."),
  workspaceId,
};

const common = {
  prompt: z.string().min(1),
  provider: z
    .string()
    .optional()
    .describe(
      "Provider id from list_media_models, such as replicate. Leave provider and model out to use the user's default model.",
    ),
  model: z
    .string()
    .optional()
    .describe(
      "Model id as the provider names it, such as openai/gpt-image-2.6-flare for replicate. Required with provider.",
    ),
  aspectRatio: z
    .string()
    .optional()
    .describe("Such as 16:9 or 1:1. Left out, the model picks."),
  seed: z.number().int().optional(),
  providerOptions: z
    .record(z.string(), z.record(z.string(), z.json()))
    .optional()
    .describe(
      "Settings only one provider knows, keyed by provider, such as { fal: { loop: true } }. For Replicate and fal models, get_model_schema lists the names and values the model takes. A value embed://<id> is replaced with that stored file.",
    ),
  ...placement,
};

/** What the tools tell agents about the user's default quality. Built for
 * each request, so agents learn the current one before they call. */
const qualityNote = (kind: string, userDefault: string | null) =>
  userDefault
    ? `The user's default ${kind} quality is "${userDefault}": pass it unless the user asks for another.`
    : `The user set no default ${kind} quality: pass auto unless the user asks for one.`;

const qualityArg = (kind: string, userDefault: string | null) =>
  z
    .string()
    .min(1)
    .describe(
      `Such as low, medium, high, xhigh or max; auto leaves it to the model. Lower is faster and cheaper. ${qualityNote(kind, userDefault)} Providers whose inputs include quality (list_media_models) use it; for a model without a quality setting, pass auto. get_model_schema lists the values a Replicate or fal model takes.`,
    );

/** The notes tools, with media generation, as an MCP server. */
function notesMcpServer(
  tools: INotesTools,
  media: IMediaTools,
  version: string,
) {
  const server = new McpServer({ name: "darkwrite-notes", version });
  const qualities = media.defaultQualities();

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

  server.registerTool(
    "list_media_models",
    {
      description:
        "List the image and video models the user set up, the defaults, and which reference inputs each provider takes.",
    },
    () => asToolResult(media.listMediaModels()),
  );
  server.registerTool(
    "get_model_schema",
    {
      description:
        "Look up the settings an image or video model takes, with their types, allowed values and defaults, before passing providerOptions to generate_image or generate_video. Works for Replicate and fal models, which publish a schema; other providers have none.",
      inputSchema: {
        provider: z.string().describe("Provider id, such as replicate."),
        model: z
          .string()
          .describe(
            "Model id as the provider names it, such as openai/gpt-image-2.5-flare.",
          ),
      },
    },
    (args) => asToolResult(media.getModelSchema(args)),
  );
  server.registerTool(
    "generate_image",
    {
      description: `Make images from a prompt. To edit or follow existing images, pass them as references with the role image (the default) and, for models that take one, a mask with the role mask. Results are stored as embeds; pass noteId to add them to a note. Returns a jobId to check with get_media_job if it takes long. ${qualityNote("image", qualities.image)}`,
      inputSchema: {
        ...common,
        quality: qualityArg("image", qualities.image),
        references: z.array(reference).optional(),
        n: z.number().int().min(1).max(10).optional(),
        size: z.string().optional().describe("Such as 1024x1024."),
      },
    },
    (args) => asToolResult(media.generateImage(args)),
  );
  server.registerTool(
    "generate_video",
    {
      description: `Make a video from a prompt. References are optional: role start_frame or last_frame for an image the video starts or ends on, and role reference (the default) for images or videos the video should follow, such as a character, a style or a motion. A last_frame cannot be combined with references. list_media_models says which providers take which. Videos take minutes: this returns a jobId to check with get_media_job. Results are stored as embeds; pass noteId to add them to a note. ${qualityNote("video", qualities.video)}`,
      inputSchema: {
        ...common,
        quality: qualityArg("video", qualities.video),
        references: z.array(reference).optional(),
        resolution: z.string().optional().describe("Such as 1280x720."),
        duration: z.number().positive().optional().describe("In seconds."),
        fps: z.number().int().positive().optional(),
        generateAudio: z.boolean().optional(),
      },
    },
    (args) => asToolResult(media.generateVideo(args)),
  );
  server.registerTool(
    "get_media_job",
    {
      description:
        "Wait for an image or video job and get its files. Waits up to about 45 seconds; call it again while the status is running.",
      inputSchema: { jobId: z.string() },
    },
    (args) => asToolResult(media.getMediaJob(args)),
  );

  return server;
}

/** Answers one MCP request over Streamable HTTP. Stateless: every request
 * gets its own server, since the tools keep no session state. */
export async function handleNotesMcpRequest(
  request: Request,
  tools: INotesTools,
  media: IMediaTools,
  version: string,
) {
  const server = notesMcpServer(tools, media, version);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  await server.close();
  return response;
}
