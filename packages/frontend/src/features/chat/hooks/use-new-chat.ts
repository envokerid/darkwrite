import { GENERAL_CHAT_GROUP_ID } from "@darkwrite/common";
import { useTranslation } from "react-i18next";
import { useAppDispatch } from "@/features/store/hooks";
import { reportChatError } from "../lib/report-chat-error";
import { createChatThread } from "../store/chat.thunk";

/** Returns a callback that creates a chat in the General group, listed
 * under the sidebar's Chats header, and opens it. */
export function useNewChat() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  return () =>
    reportChatError(
      dispatch(
        createChatThread(GENERAL_CHAT_GROUP_ID, t("chat.thread.defaultTitle")),
      ),
    );
}
