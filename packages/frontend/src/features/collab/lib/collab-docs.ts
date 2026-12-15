import type { NoteCustomization } from "@darkwrite/common";
import { ServerHttpPath } from "@darkwrite/common";
import {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import * as Y from "yjs";
import { DarkwriteAPIClient } from "@/api/api-client";

/** The Y map that holds note settings edited alongside the text. Matches the
 * server's collab service. */
const META_FIELD = "meta";
const CUSTOMIZATIONS_KEY = "customizations";

/** Keeps a note's document open a little after its last editor closes, so
 * switching back and forth doesn't reconnect every time. */
const RELEASE_DELAY_MS = 10_000;

/** How this app appears to others editing the same note. */
export interface CollabUser {
  name: string;
  color: string;
  /** Tells apart two windows of the same person. */
  sessionId: string;
}

export interface CollabDoc {
  noteId: string;
  doc: Y.Doc;
  provider: HocuspocusProvider;
  user: CollabUser;
}

interface Entry {
  collab: CollabDoc;
  holders: number;
  releaseTimer?: ReturnType<typeof setTimeout>;
}

const entries = new Map<string, Entry>();
let socket: HocuspocusProviderWebsocket | null = null;

const collabUrl = () => {
  const url = new URL(
    ServerHttpPath.COLLAB,
    DarkwriteAPIClient.server.connection.url,
  );
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  // the server turns us away if its data was restored since we loaded
  url.searchParams.set("epoch", DarkwriteAPIClient.server.epoch);
  return url.toString();
};

/** One WebSocket carries every open note. */
const sharedSocket = () => {
  socket ??= new HocuspocusProviderWebsocket({ url: collabUrl() });
  return socket;
};

/** The server refused a note. If a backup replaced its data, reload rather
 * than merge our old copy into it. */
const onRefused = () =>
  DarkwriteAPIClient.server.isRestored().match(
    (restored) => {
      if (restored) window.location.reload();
      else console.error("The server refused to open a note for editing.");
    },
    (error) => console.error(error),
  );

const currentUser = (): CollabUser => {
  const { displayName, color } = DarkwriteAPIClient.server.connection;
  return {
    name: displayName,
    color,
    sessionId: DarkwriteAPIClient.server.clientId,
  };
};

const open = (noteId: string): CollabDoc => {
  const doc = new Y.Doc();
  const user = currentUser();
  const provider = new HocuspocusProvider({
    websocketProvider: sharedSocket(),
    name: noteId,
    document: doc,
    token: DarkwriteAPIClient.server.connection.token,
    onAuthenticationFailed: onRefused,
  });
  provider.attach();
  provider.setAwarenessField("user", user);
  return { noteId, doc, provider, user };
};

/**
 * Opens a note's shared document, or reuses it if another editor has it
 * open. Every call needs a matching {@link releaseCollabDoc}.
 */
export function acquireCollabDoc(noteId: string): CollabDoc {
  const entry = entries.get(noteId);
  if (entry) {
    clearTimeout(entry.releaseTimer);
    entry.holders += 1;
    return entry.collab;
  }
  const collab = open(noteId);
  entries.set(noteId, { collab, holders: 1 });
  return collab;
}

/** Lets go of a note's shared document. It closes once nobody holds it. */
export function releaseCollabDoc(noteId: string) {
  const entry = entries.get(noteId);
  if (!entry) return;
  entry.holders -= 1;
  if (entry.holders > 0) return;
  entry.releaseTimer = setTimeout(() => {
    entries.delete(noteId);
    entry.collab.provider.destroy();
    entry.collab.doc.destroy();
  }, RELEASE_DELAY_MS);
}

/** The shared document of a note, if an editor has it open. */
export const openCollabDoc = (noteId: string) =>
  entries.get(noteId)?.collab ?? null;

/** The note settings map inside a shared document. */
export const customizationsMap = (doc: Y.Doc) => doc.getMap(META_FIELD);

export const readCustomizations = (doc: Y.Doc) =>
  customizationsMap(doc).get(CUSTOMIZATIONS_KEY) as
    | NoteCustomization
    | undefined;

export const writeCustomizations = (
  doc: Y.Doc,
  customizations: NoteCustomization,
) => customizationsMap(doc).set(CUSTOMIZATIONS_KEY, customizations);
