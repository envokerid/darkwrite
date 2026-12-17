import { randomUUID } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { sep } from "node:path";
import {
  buildDwError,
  type DwResultAsync,
  dwErrAsync,
  findMediaProvider,
  type MediaProviderInfo,
  parseMediaModelRef,
} from "@darkwrite/common";
import {
  experimental_generateVideo,
  type GenerateImageResult,
  generateImage,
} from "ai";
import mime from "mime";
import { errAsync, okAsync, ResultAsync } from "neverthrow";
import type { IEmbedService } from "@/embed/embed.service";
import log from "@/lib/log";
import { createMediaProvider, type MediaProvider } from "./media-providers";
import type { IMediaSettingsService } from "./media-settings.service";

/** Where a reference comes from: an embed in a note, a web address, or a
 * file in one of the folders agents work in. */
export interface MediaReference {
  embedId?: string;
  url?: string;
  path?: string;
  role?: MediaReferenceRole;
}

/** `image` and `mask` are for images; the rest are for videos. A video
 * reference without a role is a reference image or video. */
export type MediaReferenceRole =
  | "image"
  | "mask"
  | "start_frame"
  | "last_frame"
  | "reference";

type Ratio = `${number}:${number}`;
type Size = `${number}x${number}`;
type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

interface CommonRequest {
  /** A provider id, such as `replicate`. Leave it and `model` out to use
   * the default model. */
  provider?: string;
  /** The model id as the provider names it, such as
   * `openai/gpt-image-2.6-flare` on Replicate. */
  model?: string;
  prompt: string;
  references?: MediaReference[];
  aspectRatio?: string;
  /** Such as `low` or `high`, for providers that take one; `auto` leaves
   * it to the model. */
  quality?: string;
  seed?: number;
  providerOptions?: Record<string, Record<string, JsonValue>>;
  /** Where the results are stored. */
  workspaceId: string;
}

export interface ImageRequest extends CommonRequest {
  kind: "image";
  n?: number;
  size?: string;
}

export interface VideoRequest extends CommonRequest {
  kind: "video";
  resolution?: string;
  duration?: number;
  fps?: number;
  generateAudio?: boolean;
}

export type MediaRequest = ImageRequest | VideoRequest;

export interface MediaFile {
  embedId: string;
  mediaType: string;
}

export interface MediaJobResult {
  files: MediaFile[];
  /** Inputs or settings the model ignored. */
  warnings: string[];
}

export type MediaJob = {
  id: string;
  kind: MediaRequest["kind"];
  provider: string;
  model: string;
  /** As the agent asked for them. */
  quality: string | null;
  aspectRatio: string | null;
  startedAt: number;
} & (
  | { status: "running" }
  | { status: "done"; result: MediaJobResult }
  | { status: "failed"; error: string }
);

/** How long a finished job can still be looked up. */
const JOB_TTL_MS = 60 * 60 * 1000;
/** Video models take minutes; the SDK polls them until this runs out. */
const VIDEO_TIMEOUT_MS = 20 * 60 * 1000;
const MAX_REFERENCE_BYTES = 100 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60 * 1000;

const EMBED_VALUE = /^embed:\/\/([A-Za-z0-9-]{1,64})$/;

const isRatio = (s: string): s is Ratio => /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(s);
const isSize = (s: string): s is Size => /^\d+x\d+$/.test(s);

type Warning = GenerateImageResult["warnings"][number];

