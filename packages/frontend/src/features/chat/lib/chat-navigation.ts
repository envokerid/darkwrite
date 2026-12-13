import { matchPath } from "react-router-dom";
import {
  getCurrentRoutePath,
  NavigationEventBus,
  notifyNoteChange,
} from "@/features/navigation/navigator";

export const CHAT_ROUTE = "/chat/:groupId/:threadId";

export type ChatRoute = { groupId: string; threadId: string };

export function matchChatRoute(path: string): ChatRoute | null {
  const match = matchPath(CHAT_ROUTE, path);
  const { groupId, threadId } = match?.params ?? {};
  return groupId && threadId ? { groupId, threadId } : null;
}

export const getChatRouteFromPath = () => matchChatRoute(getCurrentRoutePath());

export function navigateToChatThread(groupId: string, threadId: string) {
  if (getChatRouteFromPath()?.threadId === threadId) return;
  NavigationEventBus.emit("onRouteChanged", `/chat/${groupId}/${threadId}`);
  notifyNoteChange(null);
}
