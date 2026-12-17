import {
  buildDwError,
  type DwResultAsync,
  dwErrAsync,
  findMediaProvider,
  validateSchema,
} from "@darkwrite/common";
import { okAsync, ResultAsync } from "neverthrow";
import z from "zod";
import type { IMediaSettingsService } from "./media-settings.service";

type Json = z.infer<ReturnType<typeof z.json>>;

/** A setting a model takes, from the provider's own schema. */
export interface ModelSetting {
  name: string;
  type?: string;
  description?: string;
  default?: Json;
  /** The only values it takes. */
  values?: Json[];
  minimum?: number;
  maximum?: number;
  required: boolean;
  /** Takes files, as URLs. Pass `embed://<id>` for a stored file. */
  file?: true;
  /** The tool argument that already sets this. Pass it there, not in
   * providerOptions. */
  argument?: string;
}

export interface ModelSchema {
  provider: string;
  model: string;
  /** Where the schema came from. */
  source: string;
  settings: ModelSetting[];
}

/** Provider inputs the generate tools set from their own arguments. */
const ARGUMENTS: Record<string, string> = {
  prompt: "prompt",
  aspect_ratio: "aspectRatio",
  seed: "seed",
  num_outputs: "n",
  num_images: "n",
  quality: "quality",
  image_size: "size",
  duration: "duration",
  fps: "fps",
  mask: "references with the role mask",
  image: "references",
  image_url: "references",
};

const SCHEMA_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 30 * 1000;

const RefSchema = z.looseObject({ $ref: z.string().optional() });

/** A JSON Schema property, as far as settings need it. */
const PropertySchema = z.looseObject({
  type: z.string().optional(),
  description: z.string().optional(),
  default: z.json().optional(),
  enum: z.array(z.json()).optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  format: z.string().optional(),
  items: z.looseObject({ format: z.string().optional() }).optional(),
  $ref: z.string().optional(),
  allOf: z.array(RefSchema).optional(),
  anyOf: z.array(RefSchema).optional(),
  "x-order": z.number().optional(),
});
type Property = z.infer<typeof PropertySchema>;

const ObjectSchema = z.looseObject({
  properties: z.record(z.string(), PropertySchema).optional(),
  required: z.array(z.string()).optional(),
});

const ComponentsSchema = z.looseObject({
  schemas: z.record(z.string(), z.looseObject({})),
});

const OpenApiSchema = z.looseObject({ components: ComponentsSchema });

const ReplicateModelSchema = z.looseObject({
  latest_version: z
    .looseObject({ openapi_schema: OpenApiSchema })
    .nullable()
    .optional(),
});

const ReplicateVersionSchema = z.looseObject({
  openapi_schema: OpenApiSchema,
});

const FalOpenApiSchema = OpenApiSchema.extend({
  paths: z.record(
    z.string(),
    z.looseObject({
      post: z
        .looseObject({
          requestBody: z.looseObject({
            content: z.looseObject({
              "application/json": z.looseObject({ schema: RefSchema }),
            }),
          }),
        })
        .optional(),
    }),
  ),
});

type Components = z.infer<typeof ComponentsSchema>["schemas"];

const refName = (ref: string | undefined) => ref?.split("/").pop();

/** Follows `$ref`, `allOf` and `anyOf` to the type and values a setting
 * takes. Providers keep enums apart, such as Replicate's aspect ratios. */
const resolveProperty = (property: Property, components: Components) => {
  const merged: Property = { ...property };
  const refs = [
    property.$ref,
    ...(property.allOf ?? []).map((r) => r.$ref),
    ...(property.anyOf ?? []).map((r) => r.$ref),
  ];
  const values: Json[] = [...(property.enum ?? [])];
  for (const variant of property.anyOf ?? []) {
    const parsed = PropertySchema.safeParse(variant);
    if (parsed.success) values.push(...(parsed.data.enum ?? []));
  }
  for (const ref of refs) {
    const name = refName(ref);
    const target = name
      ? PropertySchema.safeParse(components[name])
      : undefined;
    if (!target?.success) continue;
    merged.type ??= target.data.type;
    merged.description ??= target.data.description;
    values.push(...(target.data.enum ?? []));
  }
  return { ...merged, enum: values.length > 0 ? values : undefined };
};