const describeWarning = (w: Warning) => {
  switch (w.type) {
    case "unsupported":
      return `Not supported, ignored: ${w.feature}${w.details ? ` (${w.details})` : ""}`;
    case "compatibility":
      return `Used in compatibility mode: ${w.feature}${w.details ? ` (${w.details})` : ""}`;
    default:
      return w.message;
  }
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface LoadedReference {
  data: Uint8Array;
  mediaType: string;
  role: MediaReferenceRole | undefined;
}

/** Checks that the provider takes the references, so a request is not paid
 * for when its references would be dropped. */
function checkReferences(
  info: MediaProviderInfo,
  kind: MediaRequest["kind"],
  refs: LoadedReference[],
): string | null {
  const isReference = (r: LoadedReference) =>
    r.role === "reference" || r.role === undefined;
  if (
    kind === "video" &&
    refs.some((r) => r.role === "last_frame") &&
    refs.some(isReference)
  )
    return "A last_frame cannot be combined with reference images or videos. Use a start_frame with references, or frames alone.";
  for (const ref of refs) {
    const isVideo = ref.mediaType.startsWith("video/");
    if (kind === "image") {
      if (ref.role === "mask" && !info.imageMask)
        return `${info.name} image models do not take a mask.`;
      if (!info.imageReferences)
        return `${info.name} image models do not take reference images.`;
      if (isVideo) return "Image models take images only, not videos.";
      continue;
    }
    const video = info.video;
    if (!video) return `${info.name} does not make videos.`;
    if (ref.role === "start_frame" && !video.startFrame)
      return `${info.name} video models do not take a start frame.`;
    if (ref.role === "last_frame" && !video.lastFrame)
      return `${info.name} video models do not take a last frame.`;
    if (isReference(ref)) {
      if (isVideo && !video.referenceVideos)
        return `${info.name} video models do not take reference videos.`;
      if (!isVideo && !video.referenceImages)
        return `${info.name} video models do not take reference images. Use the start_frame role to begin the video with an image.`;
    }
  }
  return null;
}

/** Makes images and videos with the providers set up in the media
 * settings, and stores every result as an embed. A request runs as a job,
 * since a video can take longer than a tool call may wait. */
export function MediaGenerationService(deps: {
  settings: Pick<IMediaSettingsService, "get">;
  embeds: Pick<IEmbedService, "createFromArrayBuffer" | "getEmbedFile">;
  /** Folders a reference may be read from by path. */
  readableDirs: string[];
  createProvider?: typeof createMediaProvider;
  /** Runs for each stored file. */
  onSaved?: (file: MediaFile) => void;
}) {
  const createProvider = deps.createProvider ?? createMediaProvider;
  const jobs = new Map<string, MediaJob>();
  const settled = new Map<string, Promise<void>>();

  const forgetOldJobs = () => {
    const now = Date.now();
    for (const [id, job] of jobs)
      if (job.status !== "running" && now - job.startedAt > JOB_TTL_MS) {
        jobs.delete(id);
        settled.delete(id);
      }
  };

  const resolveModel = (
    kind: MediaRequest["kind"],
    providerId: string | undefined,
    modelId: string | undefined,
  ): DwResultAsync<{
    info: MediaProviderInfo;
    provider: MediaProvider;
    providerId: string;
    modelId: string;
  }> => {
    const current = deps.settings.get();
    let chosen: { providerId: string; modelId: string } | null = null;
    if (providerId && modelId) {
      chosen = { providerId, modelId };
    } else if (providerId || modelId) {
      return dwErrAsync(
        "Pass both provider and model, or neither to use the default model.",
      );
    } else {
      const ref =
        kind === "image"
          ? current.defaultImageModel
          : current.defaultVideoModel;
      chosen = ref ? parseMediaModelRef(ref) : null;
    }
    if (!chosen)
      return dwErrAsync(
        `No ${kind} model was given and there is no default. Pick one with list_media_models.`,
      );
    const { providerId: id, modelId: model } = chosen;
    const info = findMediaProvider(id);
    if (!info)
      return dwErrAsync(
        `There is no provider "${id}". Use a provider id from list_media_models.`,
      );
    return createProvider(id, current.credentials[id] ?? {})
      .asyncAndThen((provider) => okAsync(provider))
      .andThen((provider) =>
        (kind === "image" ? provider.image : provider.video)
          ? okAsync({ info, provider, providerId: id, modelId: model })
          : dwErrAsync(`${info.name} does not make ${kind}s.`),
      );
  };

  const readAllowedFile = (path: string) =>
    ResultAsync.fromPromise(
      (async () => {
        const real = await realpath(path);
        const dirs = await Promise.all(
          deps.readableDirs.map((d) => realpath(d)),
        );
        if (!dirs.some((d) => real.startsWith(d + sep))) return null;
        return readFile(real);
      })(),
      (e) => buildDwError(`Could not read ${path}.`, errorText(e)),
    ).andThen((buffer) =>
      buffer
        ? okAsync(buffer)
        : dwErrAsync(
            `${path} is outside the folders agents work in. Use an embed id or a URL.`,
          ),
    );

  const fetchUrl = (url: string) => {
    if (!/^https?:\/\//i.test(url))
      return dwErrAsync<LoadedReference>(`${url} is not a web address.`);
    return ResultAsync.fromPromise(
      (async () => {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const length = Number(response.headers.get("content-length") ?? 0);
        if (length > MAX_REFERENCE_BYTES) throw new Error("It is too large.");
        const data = new Uint8Array(await response.arrayBuffer());
        if (data.byteLength > MAX_REFERENCE_BYTES)
          throw new Error("It is too large.");
        const type = response.headers.get("content-type")?.split(";")[0];
        return { data, mediaType: type || mime.getType(url) || "" };
      })(),
      (e) => buildDwError(`Could not download ${url}.`, errorText(e)),
    ).map((file) => ({ ...file, role: undefined }));
  };

  const loadReference = (
    ref: MediaReference,
  ): DwResultAsync<LoadedReference> => {
    const sources = [ref.embedId, ref.url, ref.path].filter(Boolean);
    if (sources.length !== 1)
      return dwErrAsync(
        "Give each reference exactly one of embedId, url or path.",
      );
    const loaded: DwResultAsync<Omit<LoadedReference, "role">> = ref.embedId
      ? deps.embeds.getEmbedFile(ref.embedId).map(({ embed, buffer }) => ({
          data: new Uint8Array(buffer),
          mediaType: mime.getType(embed.fileType) ?? "",
        }))
      : ref.url
        ? fetchUrl(ref.url)
        : readAllowedFile(ref.path ?? "").map((buffer) => ({
            data: new Uint8Array(buffer),
            mediaType: mime.getType(ref.path ?? "") ?? "",
          }));
    return loaded.andThen((file) =>
      file.mediaType.startsWith("image/") || file.mediaType.startsWith("video/")
        ? okAsync({ ...file, role: ref.role })
        : dwErrAsync(
            `A reference must be an image or a video, not "${file.mediaType || "unknown"}".`,
          ),
    );
  };

  const save = (
    files: { uint8Array: Uint8Array; mediaType: string }[],
    workspaceId: string,
  ) =>
    ResultAsync.combine(
      files.map((file) =>
        deps.embeds
          .createFromArrayBuffer(
            new Uint8Array(file.uint8Array).buffer,
            mime.getExtension(file.mediaType) ?? "bin",
            workspaceId,
          )
          .map((embed) => ({ embedId: embed.id, mediaType: file.mediaType }))
          .andTee((saved) => deps.onSaved?.(saved)),
      ),
    );

  /** Sends the quality the agent chose as the provider's own option. No
   * default is filled in here: the tools tell agents the user's default
   * quality, and agents pass the one they want. */
  const prepare = (
    request: MediaRequest,
    info: MediaProviderInfo,
    providerId: string,
  ): { request: MediaRequest; warnings: string[] } => {
    const warnings: string[] = [];
    if (request.aspectRatio && !isRatio(request.aspectRatio))
      warnings.push(
        `Aspect ratio "${request.aspectRatio}" was ignored. Write it as width:height, such as 16:9.`,
      );
    const quality = request.quality?.trim();
    // auto leaves it to the model
    if (!quality || quality === "auto") return { request, warnings };
    if (!info.quality) {
      warnings.push(
        `${info.name} models take no quality setting; it was ignored.`,
      );
      return { request, warnings };
    }
    const options = request.providerOptions;
    return {
      request: {
        ...request,
        // a quality given in providerOptions wins
        providerOptions: {
          ...options,
          [providerId]: { quality, ...options?.[providerId] },
        },
      },
      warnings,
    };
  };

  const run = (
    request: MediaRequest,
    provider: MediaProvider,
    modelId: string,
    refs: LoadedReference[],
  ): DwResultAsync<MediaJobResult> => {
    const aspectRatio =
      request.aspectRatio && isRatio(request.aspectRatio)
        ? request.aspectRatio
        : undefined;
    const common = {
      aspectRatio,
      seed: request.seed,
      providerOptions: request.providerOptions,
    };

    if (request.kind === "image") {
      const makeModel = provider.image;
      if (!makeModel) return dwErrAsync("This provider makes no images.");
      const images = refs.filter((r) => r.role !== "mask").map((r) => r.data);
      const mask = refs.find((r) => r.role === "mask")?.data;
      return ResultAsync.fromPromise(
        generateImage({
          ...common,
          model: makeModel(modelId),
          prompt:
            images.length > 0 || mask
              ? { text: request.prompt, images, mask }
              : request.prompt,
          n: request.n,
          size: request.size && isSize(request.size) ? request.size : undefined,
        }),
        (e) => buildDwError("The image could not be made.", errorText(e)),
      ).andThen((result) =>
        save(result.images, request.workspaceId).map((files) => ({
          files,
          warnings: result.warnings.map(describeWarning),
        })),
      );
    }

    const makeModel = provider.video;
    if (!makeModel) return dwErrAsync("This provider makes no videos.");
    const frame = (role: MediaReferenceRole) =>
      refs.find((r) => r.role === role)?.data;
    const first = frame("start_frame");
    const last = frame("last_frame");
    // The SDK drops references when frameImages are given, so a lone start
    // frame goes in as the prompt's image, which keeps them.
    const frameImages = last
      ? [
          ...(first
            ? [{ image: first, frameType: "first_frame" as const }]
            : []),
          { image: last, frameType: "last_frame" as const },
        ]
      : undefined;
    const prompt =
      first && !last ? { image: first, text: request.prompt } : request.prompt;
    const inputReferences = refs
      .filter((r) => r.role === "reference" || r.role === undefined)
      .map((r) => ({ data: r.data, mediaType: r.mediaType }));
    return ResultAsync.fromPromise(
      experimental_generateVideo({
        ...common,
        model: makeModel(modelId),
        prompt,
        frameImages,
        inputReferences:
          inputReferences.length > 0 ? inputReferences : undefined,
        resolution:
          request.resolution && isSize(request.resolution)
            ? request.resolution
            : undefined,
        duration: request.duration,
        fps: request.fps,
        generateAudio: request.generateAudio,
        poll: { timeoutMs: VIDEO_TIMEOUT_MS },
      }),
      (e) => buildDwError("The video could not be made.", errorText(e)),
    ).andThen((result) =>
      save(result.videos, request.workspaceId).map((files) => ({
        files,
        warnings: result.warnings.map(describeWarning),
      })),
    );
  };

  /** `embed://<id>` strings anywhere in providerOptions become the file as
   * a data URI. Agents use them to fill a model's own file inputs, which
   * the SDK's references may not reach, such as `input_images` or
   * `first_frame_image` on Replicate. */
  const expandValue = (value: JsonValue): DwResultAsync<JsonValue> => {
    if (typeof value === "string") {
      const id = EMBED_VALUE.exec(value)?.[1];
      return id
        ? loadReference({ embedId: id }).map(
            (file) =>
              `data:${file.mediaType};base64,${Buffer.from(file.data).toString("base64")}`,
          )
        : okAsync(value);
    }
    if (Array.isArray(value))
      return ResultAsync.combine(value.map(expandValue));
    if (value !== null && typeof value === "object") return expandObject(value);
    return okAsync(value);
  };

  const expandObject = (
    value: Record<string, JsonValue>,
  ): DwResultAsync<Record<string, JsonValue>> => {
    const entries = Object.entries(value);
    return ResultAsync.combine(entries.map(([, v]) => expandValue(v))).map(
      (values) => Object.fromEntries(entries.map(([k], i) => [k, values[i]])),
    );
  };

  const expandOptions = (
    options: CommonRequest["providerOptions"],
  ): DwResultAsync<CommonRequest["providerOptions"]> => {
    if (!options) return okAsync(undefined);
    const providers = Object.entries(options);
    return ResultAsync.combine(
      providers.map(([, settings]) => expandObject(settings)),
    ).map((expanded) =>
      Object.fromEntries(providers.map(([name], i) => [name, expanded[i]])),
    );
  };

  /** Checks the request and starts it. The job runs on even when nobody
   * waits for it; `afterSave` runs once its files are stored. */
  const start = (
    request: MediaRequest,
    afterSave?: (files: MediaFile[]) => DwResultAsync<void>,
  ): DwResultAsync<MediaJob> =>
    resolveModel(request.kind, request.provider, request.model).andThen(
      ({ info, provider, providerId, modelId }) =>
        ResultAsync.combine([
          ResultAsync.combine((request.references ?? []).map(loadReference)),
          expandOptions(request.providerOptions),
        ]).andThen(([refs, providerOptions]) => {
          const problem = checkReferences(info, request.kind, refs);
          if (problem) return dwErrAsync<MediaJob>(problem);

          forgetOldJobs();
          const id = randomUUID();
          const base = {
            id,
            kind: request.kind,
            provider: providerId,
            model: modelId,
            quality: request.quality ?? null,
            aspectRatio: request.aspectRatio ?? null,
            startedAt: Date.now(),
          };
          jobs.set(id, { ...base, status: "running" });
          const prepared = prepare(
            { ...request, providerOptions },
            info,
            providerId,
          );
          const done = run(prepared.request, provider, modelId, refs)
            .map((result) => ({
              ...result,
              warnings: [...prepared.warnings, ...result.warnings],
            }))
            .andThen((result) =>
              afterSave
                ? afterSave(result.files)
                    .map(() => result)
                    .orElse((error) =>
                      okAsync({
                        ...result,
                        warnings: [
                          ...result.warnings,
                          `Saved, but not added to the note: ${error.message}`,
                        ],
                      }),
                    )
                : okAsync(result),
            )
            .match(
              (result) => {
                jobs.set(id, { ...base, status: "done", result });
              },
              (error) => {
                log.warn(
                  `Media job ${id} with ${providerId}:${modelId} failed:`,
                  error,
                );
                const cause = error.cause ? ` ${error.cause}` : "";
                jobs.set(id, {
                  ...base,
                  status: "failed",
                  error: `${error.message}${cause}`,
                });
              },
            );
          settled.set(id, done);
          return okAsync({ ...base, status: "running" as const });
        }),
    );

  /** The job, once it settles or after `waitMs`, whichever comes first. */
  const wait = (id: string, waitMs: number): DwResultAsync<MediaJob> => {
    const done = settled.get(id);
    if (!done) return dwErrAsync(`There is no media job ${id}.`);
    return ResultAsync.fromSafePromise(
      Promise.race([
        done,
        new Promise<void>((resolve) => setTimeout(resolve, waitMs).unref()),
      ]),
    ).andThen(() => {
      const job = jobs.get(id);
      return job ? okAsync(job) : errAsync(buildDwError(`Job ${id} is gone.`));
    });
  };

  return { start, wait };
}

export type IMediaGenerationService = ReturnType<typeof MediaGenerationService>;
