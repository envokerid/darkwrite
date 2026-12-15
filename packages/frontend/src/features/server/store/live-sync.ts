import type { ServerEvent } from "@darkwrite/common";
import { create } from "zustand";
import { DarkwriteAPIClient } from "@/api/api-client";
import type { ServerStreamStatus } from "@/api/server/server-client";
import { refreshThreadChat } from "@/features/chat/lib/chat-registry";
import { handleChatStreamEvent } from "@/features/chat/lib/ipc-chat-transport";
import { loadChats } from "@/features/chat/store/chat.thunk";
import { chatActions } from "@/features/chat/store/chat-slice";
import { upsertLinkedFiles } from "@/features/link/store/file-link.slice";
import { navigateOutOfNotes } from "@/features/navigation/navigator";
import { resyncNotesInCurrentWorkspace } from "@/features/note/store/note.thunk";
import { removeNotes, upsertNotes } from "@/features/note/store/note-slice";
import type { AppStore } from "@/features/store/redux";
import { correctWorkspaceState } from "@/init";

/** Whether this app is hearing other apps' changes right now. */
export const useServerStatus = create<{ online: boolean }>(() => ({
  online: true,
}));

/** Applies one change another app made. */
const applyEvent = (store: AppStore, event: ServerEvent) => {
  switch (event.type) {
    case "notes.upserted":
      store.dispatch(upsertNotes(event.notes));
      break;
    case "notes.removed":
      navigateOutOfNotes(event.ids);
      store.dispatch(removeNotes(event.ids));
      break;
    case "workspaces.changed":
      correctWorkspaceState(store).orTee(console.error);
      break;
    case "fileLinks.upserted":
      store.dispatch(upsertLinkedFiles(event.links));
      break;
    case "chats.changed":
      store.dispatch(loadChats());
      break;
    case "chat.messages":
      refreshThreadChat(event.threadId).orTee(console.error);
      break;
    case "chat.stream":
      handleChatStreamEvent(event.event);
      break;
    case "chat.session":
      store.dispatch(chatActions.setSession(event.state));
      break;
    case "chat.catalog":
      store.dispatch(chatActions.setAgentCatalog(event.catalog));
      break;
  }
};

const onStatus = (store: AppStore, status: ServerStreamStatus) => {
  // a backup replaced the server's data: start over from it
  if (status === "restored") {
    window.location.reload();
    return;
  }
  useServerStatus.setState({ online: status !== "offline" });
  if (status !== "reconnected") return;
  // events sent while we were away are lost: load the current state again
  correctWorkspaceState(store)
    .andThen(() => store.dispatch(resyncNotesInCurrentWorkspace()))
    .andTee(() => store.dispatch(loadChats()))
    .orTee(console.error);
};

/** Keeps this app's notes and workspaces in step with every other app
 * connected to the same server. Returns the function that stops it. */
export const startLiveSync = (store: AppStore) =>
  DarkwriteAPIClient.server.subscribe(
    (event) => applyEvent(store, event),
    (status) => onStatus(store, status),
  );
