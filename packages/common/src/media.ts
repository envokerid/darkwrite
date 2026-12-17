import z from "zod";
import type { ApiResult } from "./contract";

/** A credential or setting a media provider needs. */
export interface MediaProviderField {
  key: string;
  /** Secrets are never sent back to apps; they only learn one is set. */
  secret: boolean;
  optional?: boolean;
  /** Takes several lines, such as a service account file. */
  multiline?: boolean;
  placeholder?: string;
}

/** Which inputs a provider's video models can take besides the prompt.
 * Some models of a provider support less; the server reports what a model
 * ignored after the call. */
export interface MediaVideoInputs {
  /** An image the video starts from. */
  startFrame: boolean;
  /** An image the video ends on. */
  lastFrame: boolean;
  /** Images the video should follow, such as a character or a style. */
  referenceImages: boolean;
  /** Videos the video should follow, such as motion or a scene. */
  referenceVideos: boolean;
}

export interface MediaProviderInfo {
  id: string;
  name: string;
  fields: MediaProviderField[];
  /** Well known model ids. Providers take others as well. */
  imageModels: string[];
  videoModels: string[];
  /** Image models take input images to edit or follow. */
  imageReferences: boolean;
  /** Image models take a mask that marks the area to change. */
  imageMask: boolean;
  /** Image and video models take a quality setting, such as `low` or
   * `high`. It is sent as the provider's `quality` option; models without
   * one ignore it. */
  quality?: boolean;
  video: MediaVideoInputs | null;
}

const apiKey: MediaProviderField = { key: "apiKey", secret: true };

const NO_VIDEO_REFERENCES = {
  lastFrame: false,
  referenceImages: false,
  referenceVideos: false,
};

