import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createBlackForestLabs } from "@ai-sdk/black-forest-labs";
import { createByteDance } from "@ai-sdk/bytedance";
import { createDeepInfra } from "@ai-sdk/deepinfra";
import { createFal } from "@ai-sdk/fal";
import { createFireworks } from "@ai-sdk/fireworks";
import { createGoogle } from "@ai-sdk/google";
import { createGoogleVertex } from "@ai-sdk/google-vertex";
import { createKlingAI } from "@ai-sdk/klingai";
import { createLuma } from "@ai-sdk/luma";
import { createMiniMax } from "@ai-sdk/minimax";
import { createOpenAI } from "@ai-sdk/openai";
import { createReplicate } from "@ai-sdk/replicate";
import { createTogetherAI } from "@ai-sdk/togetherai";
import { createXai } from "@ai-sdk/xai";
import {
  type DwResult,
  dwErr,
  findMediaProvider,
  parseJson,
  validateSchema,
} from "@darkwrite/common";
import type { experimental_generateVideo, generateImage } from "ai";
import { ok } from "neverthrow";
import { z } from "zod";

export type ImageModel = Parameters<typeof generateImage>[0]["model"];
export type VideoModel = Parameters<
  typeof experimental_generateVideo
>[0]["model"];

/** The models of one provider, made with the user's credentials. */
export interface MediaProvider {
  image?: (modelId: string) => ImageModel;
  video?: (modelId: string) => VideoModel;
}

type Credentials = Record<string, string | undefined>;

const ServiceAccountSchema = z.looseObject({
  client_email: z.string(),
  private_key: z.string(),
});

const vertex = (c: Credentials): DwResult<MediaProvider> => {
  const settings = { project: c.project, location: c.location };
  if (!c.serviceAccountJson) {
    const p = createGoogleVertex({ ...settings, apiKey: c.apiKey });
    return ok({ image: p.imageModel, video: p.videoModel });
  }
  return parseJson(c.serviceAccountJson)
    .mapErr(() => ({ message: "The service account is not valid JSON." }))
    .andThen(validateSchema(ServiceAccountSchema))
    .map((credentials) => {
      const p = createGoogleVertex({
        ...settings,
        googleAuthOptions: { credentials },
      });
      return { image: p.imageModel, video: p.videoModel };
    });
};

/** How to make each provider from the fields in {@link MEDIA_PROVIDERS}. */
const FACTORIES: Record<string, (c: Credentials) => DwResult<MediaProvider>> = {
  openai: (c) => ok({ image: createOpenAI({ apiKey: c.apiKey }).image }),
  google: (c) => {
    const p = createGoogle({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  "google-vertex": vertex,
  xai: (c) => {
    const p = createXai({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  fal: (c) => {
    const p = createFal({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  replicate: (c) => {
    const p = createReplicate({ apiToken: c.apiToken });
    return ok({ image: p.image, video: p.video });
  },
  "black-forest-labs": (c) => {
    const p = createBlackForestLabs({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  luma: (c) => ok({ image: createLuma({ apiKey: c.apiKey }).image }),
  togetherai: (c) =>
    ok({ image: createTogetherAI({ apiKey: c.apiKey }).image }),
  deepinfra: (c) => ok({ image: createDeepInfra({ apiKey: c.apiKey }).image }),
  fireworks: (c) => ok({ image: createFireworks({ apiKey: c.apiKey }).image }),
  "amazon-bedrock": (c) =>
    ok({
      image: createAmazonBedrock({
        region: c.region,
        apiKey: c.apiKey,
        accessKeyId: c.accessKeyId,
        secretAccessKey: c.secretAccessKey,
      }).image,
    }),
  bytedance: (c) => {
    const p = createByteDance({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  minimax: (c) => {
    const p = createMiniMax({ apiKey: c.apiKey });
    return ok({ image: p.image, video: p.video });
  },
  klingai: (c) => {
    const p = createKlingAI({ accessKey: c.accessKey, secretKey: c.secretKey });
    return ok({ image: p.image, video: p.video });
  },
};

/** Makes a provider from its stored credentials. Fails when a field it
 * needs is missing, before any request goes out. */
export function createMediaProvider(
  providerId: string,
  credentials: Credentials,
): DwResult<MediaProvider> {
  const info = findMediaProvider(providerId);
  const factory = FACTORIES[providerId];
  if (!info || !factory) return dwErr(`There is no provider "${providerId}".`);
  const missing = info.fields.filter((f) => !f.optional && !credentials[f.key]);
  if (missing.length > 0)
    return dwErr(
      `${info.name} is not set up. Add its ${missing.map((f) => f.key).join(", ")} in Settings → Media generation.`,
    );
  return factory(credentials);
}
