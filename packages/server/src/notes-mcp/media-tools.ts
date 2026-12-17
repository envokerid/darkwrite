import {
  type DarkwriteServerAPI,
  type DwResultAsync,
  dwErrAsync,
  MEDIA_PROVIDERS,
  parseMediaModelRef,
} from "@darkwrite/common";
import type { JSONContent } from "@tiptap/core";
import { okAsync } from "neverthrow";
import type {
  IMediaGenerationService,
  ImageRequest,
  MediaFile,
  MediaJob,
  VideoRequest,
} from "@/media/media-generation.service";
import type { IMediaSettingsService } from "@/media/media-settings.service";
import type { IModelSchemaService } from "@/media/model-schema.service";
import { NoteLookup } from "./note-lookup";
import { embedNode } from "./note-markdown";

type Api = Pick<DarkwriteServerAPI, "note" | "workspace">;

/** How long a tool call waits for a job before it hands back the job id.
 * Agents give up on tool calls that take much longer. */
const TOOL_WAIT_MS = 45 * 1000;

const json = (value: unknown) => JSON.stringify(value, null, 2);

/** A stored default model, as the provider and model arguments. */
const asChoice = (ref: string | null) => {
  const parsed = ref ? parseMediaModelRef(ref) : null;
  return parsed ? { provider: parsed.providerId, model: parsed.modelId } : null;
};

type Placement = { noteId?: string; workspaceId?: string };
type ImageArgs = Omit<ImageRequest, "kind" | "workspaceId"> & Placement;
type VideoArgs = Omit<VideoRequest, "kind" | "workspaceId"> & Placement;

const describeJob = (job: MediaJob, noteId?: string) => {
  const base = {
    jobId: job.id,
    provider: job.provider,
    model: job.model,
    quality: job.quality,
    aspectRatio: job.aspectRatio,
    status: job.status,
  };
  switch (job.status) {
    case "running":
      return json({
        ...base,
        next: "Still working. Call get_media_job with this jobId to wait for it.",
      });
    case "failed":
      return json({ ...base, error: job.error });
    case "done":
      return json({
        ...base,
        files: job.result.files.map((f) => ({
          ...f,
          markdown:
            `![${f.mediaType.startsWith("video/") ? "video" : ""}]` +
            `(embed://${f.embedId})`,
        })),
        addedToNote: noteId ?? null,
        warnings: job.result.warnings,
      });
  }
};

/** Image and video generation for agents, next to the notes tools. Results
 * are stored as embeds, and added to a note when one is given. */
export function MediaTools(deps: {
  api: Api;
  settings: IMediaSettingsService;
  generation: IMediaGenerationService;
  schemas: IModelSchemaService;
}) {
  const { api, settings, generation, schemas } = deps;
  const { workspaceIdOr, noteById } = NoteLookup(api);
  /** The note each running job adds its files to. */
  const jobNotes = new Map<string, string>();

  const appendFiles = (noteId: string, files: MediaFile[]) =>
    api.note.getDocument(noteId).andThen(({ document }) =>
      api.note.setDocument(
        noteId,
        JSON.stringify({
          ...document,
          contents: {
            type: "doc",
            content: [
              ...(document.contents.content ?? []),
              ...files.map(
                (f): JSONContent => embedNode(f.embedId, f.mediaType),
              ),
            ],
          },
        }),
      ),
    );

  /** The workspace results go to: the note's, or the given one. */
  const placement = (args: Placement): DwResultAsync<string> =>
    args.noteId
      ? noteById(args.noteId).map((note) => note.workspaceId)
      : workspaceIdOr(args.workspaceId);

  const startAndWait = (
    request: ImageRequest | VideoRequest,
    noteId: string | undefined,
  ) =>
    generation
      .start(request, (files) =>
        noteId ? appendFiles(noteId, files) : okAsync(undefined),
      )
      .andThen((job) => {
        if (noteId) jobNotes.set(job.id, noteId);
        return generation.wait(job.id, TOOL_WAIT_MS);
      })
      .map((job) => describeJob(job, noteId));

  return {
    /** The user's default qualities, for the tool descriptions. */
    defaultQualities: () => {
      const current = settings.get();
      return {
        image: current.defaultImageQuality,
        video: current.defaultVideoQuality,
      };
    },

    listMediaModels: () => {
      const current = settings.get();
      const configured = MEDIA_PROVIDERS.filter(
        (p) => current.credentials[p.id],
      );
      if (configured.length === 0)
        return dwErrAsync(
          "No image or video provider is set up. Ask the user to add an API key in Settings → Media generation.",
        );
      return okAsync(
        json({
          defaultImageModel: asChoice(current.defaultImageModel),
          defaultVideoModel: asChoice(current.defaultVideoModel),
          defaultImageQuality: current.defaultImageQuality,
          defaultVideoQuality: current.defaultVideoQuality,
          providers: configured.map((p) => ({
            id: p.id,
            name: p.name,
            imageModels: p.imageModels,
            videoModels: p.videoModels,
            imageInputs: {
              referenceImages: p.imageReferences,
              mask: p.imageMask,
              quality: p.quality ?? false,
            },
            videoInputs: p.video && { ...p.video, quality: p.quality ?? false },
          })),
          notSetUp: MEDIA_PROVIDERS.filter(
            (p) => !current.credentials[p.id],
          ).map((p) => p.name),
          hint: "Pass a provider id as provider and a model id as model. The model lists are suggestions: any model id the provider takes works, such as openai/gpt-image-2.6-flare on replicate. Pass a quality with every image and video: the defaults above are the user's choice, auto leaves it to the model. Inputs are what the provider can take; some of its models take less, and the result says what was ignored. For settings beyond the tool's arguments, get_model_schema lists what a Replicate or fal model takes.",
        }),
      );
    },

    generateImage: ({ noteId, workspaceId, ...args }: ImageArgs) =>
      placement({ noteId, workspaceId }).andThen((target) =>
        startAndWait({ ...args, kind: "image", workspaceId: target }, noteId),
      ),

    generateVideo: ({ noteId, workspaceId, ...args }: VideoArgs) =>
      placement({ noteId, workspaceId }).andThen((target) =>
        startAndWait({ ...args, kind: "video", workspaceId: target }, noteId),
      ),

    getModelSchema: (args: { provider: string; model: string }) =>
      schemas.get(args.provider, args.model).map((schema) =>
        json({
          ...schema,
          howToPass: `Pass settings without an argument as providerOptions: { "${schema.provider}": { <name>: <value> } }. Settings with an argument go there instead. For a file setting, pass a stored file as "embed://<id>" (in an array if the setting takes several); the server sends the file itself. Use this when the model names its image or video inputs differently from what references fill.`,
        }),
      ),

    getMediaJob: (args: { jobId: string }) =>
      generation
        .wait(args.jobId, TOOL_WAIT_MS)
        .map((job) => describeJob(job, jobNotes.get(job.id))),
  };
}

export type IMediaTools = ReturnType<typeof MediaTools>;
