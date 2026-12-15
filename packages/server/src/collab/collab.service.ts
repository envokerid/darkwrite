import { timingSafeEqual } from "node:crypto";
import type { Server as HttpServer } from "node:http";
import {
  buildDwError,
  type NoteContent,
  type NoteCustomization,
  ServerHttpPath,
} from "@darkwrite/common";
import {
  type Document,
  Hocuspocus,
  type WebSocketLike,
} from "@hocuspocus/server";
import crossws from "crossws/adapters/node";
import { okAsync, ResultAsync } from "neverthrow";
import * as Y from "yjs";
import log from "@/lib/log";
import {
  type IDocumentService,
  ydocFileName,
} from "@/service/document.service";
import { CONTENT_FIELD, readTiptapJSON, writeTiptapJSON } from "./tiptap-yjs";

/** The Y map that holds note settings edited alongside the text. */
const META_FIELD = "meta";
const CUSTOMIZATIONS_KEY = "customizations";

/** How long the server waits after the last keystroke before saving, and the
 * longest it lets a busy note go unsaved. */
const STORE_DEBOUNCE_MS = 1500;
const STORE_MAX_DEBOUNCE_MS = 6000;

/** The refusal an editor gets when the server's data was restored since it
 * loaded. The app reloads on it. */
const STALE_DATA = "stale-data";

const sameToken = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

const contentOf = (doc: Y.Doc): NoteContent => ({
  contents: readTiptapJSON(doc.getXmlFragment(CONTENT_FIELD)),
  customizations:
    (doc.getMap(META_FIELD).get(CUSTOMIZATIONS_KEY) as
      | NoteCustomization
      | undefined) ?? {},
});

const fill = (doc: Y.Doc, content: NoteContent) => {
  writeTiptapJSON(doc.getXmlFragment(CONTENT_FIELD), content.contents);
  doc.getMap(META_FIELD).set(CUSTOMIZATIONS_KEY, content.customizations);
};

/**
 * Live editing of note documents. Every open note is a Yjs document shared
 * by the apps editing it. The server keeps the Yjs state in `ydocs/` and a
 * JSON copy in `notes/`, which search, export and backups read.
 */
export function CollabService(deps: {
  token: string;
  /** See `ServerHealth.epoch`. Editors holding an older copy of the data
   * are turned away, so they don't merge it into a restored backup. */
  epoch: string;
  documentService: IDocumentService;
  noteExists: (id: string) => Promise<boolean>;
  onStored?: (id: string) => void;
}) {
  const { documentService } = deps;
  const ydocs = documentService.ydocStore;

  const load = async (doc: Document, id: string) => {
    const state = await ydocs.get(ydocFileName(id));
    if (state.isOk()) {
      Y.applyUpdate(doc, new Uint8Array(state.value));
      return;
    }
    // first time this note is edited live: start from its JSON copy
    const content = await documentService.getNoteContent(id);
    if (content.isOk()) doc.transact(() => fill(doc, content.value));
  };

  const store = async (doc: Document, id: string) => {
    // the note was deleted while open; don't write its files back
    if (!(await deps.noteExists(id))) return;
    const saved = await ydocs
      .put(ydocFileName(id), Buffer.from(Y.encodeStateAsUpdate(doc)))
      .andThen(() =>
        documentService.setNoteContent(id, JSON.stringify(contentOf(doc))),
      );
    if (saved.isErr()) {
      log.error(`Could not save note ${id}: ${saved.error.message}`);
      // Hocuspocus keeps the document and retries when the hook rejects
      return Promise.reject(new Error(saved.error.message));
    }
    deps.onStored?.(id);
  };

  // Hocuspocus hooks signal refusal by rejecting, so these reject rather
  // than return results.
  const hocuspocus = new Hocuspocus({
    quiet: true,
    debounce: STORE_DEBOUNCE_MS,
    maxDebounce: STORE_MAX_DEBOUNCE_MS,
    onAuthenticate: async ({ token, documentName, requestParameters }) => {
      if (!sameToken(token, deps.token))
        return Promise.reject(new Error("The access token is wrong."));
      if (requestParameters.get("epoch") !== deps.epoch)
        return Promise.reject(new Error(STALE_DATA));
      if (!(await deps.noteExists(documentName)))
        return Promise.reject(new Error("The note does not exist."));
    },
    onLoadDocument: ({ document, documentName }) =>
      load(document, documentName),
    onStoreDocument: ({ document, documentName }) =>
      store(document, documentName),
  });

  /** A note's document as it is right now, including unsaved live edits. */
  const read = (id: string) => {
    const live = hocuspocus.documents.get(id);
    return live ? okAsync(contentOf(live)) : documentService.getNoteContent(id);
  };

  /** Replaces a note's document. Apps editing it see the change at once. */
  const write = (id: string, content: NoteContent) =>
    ResultAsync.fromPromise(
      (async () => {
        const connection = await hocuspocus.openDirectConnection(id);
        await connection.transact((doc) => fill(doc, content));
        await connection.disconnect();
      })(),
      (error) => buildDwError("Could not save the note.", String(error)),
    );

  /** Saves every open document now, so the JSON copies are current. */
  const saveAll = () =>
    ResultAsync.fromPromise(
      Promise.all(
        [...hocuspocus.documents].map(([id, doc]) => store(doc, id)),
      ).then(() => {}),
      (error) => buildDwError("Could not save open notes.", String(error)),
    );

  /** Accepts the editors' WebSocket connections on the collab path. */
  const attach = (server: HttpServer) => {
    const connections = new WeakMap<
      object,
      ReturnType<typeof hocuspocus.handleConnection>
    >();
    const ws = crossws({
      hooks: {
        open: (peer) => {
          const socket: WebSocketLike = {
            send: (data) => peer.send(data),
            close: (code, reason) => peer.close(code, reason),
            get readyState() {
              return peer.websocket.readyState ?? WebSocket.CLOSED;
            },
          };
          const connection = hocuspocus.handleConnection(socket, peer.request);
          connections.set(peer, connection);
        },
        message: (peer, message) =>
          connections.get(peer)?.handleMessage(message.uint8Array()),
        close: (peer, event) =>
          connections.get(peer)?.handleClose({
            code: event.code ?? 1000,
            reason: event.reason ?? "",
          }),
        error: (peer, error) =>
          log.warn(`Collab socket ${peer.id} failed: ${String(error)}`),
      },
    });
    server.on("upgrade", (request, socket, head) => {
      const path = new URL(request.url ?? "/", "http://localhost").pathname;
      if (path !== ServerHttpPath.COLLAB) {
        socket.destroy();
        return;
      }
      ws.handleUpgrade(request, socket, head);
    });
  };

  return {
    read,
    write,
    saveAll,
    attach,
    /** Saves open documents and drops every connection. */
    close: () => {
      hocuspocus.flushPendingStores();
      hocuspocus.closeConnections();
    },
  };
}

export type ICollabService = ReturnType<typeof CollabService>;
