import { DarkwriteAPIClient } from "@/api/api-client";
import type { AppStore } from "@/features/store/types";
import { chatActions } from "./chat-slice";

/** Keeps the store's copy of each agent session current. The main process
 * pushes a session whenever its settings, commands or usage change, and the
 * agents' catalog of settings whenever an agent reports it. */
export function setupChatSessionEvents(store: AppStore) {
  if (!window.events) return;
  window.events.onChatSessionState((session) =>
    store.dispatch(chatActions.setSession(session)),
  );
  window.events.onChatAgentCatalog((catalog) =>
    store.dispatch(chatActions.setAgentCatalog(catalog)),
  );
  // Fetched after subscribing, so an update in between is not lost.
  DarkwriteAPIClient.chat.session.getCatalog().match(
    (catalog) => store.dispatch(chatActions.setAgentCatalog(catalog)),
    (error) => console.error("Could not load the chat agents", error),
  );
}
