import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { MinimalCard } from "@/components/ui/minimal-card";
import { getNoteIcon } from "@/lib/utils";
import { navigateToNote } from "../navigation/navigator";
import { NoteContextMenuContainer } from "../note/note-context-menu";
import useRecents from "./use-recents";

export default function RecentNotes() {
  const { recents } = useRecents();
  const { t } = useTranslation();
  return (
    <MinimalCard className="flex flex-col p-3 pb-5">
      <h2 className="text-foreground text-xl p-3 tracking-tight">
        {t("home.recents")}
      </h2>
      {recents.map((note) => (
        <NoteContextMenuContainer key={note.id} noteId={note.id}>
          <Button
            className="justify-start gap-2 rounded-lg active:pushdown-99%"
            key={note.id}
            onClick={() => navigateToNote(note.id)}
            variant={"ghost"}
          >
            <span>{getNoteIcon(note.icon)}</span>
            <span className="w-full overflow-hidden text-ellipsis whitespace-nowrap text-start">
              {note.title || t("defaults.pageTitle")}
            </span>
          </Button>
        </NoteContextMenuContainer>
      ))}
    </MinimalCard>
  );
}
