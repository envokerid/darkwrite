import { EMPTY_MEDIA_SETTINGS, type MediaSettings } from "@darkwrite/common";
import { MockImageModelV4, MockVideoModelV4 } from "ai/test";
import { ok, okAsync } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import type { EmbedRow } from "@/db/schema";
import { MediaGenerationService } from "./media-generation.service";

type VideoCall = Parameters<NonNullable<MockVideoModelV4["doGenerate"]>>[0];
type ImageCall = Parameters<NonNullable<MockImageModelV4["doGenerate"]>>[0];

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const imageModel = (calls: ImageCall[]) =>
  new MockImageModelV4({
    doGenerate: async (options) => {
      calls.push(options);
      return {
        images: [PNG],
        warnings: [],
        response: { timestamp: new Date(), modelId: "m", headers: undefined },
      };
    },
  });

const row = (id: string, fileType: string): EmbedRow => ({
  id,
  ownerId: null,
  fileType,
  fileSize: 3,
  displayName: null,
  fileName: id,
  uploadedAt: new Date(),
  workspaceId: "ws",
});

/** Embeds in memory: two references to read, and the files saved. */
const fakeEmbeds = () => {
  const saved: { id: string; fileType: string; bytes: number }[] = [];
  const stored: Record<string, EmbedRow> = {
    frame: row("frame", "png"),
    clip: row("clip", "mp4"),
  };
  return {
    saved,
    embeds: {
      getEmbedFile: (id: string) =>
        okAsync({ embed: stored[id], buffer: Buffer.from([1, 2, 3]) }),
      createFromArrayBuffer: (buffer: ArrayBuffer, fileType: string) => {
        const id = `saved-${saved.length + 1}`;
        saved.push({ id, fileType, bytes: buffer.byteLength });
        return okAsync(row(id, fileType));
      },
    },
  };
};

const settingsWith = (patch: Partial<MediaSettings>) => ({
  get: () => ({ ...EMPTY_MEDIA_SETTINGS, ...patch }),
});

const videoModel = (calls: VideoCall[]) =>
  new MockVideoModelV4({
    doGenerate: async (options) => {
      calls.push(options);
      return {
        videos: [
          {
            type: "binary",
            data: new Uint8Array([9, 9, 9, 9]),
            mediaType: "video/mp4",
          },
        ],
        warnings: [{ type: "unsupported", feature: "fps" }],
        response: {
          timestamp: new Date(),
          modelId: "veo",
          headers: undefined,
        },
      };
    },
  });

describe("MediaGenerationService", () => {
  it("sends a video's references, stores the result and reports what was ignored", async () => {
    const calls: VideoCall[] = [];
    const { embeds, saved } = fakeEmbeds();
    const afterSave = vi.fn(() => okAsync(undefined));
    const service = MediaGenerationService({
      settings: settingsWith({
        credentials: { bytedance: { apiKey: "key" } },
        defaultVideoModel: "bytedance:seedance",
      }),
      embeds,
      readableDirs: [],
      createProvider: () => ok({ video: () => videoModel(calls) }),
    });

    const job = (
      await service.start(
        {
          kind: "video",
          prompt: "a cat walks in",
          fps: 60,
          workspaceId: "ws",
          references: [
            { embedId: "frame", role: "start_frame" },
            { embedId: "clip" },
          ],
        },
        afterSave,
      )
    )._unsafeUnwrap();
    const done = (await service.wait(job.id, 5000))._unsafeUnwrap();

    expect(done).toMatchObject({
      status: "done",
      provider: "bytedance",
      model: "seedance",
      result: {
        files: [{ embedId: "saved-1", mediaType: "video/mp4" }],
        warnings: [expect.stringContaining("fps")],
      },
    });
    expect(saved).toEqual([{ id: "saved-1", fileType: "mp4", bytes: 4 }]);
    expect(afterSave).toHaveBeenCalledWith([
      { embedId: "saved-1", mediaType: "video/mp4" },
    ]);
    const sent = calls[0];
    expect(sent.prompt).toBe("a cat walks in");
    // a lone start frame goes in as the image, so references are kept
    expect(sent.image).toBeTruthy();
    expect(sent.inputReferences).toEqual([
      expect.objectContaining({ mediaType: "video/mp4" }),
    ]);
  });

  it("refuses references the provider cannot take, before calling it", async () => {
    const calls: VideoCall[] = [];
    const { embeds } = fakeEmbeds();
    const service = MediaGenerationService({
      settings: settingsWith({ credentials: { fal: { apiKey: "key" } } }),
      embeds,
      readableDirs: [],
      createProvider: () => ok({ video: () => videoModel(calls) }),
    });

    const result = await service.start({
      kind: "video",
      provider: "fal",
      model: "luma-ray-2",
      prompt: "x",
      workspaceId: "ws",
      references: [{ embedId: "clip" }],
    });

    expect(result._unsafeUnwrapErr().message).toContain(
      "do not take reference videos",
    );
    expect(calls).toHaveLength(0);
  });

  it("sends the quality the agent chose, and only that", async () => {
    const calls: ImageCall[] = [];
    const { embeds } = fakeEmbeds();
    const service = MediaGenerationService({
      settings: settingsWith({
        credentials: {
          replicate: { apiToken: "key" },
          google: { apiKey: "key" },
        },
        // agents are told this; the service does not fill it in
        defaultImageQuality: "low",
      }),
      embeds,
      readableDirs: [],
      createProvider: () => ok({ image: () => imageModel(calls) }),
    });
    const make = async (request: object) => {
      const job = (
        await service.start({
          kind: "image",
          prompt: "a fox",
          workspaceId: "ws",
          ...request,
        })
      )._unsafeUnwrap();
      return (await service.wait(job.id, 5000))._unsafeUnwrap();
    };
    const flare = {
      provider: "replicate",
      model: "openai/gpt-image-2.5-flare",
    };

    const done = await make({ ...flare, quality: "high", aspectRatio: "3:2" });
    expect(calls[0].aspectRatio).toBe("3:2");
    expect(calls[0].providerOptions).toEqual({
      replicate: { quality: "high" },
    });
    expect(done).toMatchObject({ quality: "high", aspectRatio: "3:2" });

    // auto leaves it to the model, and the default is not used
    await make({ ...flare, quality: "auto" });
    expect(calls[1].providerOptions?.replicate).toBeUndefined();
    expect(calls[1].aspectRatio).toBeUndefined();

    // a provider without a quality setting gets none, and the agent hears
    const ignored = await make({
      provider: "google",
      model: "imagen-4.0-generate-001",
      quality: "high",
    });
    expect(calls[2].providerOptions?.google).toBeUndefined();
    expect(ignored).toMatchObject({
      status: "done",
      result: { warnings: [expect.stringContaining("no quality setting")] },
    });

    // stored files fill the model's own inputs, named as its schema does
    await make({
      ...flare,
      quality: "low",
      providerOptions: { replicate: { input_images: ["embed://frame"] } },
    });
    expect(calls[3].providerOptions).toEqual({
      replicate: {
        quality: "low",
        input_images: ["data:image/png;base64,AQID"],
      },
    });
  });
});
