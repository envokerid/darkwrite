import type { ServerEvent } from "@darkwrite/common";
import { currentClientId } from "@/lib/request-context";

type Listener = (event: ServerEvent) => void;

/** Fans server events out to every connected app, or to one of them. */
export function EventHub() {
  const listeners = new Map<string, Set<Listener>>();

  /** Registers an app session. Returns the function that removes it. */
  const subscribe = (clientId: string, listener: Listener) => {
    const set = listeners.get(clientId) ?? new Set<Listener>();
    set.add(listener);
    listeners.set(clientId, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) listeners.delete(clientId);
    };
  };

  /** Sends `event` to every app except the one whose call caused it: that
   * app already has the change from its own call's response. */
  const broadcast = (event: ServerEvent) => {
    const origin = currentClientId();
    for (const [clientId, set] of listeners)
      if (clientId !== origin) for (const listener of set) listener(event);
  };

  /** Sends `event` to every app, the one that caused it included. */
  const publish = (event: ServerEvent) => {
    for (const set of listeners.values())
      for (const listener of set) listener(event);
  };

  const sendTo = (clientId: string, event: ServerEvent) => {
    for (const listener of listeners.get(clientId) ?? []) listener(event);
  };

  return {
    subscribe,
    broadcast,
    publish,
    sendTo,
    connectedClients: () => listeners.size,
  };
}

export type IEventHub = ReturnType<typeof EventHub>;