/** The settings of an OpenAPI input object, in the provider's order. */
const toSettings = (input: unknown, components: Components): ModelSetting[] => {
  const parsed = ObjectSchema.safeParse(input);
  if (!parsed.success) return [];
  const required = new Set(parsed.data.required ?? []);
  return Object.entries(parsed.data.properties ?? {})
    .map(([name, raw]) => ({ name, ...resolveProperty(raw, components) }))
    .sort((a, b) => (a["x-order"] ?? 0) - (b["x-order"] ?? 0))
    .map((p) => ({
      name: p.name,
      type: p.type,
      description: p.description,
      default: p.default,
      values: p.enum,
      minimum: p.minimum,
      maximum: p.maximum,
      required: required.has(p.name),
      file:
        p.format === "uri" || p.items?.format === "uri"
          ? (true as const)
          : undefined,
      argument: ARGUMENTS[p.name],
    }));
};

/** Looks up the settings an image or video model takes, so agents can
 * pass the right providerOptions. Replicate and fal publish an OpenAPI
 * schema for every model; other providers have none to fetch. */
export function ModelSchemaService(deps: {
  settings: Pick<IMediaSettingsService, "get">;
  fetch?: typeof fetch;
}) {
  const fetchFn = deps.fetch ?? fetch;
  const cache = new Map<string, { schema: ModelSchema; at: number }>();

  const getJson = (url: string, headers: Record<string, string> = {}) =>
    ResultAsync.fromPromise(
      (async () => {
        const response = await fetchFn(url, {
          headers,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!response.ok)
          return Promise.reject(
            new Error(`${response.status} ${response.statusText}`.trim()),
          );
        return (await response.json()) as unknown;
      })(),
      (e) =>
        buildDwError(
          "The model's schema could not be fetched.",
          e instanceof Error ? e.message : String(e),
        ),
    );

  const fromReplicate = (model: string): DwResultAsync<ModelSchema> => {
    const token = deps.settings.get().credentials.replicate?.apiToken;
    if (!token)
      return dwErrAsync(
        "Replicate is not set up. Ask the user to add its API token in Settings → Media generation.",
      );
    const [name, version] = model.split(":");
    const source = version
      ? `https://api.replicate.com/v1/models/${name}/versions/${version}`
      : `https://api.replicate.com/v1/models/${name}`;
    return getJson(source, { Authorization: `Bearer ${token}` }).andThen(
      (body) => {
        const openapi = version
          ? validateSchema(ReplicateVersionSchema)(body).map(
              (v) => v.openapi_schema,
            )
          : validateSchema(ReplicateModelSchema)(body).map(
              (m) => m.latest_version?.openapi_schema,
            );
        return openapi.asyncAndThen((schema) => {
          if (!schema)
            return dwErrAsync<ModelSchema>(
              `Replicate has no schema for ${model}.`,
            );
          const { schemas } = schema.components;
          return okAsync({
            provider: "replicate",
            model,
            source,
            settings: toSettings(schemas.Input, schemas),
          });
        });
      },
    );
  };

  const fromFal = (model: string): DwResultAsync<ModelSchema> => {
    const source = `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=${encodeURIComponent(model)}`;
    return getJson(source)
      .andThen(validateSchema(FalOpenApiSchema))
      .andThen((schema) => {
        const ref =
          schema.paths[`/${model}`]?.post?.requestBody.content[
            "application/json"
          ].schema.$ref;
        const name = refName(ref);
        const { schemas } = schema.components;
        if (!name || !schemas[name])
          return dwErrAsync<ModelSchema>(`fal has no schema for ${model}.`);
        return okAsync({
          provider: "fal",
          model,
          source,
          settings: toSettings(schemas[name], schemas),
        });
      });
  };

  const get = (provider: string, model: string): DwResultAsync<ModelSchema> => {
    const key = `${provider}:${model}`;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < SCHEMA_TTL_MS)
      return okAsync(cached.schema);
    const lookup =
      provider === "replicate"
        ? fromReplicate(model)
        : provider === "fal"
          ? fromFal(model)
          : null;
    if (!lookup) {
      const info = findMediaProvider(provider);
      return dwErrAsync(
        info
          ? `${info.name} publishes no schema to look up; only Replicate and fal models have one. Use the tool's own arguments, and providerOptions only as ${info.name}'s documentation describes.`
          : `There is no provider "${provider}". Use a provider id from list_media_models.`,
      );
    }
    return lookup.map((schema) => {
      cache.set(key, { schema, at: Date.now() });
      return schema;
    });
  };

  return { get };
}

export type IModelSchemaService = ReturnType<typeof ModelSchemaService>;
