import type { AppStore } from "@/features/store/types";
import { chatActions } from "./chat-slice";

/** Keeps the store's copy of each agent session current. The main process
 * pushes a session whenever its settings, commands or usage change. */
export function setupChatSessionEvents(store: AppStore) {
  if (window.events)
    window.events.onChatSessionState((session) =>
      store.dispatch(chatActions.setSession(session)),
    );
}
