import EditorMenu from "../editor/editor-menu";
import ReaderModeToggle from "../editor/reader-mode-toggle";
import StylePopover from "../editor/style-popover";

export default function Toolbar({ noteId }: { noteId: string }) {
  return (
    <div className="flex gap-1">
      <ReaderModeToggle />
      <StylePopover id={noteId} />
      <EditorMenu noteId={noteId} />
    </div>
  );
}
