import { useEffect, useState } from "react";
import { type RemoteUser, safeColor, safeName } from "../lib/caret";
import { acquireCollabDoc, releaseCollabDoc } from "../lib/collab-docs";

/** Someone with the note open. */
export interface Participant {
  key: string;
  name: string;
  color: string;
  isSelf: boolean;
}

interface AwarenessState {
  user?: RemoteUser & { sessionId?: unknown };
}

/** Everyone who has a note open right now, you first. */
export function usePresence(noteId: string) {
  const [participants, setParticipants] = useState<Participant[]>([]);

  useEffect(() => {
    const { provider } = acquireCollabDoc(noteId);
    const awareness = provider.awareness;
    if (!awareness) return () => releaseCollabDoc(noteId);

    const update = () => {
      const seen = new Set<string>();
      const list: Participant[] = [];
      for (const [clientId, state] of awareness.getStates() as Map<
        number,
        AwarenessState
      >) {
        if (!state.user) continue;
        // one entry per app window, however many editors it has open
        const key =
          typeof state.user.sessionId === "string"
            ? state.user.sessionId
            : String(clientId);
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          key,
          name: safeName(state.user.name),
          color: safeColor(state.user.color),
          isSelf: clientId === awareness.clientID,
        });
      }
      list.sort((a, b) => Number(b.isSelf) - Number(a.isSelf));
      setParticipants(list);
    };

    update();
    awareness.on("change", update);
    return () => {
      awareness.off("change", update);
      releaseCollabDoc(noteId);
    };
  }, [noteId]);

  return participants;
}
