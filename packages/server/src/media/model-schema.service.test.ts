import { EMPTY_MEDIA_SETTINGS } from "@darkwrite/common";
import { describe, expect, it } from "vitest";
import { ModelSchemaService } from "./model-schema.service";

/** A trimmed Replicate model, as `GET /v1/models/{owner}/{name}` returns
 * it: enums live apart and are pulled in with allOf. */
const replicateModel = {
  latest_version: {
    openapi_schema: {
      components: {
        schemas: {
          Input: {
            type: "object",
            required: ["prompt"],
            properties: {
              quality: {
                allOf: [{ $ref: "#/components/schemas/quality" }],
                default: "auto",
                "x-order": 2,
                description: "Rendering quality.",
              },
              prompt: { type: "string", "x-order": 0 },
              output_format: {
                allOf: [{ $ref: "#/components/schemas/output_format" }],
                default: "webp",
                "x-order": 3,
              },
              output_compression: {
                type: "integer",
                minimum: 0,
                maximum: 100,
                "x-order": 4,
              },
            },
          },
          quality: {
            type: "string",
            enum: ["low", "medium", "high", "xhigh", "max", "auto"],
          },
          output_format: { type: "string", enum: ["png", "jpeg", "webp"] },
        },
      },
    },
  },
};

describe("ModelSchemaService", () => {
  it("reads a Replicate model's settings with their values, and says which the tools set", async () => {
    const requests: { url: string; auth: string | null }[] = [];
    const service = ModelSchemaService({
      settings: {
        get: () => ({
          ...EMPTY_MEDIA_SETTINGS,
          credentials: { replicate: { apiToken: "r8_token" } },
        }),
      },
      fetch: async (input, init) => {
        requests.push({
          url: String(input),
          auth: new Headers(init?.headers).get("authorization"),
        });
        return Response.json(replicateModel);
      },
    });

    const schema = (
      await service.get("replicate", "openai/gpt-image-2.5-flare")
    )._unsafeUnwrap();

    expect(requests[0]).toEqual({
      url: "https://api.replicate.com/v1/models/openai/gpt-image-2.5-flare",
      auth: "Bearer r8_token",
    });
    expect(schema.settings.map((s) => s.name)).toEqual([
      "prompt",
      "quality",
      "output_format",
      "output_compression",
    ]);
    expect(schema.settings[1]).toMatchObject({
      type: "string",
      values: ["low", "medium", "high", "xhigh", "max", "auto"],
      default: "auto",
      argument: "quality",
    });
    expect(schema.settings[2]).toMatchObject({
      values: ["png", "jpeg", "webp"],
      argument: undefined,
    });
    expect(schema.settings[3]).toMatchObject({ minimum: 0, maximum: 100 });

    // asked again, it comes from the cache
    await service.get("replicate", "openai/gpt-image-2.5-flare");
    expect(requests).toHaveLength(1);

    const google = await service.get("google", "imagen-4.0-generate-001");
    expect(google._unsafeUnwrapErr().message).toContain("no schema");
  });
});
