import { AsyncLocalStorage } from "node:async_hooks";

interface RequestContext {
  /** The app session that made the call, from the client id header. */
  clientId: string | null;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Runs `fn` with the context of one API call. */
export const withRequestContext = <T>(context: RequestContext, fn: () => T) =>
  storage.run(context, fn);

/** The app session behind the current API call, if it named one. */
export const currentClientId = () => storage.getStore()?.clientId ?? null;
