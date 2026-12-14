import { useTranslation } from "react-i18next";
import { useAppDispatch } from "@/features/store/hooks";
import { reportChatError } from "../lib/report-chat-error";
import { createChatGroup, setChatsSectionOpen } from "../store/chat.thunk";

/** Returns a callback that creates a chat group with its first thread,
 * opens it, and expands the Chats section. */
export function useNewChat() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return () => {
    dispatch(setChatsSectionOpen(true));
    reportChatError(
      dispatch(
        createChatGroup(
          t("chat.group.defaultTitle"),
          t("chat.thread.defaultTitle"),
        ),
      ),
    );
  };
}