/** The image and video providers of the AI SDK the server can use. */
export const MEDIA_PROVIDERS: readonly MediaProviderInfo[] = [
  {
    id: "openai",
    name: "OpenAI",
    fields: [apiKey],
    imageModels: ["gpt-image-2", "gpt-image-1.5", "gpt-image-1-mini"],
    videoModels: [],
    imageReferences: true,
    imageMask: true,
    quality: true,
    video: null,
  },
  {
    id: "google",
    name: "Google AI Studio",
    fields: [apiKey],
    imageModels: [
      "gemini-3-pro-image-preview",
      "gemini-3.1-flash-image-preview",
      "gemini-2.5-flash-image",
    ],
    videoModels: [
      "veo-3.1-generate-preview",
      "veo-3.1-fast-generate-preview",
      "veo-3.1-lite-generate-preview",
      "veo-3.0-generate-001",
    ],
    imageReferences: true,
    imageMask: false,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: false,
    },
  },
  {
    id: "google-vertex",
    name: "Google Vertex AI",
    fields: [
      { key: "project", secret: false },
      { key: "location", secret: false, placeholder: "us-central1" },
      { key: "serviceAccountJson", secret: true, multiline: true },
      { ...apiKey, optional: true },
    ],
    imageModels: [
      "gemini-3-pro-image-preview",
      "gemini-3.1-flash-image-preview",
      "gemini-2.5-flash-image",
    ],
    videoModels: [
      "veo-3.1-generate-001",
      "veo-3.1-fast-generate-001",
      "veo-3.0-generate-001",
    ],
    imageReferences: true,
    imageMask: true,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: false,
    },
  },
  {
    id: "xai",
    name: "xAI",
    fields: [apiKey],
    imageModels: ["grok-imagine-image-2.0", "grok-imagine-image"],
    videoModels: [
      "grok-imagine-video-1.5",
      "grok-imagine-video-1.5-lite",
      "grok-imagine-video",
    ],
    imageReferences: true,
    imageMask: false,
    video: {
      startFrame: true,
      lastFrame: false,
      referenceImages: true,
      referenceVideos: false,
    },
  },
  {
    id: "fal",
    name: "fal",
    fields: [apiKey],
    imageModels: [
      "fal-ai/flux/dev",
      "fal-ai/flux/schnell",
      "fal-ai/flux-pro/v1.1-ultra",
      "fal-ai/flux-pro/kontext",
      "fal-ai/flux-general/inpainting",
      "fal-ai/qwen-image",
      "fal-ai/recraft/v3/text-to-image",
    ],
    videoModels: [
      "luma-ray-2",
      "luma-ray-2-flash",
      "minimax-video-01",
      "hunyuan-video",
    ],
    imageReferences: true,
    imageMask: true,
    quality: true,
    video: { startFrame: true, ...NO_VIDEO_REFERENCES },
  },
  {
    id: "replicate",
    name: "Replicate",
    fields: [{ key: "apiToken", secret: true }],
    imageModels: [
      "openai/gpt-image-2.6-flare",
      "black-forest-labs/flux-2-pro",
      "black-forest-labs/flux-1.1-pro",
      "black-forest-labs/flux-schnell",
      "black-forest-labs/flux-fill-pro",
      "ideogram-ai/ideogram-v2",
      "recraft-ai/recraft-v3",
    ],
    videoModels: ["minimax/video-01"],
    imageReferences: true,
    imageMask: true,
    quality: true,
    video: { startFrame: true, ...NO_VIDEO_REFERENCES },
  },
  {
    id: "black-forest-labs",
    name: "Black Forest Labs",
    fields: [apiKey],
    imageModels: [
      "flux-3.1-image",
      "flux-3-image",
      "flux-kontext-max",
      "flux-kontext-pro",
      "flux-pro-1.1-ultra",
      "flux-pro-1.0-fill",
    ],
    videoModels: ["flux-3.1-video", "flux-3-video"],
    imageReferences: true,
    imageMask: true,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: true,
    },
  },
  {
    id: "luma",
    name: "Luma",
    fields: [apiKey],
    imageModels: ["photon-1", "photon-flash-1"],
    videoModels: [],
    imageReferences: true,
    imageMask: false,
    video: null,
  },
  {
    id: "togetherai",
    name: "Together AI",
    fields: [apiKey],
    imageModels: [
      "black-forest-labs/FLUX.2-pro",
      "black-forest-labs/FLUX.1-kontext-pro",
      "black-forest-labs/FLUX.1-schnell",
      "google/gemini-3-pro-image",
    ],
    videoModels: [],
    imageReferences: true,
    imageMask: false,
    video: null,
  },
  {
    id: "deepinfra",
    name: "DeepInfra",
    fields: [apiKey],
    imageModels: [
      "black-forest-labs/FLUX-1.1-pro",
      "black-forest-labs/FLUX-1-schnell",
      "black-forest-labs/FLUX.1-Kontext-pro",
      "Qwen/Qwen-Image-Edit",
      "stabilityai/sd3.5",
    ],
    videoModels: [],
    imageReferences: true,
    imageMask: true,
    video: null,
  },
  {
    id: "fireworks",
    name: "Fireworks",
    fields: [apiKey],
    imageModels: [
      "accounts/fireworks/models/flux-kontext-pro",
      "accounts/fireworks/models/flux-kontext-max",
      "accounts/fireworks/models/flux-1-dev-fp8",
      "accounts/fireworks/models/flux-1-schnell-fp8",
    ],
    videoModels: [],
    imageReferences: true,
    imageMask: false,
    video: null,
  },
  {
    id: "amazon-bedrock",
    name: "Amazon Bedrock",
    fields: [
      { key: "region", secret: false, placeholder: "us-east-1" },
      { key: "accessKeyId", secret: false, optional: true },
      { key: "secretAccessKey", secret: true, optional: true },
      { ...apiKey, optional: true },
    ],
    imageModels: ["amazon.nova-canvas-v1:0"],
    videoModels: [],
    imageReferences: true,
    imageMask: true,
    video: null,
  },
  {
    id: "bytedance",
    name: "ByteDance",
    fields: [apiKey],
    imageModels: ["seedream-5-0-260128", "seedream-4-5-251128"],
    videoModels: [
      "dreamina-seedance-2-0-260128",
      "dreamina-seedance-2-0-fast-260128",
      "seedance-1-5-pro-251215",
    ],
    imageReferences: true,
    imageMask: false,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: true,
    },
  },
  {
    id: "minimax",
    name: "MiniMax",
    fields: [apiKey],
    imageModels: ["MiniMax-H3-Image", "MiniMax-H3-Image-Highspeed"],
    videoModels: ["MiniMax-H3", "MiniMax-H3-Max"],
    imageReferences: true,
    imageMask: false,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: true,
    },
  },
  {
    id: "klingai",
    name: "Kling AI",
    fields: [
      { key: "accessKey", secret: false },
      { key: "secretKey", secret: true },
    ],
    imageModels: ["kling-image-4.0"],
    videoModels: [
      "kling-4.0",
      "kling-4.0-flash",
      "kling-v3.0-t2v",
      "kling-v3.0-i2v",
      "kling-v3.0-motion-control",
    ],
    imageReferences: true,
    imageMask: false,
    video: {
      startFrame: true,
      lastFrame: true,
      referenceImages: true,
      referenceVideos: true,
    },
  },
];

