import { IconMessagePlus } from "@tabler/icons-react";
import { SquarePen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { OynaButton } from "@/components/ui";
import { useAppDispatch } from "@/features/store/hooks";
import { useNewChat } from "../chat/hooks/use-new-chat";
import ConstrainedWidth from "../editor/constrained-width";
import { createNote } from "../note/store/note.thunk";
import RecentNotes from "./recents";

export default function HomePage() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const newChat = useNewChat();
  return (
    <div className="flex items-center flex-col p-6 md:p-12 md:px-24 editor-fade-in min-h-full relative">
      <ConstrainedWidth className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center w-full justify-between gap-3">
          <h1 className="text-2xl pl-2 font-semibold tracking-tight">
            {t("home.welcome")}
          </h1>
          {/* y offset is for optical balance with the welcome text */}
          <div className="flex gap-2 translate-y-0.5">
            <OynaButton onClick={newChat} className="active:pushdown-98%">
              <IconMessagePlus size={16} />
              {t("sidebar.chats.newChat")}
            </OynaButton>
            <OynaButton
              onClick={() => {
                dispatch(createNote({ navigateAfter: true }));
              }}
              className="active:pushdown-98%"
            >
              <SquarePen size={16} />
              {t("sidebar.button.newPage")}
            </OynaButton>
          </div>
        </div>
        <RecentNotes />
      </ConstrainedWidth>
    </div>
  );
}
