import { IconMessagePlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useNewChat } from "../chat/hooks/use-new-chat";
import { SidebarItem } from "./sidebar-item";

export function CreateChatButton(props: { className?: string }) {
  const newChat = useNewChat();
  const { t } = useTranslation();
  return (
    <SidebarItem onClick={newChat} className={cn(props.className)}>
      <IconMessagePlus size={18} />
      {t("sidebar.chats.newChat")}
    </SidebarItem>
  );
}