export const findMediaProvider = (id: string) =>
  MEDIA_PROVIDERS.find((p) => p.id === id);

/** How a default model is stored: `<provider>:<model id>`, such as
 * `replicate:openai/gpt-image-2.6-flare`. Model ids may contain colons
 * themselves. Apps and tools take the two parts separately. */
export const mediaModelRef = (providerId: string, modelId: string) =>
  `${providerId}:${modelId}`;

export const parseMediaModelRef = (ref: string) => {
  const at = ref.indexOf(":");
  if (at <= 0 || at === ref.length - 1) return null;
  return { providerId: ref.slice(0, at), modelId: ref.slice(at + 1) };
};

/** Common quality settings. Models take some of them, and some take
 * others; OpenAI's GPT Image models take all of these. `auto` leaves it to
 * the model. */
export const MEDIA_QUALITIES = [
  "auto",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

/** What the server stores, with the secrets. Never sent to apps. */
export const MediaSettingsSchema = z.object({
  /** Provider id → field key → value. */
  credentials: z.record(z.string(), z.record(z.string(), z.string())),
  defaultImageModel: z.string().nullable(),
  defaultVideoModel: z.string().nullable(),
  /** The quality agents are told to use unless the user asks for
   * another. Files from before these existed lack them. */
  defaultImageQuality: z.string().nullable().default(null),
  defaultVideoQuality: z.string().nullable().default(null),
});

export type MediaSettings = z.infer<typeof MediaSettingsSchema>;

export const EMPTY_MEDIA_SETTINGS: MediaSettings = {
  credentials: {},
  defaultImageModel: null,
  defaultVideoModel: null,
  defaultImageQuality: null,
  defaultVideoQuality: null,
};

/** The media settings as apps see them: secrets are left out. */
export interface MediaSettingsView {
  providers: Record<
    string,
    {
      /** Values of the fields that are not secret. */
      values: Record<string, string>;
      /** Keys of the secret fields that have a value. */
      secretsSet: string[];
    }
  >;
  defaultImageModel: string | null;
  defaultVideoModel: string | null;
  /** Missing from servers older than these settings. */
  defaultImageQuality?: string | null;
  defaultVideoQuality?: string | null;
}

/** A change to the media settings. For each provider, a field set to a
 * string takes that value, a field set to `null` is cleared, and a field
 * left out keeps its value. A provider set to `null` is removed. */
export interface MediaSettingsPatch {
  providers?: Record<string, Record<string, string | null> | null>;
  defaultImageModel?: string | null;
  defaultVideoModel?: string | null;
  defaultImageQuality?: string | null;
  defaultVideoQuality?: string | null;
}

/** Media generation settings, kept on the server. */
export interface IMediaAPI {
  getSettings: () => ApiResult<MediaSettingsView>;
  saveSettings: (patch: MediaSettingsPatch) => ApiResult<MediaSettingsView>;
}
