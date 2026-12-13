import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useAppSelector } from "@/features/store/hooks";
import { matchChatRoute } from "../lib/chat-navigation";
import { selectChatSidebarTree } from "../store/chat-sidebar-selectors";

/** Sidebar rows for the Chats section and the chat route they highlight. */
export function useChatSidebarItems() {
  const { pathname } = useLocation();
  const route = useMemo(() => matchChatRoute(pathname), [pathname]);
  const items = useAppSelector((state) =>
    selectChatSidebarTree(state, route?.groupId ?? null),
  );
  return { items, route };
}
