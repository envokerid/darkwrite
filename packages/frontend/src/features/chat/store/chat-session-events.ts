import { okAsync } from "neverthrow";
import { DarkwriteAPIClient } from "@/api/api-client";
import type { AppStore } from "@/features/store/types";
import { chatActions } from "./chat-slice";

/** Loads what each agent offers. Later changes, and every change to an
 * agent session's settings, commands or usage, arrive as server events. */
export const loadChatCatalog = (store: AppStore) =>
  DarkwriteAPIClient.chat.session
    .getCatalog()
    .andTee((catalog) => store.dispatch(chatActions.setAgentCatalog(catalog)))
    .orTee((error) => console.error("Could not load the chat agents", error))
    .map(() => store)
    .orElse(() => okAsync(store));
