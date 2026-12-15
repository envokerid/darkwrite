import {
  buildDwError,
  type DarkwriteServerAPI,
  type SerializedResult,
  serializeResultAsync,
} from "@darkwrite/common";
import { ResultAsync } from "neverthrow";
import log from "@/lib/log";

type RpcMethod = (...args: unknown[]) => ResultAsync<unknown, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Flattens the API into `note.create`-style method names. Only own
 * function properties count, so nothing on the prototype can be called. */
function flatten(api: Record<string, unknown>, prefix = "") {
  const methods = new Map<string, RpcMethod>();
  for (const [key, value] of Object.entries(api)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "function") methods.set(name, value as RpcMethod);
    else if (isRecord(value))
      for (const [n, m] of flatten(value, name)) methods.set(n, m);
  }
  return methods;
}

/** Dispatches `POST /api/rpc` calls to the server API. */
export function RpcRouter(api: DarkwriteServerAPI) {
  const methods = flatten(api);

  return async (body: unknown): Promise<SerializedResult<unknown, unknown>> => {
    if (
      !isRecord(body) ||
      typeof body.method !== "string" ||
      !Array.isArray(body.args)
    )
      return { isOk: false, error: buildDwError("Malformed RPC request.") };

    const method = methods.get(body.method);
    if (!method)
      return {
        isOk: false,
        error: buildDwError(`Unknown method "${body.method}".`),
      };

    const { args } = body;
    // A ResultAsync is a thenable, so awaiting the call yields its Result.
    // Throws are bugs; they become an error instead of a dropped request.
    const call = ResultAsync.fromPromise(
      Promise.resolve().then(() => method(...args)),
      (thrown): unknown => {
        log.error(`RPC ${body.method} threw:`, thrown);
        return buildDwError("Server error.", String(thrown));
      },
    ).andThen((result) => result);
    const serialized = await serializeResultAsync(call);
    if (!serialized.isOk)
      log.warn(`RPC ${body.method} failed:`, serialized.error);
    return serialized;
  };
}
