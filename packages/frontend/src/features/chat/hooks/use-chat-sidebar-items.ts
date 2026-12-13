import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { matchChatRoute } from "../lib/chat-navigation";
import { selectChatSidebarTree } from "../store/chat-sidebar-selectors";
import { chatActions } from "../store/chat-slice";

/** Sidebar rows for the Chats section and the chat route they highlight. */
export function useChatSidebarItems() {
  const { pathname } = useLocation();
  const route = useMemo(() => matchChatRoute(pathname), [pathname]);
  const groupId = route?.groupId;
  const dispatch = useAppDispatch();
  // Opening a thread reveals it. Collapsing its group afterwards sticks.
  useEffect(() => {
    if (groupId) dispatch(chatActions.expandGroup(groupId));
  }, [groupId, dispatch]);
  const items = useAppSelector((state) =>
    selectChatSidebarTree(state, route?.groupId ?? null),
  );
  return { items, route };
}
