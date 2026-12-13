import type React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { reportChatError } from "../lib/report-chat-error";
import {
  deleteChatGroup,
  deleteChatThread,
  updateChatGroup,
  updateChatThread,
} from "../store/chat.thunk";
import {
  selectChatAgentProfiles,
  selectChatDialog,
  selectChatGroupById,
  selectChatThreadById,
} from "../store/chat-selectors";
import { chatActions } from "../store/chat-slice";

function useCloseDialog() {
  const dispatch = useAppDispatch();
  return () => dispatch(chatActions.closeDialog());
}

function RenameDialog({
  title,
  initial,
  onSave,
}: {
  title: string;
  initial: string;
  onSave: (value: string) => void;
}) {
  const { t } = useTranslation();
  const close = useCloseDialog();
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    if (trimmed !== initial) onSave(trimmed);
    close();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-96!">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Input
            autoFocus
            aria-label={title}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={close}>
              {t("chat.dialog.cancel")}
            </Button>
            <Button type="submit" disabled={!trimmed}>
              {t("chat.dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  title,
  description,
  onDelete,
}: {
  title: string;
  description: string;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const close = useCloseDialog();
  return (
    <AlertDialog open onOpenChange={(open) => !open && close()}>
      <AlertDialogContent className="max-w-96!">
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" className="w-1/2" onClick={close}>
            {t("chat.dialog.cancel")}
          </Button>
          <Button
            variant="destructive"
            className="w-1/2"
            onClick={() => {
              onDelete();
              close();
            }}
          >
            {t("chat.dialog.delete")}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RenameGroupDialog({ id }: { id: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const group = useAppSelector((state) => selectChatGroupById(state, id));
  if (!group) return null;
  return (
    <RenameDialog
      title={t("chat.dialog.renameChat")}
      initial={group.title}
      onSave={(title) =>
        reportChatError(dispatch(updateChatGroup({ id, title })))
      }
    />
  );
}

function RenameThreadDialog({ id }: { id: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const thread = useAppSelector((state) => selectChatThreadById(state, id));
  if (!thread) return null;
  return (
    <RenameDialog
      title={t("chat.dialog.renameThread")}
      initial={thread.title}
      onSave={(title) =>
        reportChatError(dispatch(updateChatThread({ id, title })))
      }
    />
  );
}

function DeleteGroupDialog({ id }: { id: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const group = useAppSelector((state) => selectChatGroupById(state, id));
  if (!group) return null;
  return (
    <DeleteDialog
      title={t("chat.dialog.deleteChat", { title: group.title })}
      description={t("chat.dialog.deleteChatDescription")}
      onDelete={() => reportChatError(dispatch(deleteChatGroup(id)))}
    />
  );
}

function DeleteThreadDialog({ id }: { id: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const thread = useAppSelector((state) => selectChatThreadById(state, id));
  if (!thread) return null;
  return (
    <DeleteDialog
      title={t("chat.dialog.deleteThread", { title: thread.title })}
      description={t("chat.dialog.deleteThreadDescription")}
      onDelete={() => reportChatError(dispatch(deleteChatThread(id)))}
    />
  );
}

const textareaClass =
  "border bg-secondary top-highlight placeholder:text-muted-foreground/60 " +
  "w-full min-w-0 resize-none rounded-md px-3 py-2 text-sm shadow-xs " +
  "ring-primary/80 outline-ring/50 focus-visible:ring-1 " +
  "focus-visible:outline-1";

function GroupSettingsDialog({ id }: { id: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const close = useCloseDialog();
  const group = useAppSelector((state) => selectChatGroupById(state, id));
  const profiles = useAppSelector(selectChatAgentProfiles);
  const [title, setTitle] = useState(group?.title ?? "");
  const [agentProfileId, setAgentProfileId] = useState(
    group?.agentProfileId ?? "",
  );
  const [systemPrompt, setSystemPrompt] = useState(group?.systemPrompt ?? "");
  if (!group) return null;

  const knownProfile = profiles.some((p) => p.id === agentProfileId);
  const canSave = title.trim().length > 0 && knownProfile;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    reportChatError(
      dispatch(
        updateChatGroup({
          id,
          title: title.trim(),
          agentProfileId,
          systemPrompt: systemPrompt.trim() || null,
        }),
      ),
    );
    close();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-[32rem]!">
        <DialogHeader>
          <DialogTitle>{t("chat.group.settings")}</DialogTitle>
          <DialogDescription>
            {t("chat.settings.description")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="chat-settings-title">
              {t("chat.settings.name")}
            </Label>
            <Input
              id="chat-settings-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="chat-settings-agent">
              {t("chat.settings.agent")}
            </Label>
            <Select value={agentProfileId} onValueChange={setAgentProfileId}>
              <SelectTrigger id="chat-settings-agent">
                <SelectValue placeholder={t("chat.settings.agentMissing")} />
              </SelectTrigger>
              <SelectContent>
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>
                    {profile.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="chat-settings-instructions">
              {t("chat.settings.instructions")}
            </Label>
            <textarea
              id="chat-settings-instructions"
              rows={6}
              className={textareaClass}
              placeholder={t("chat.settings.instructionsPlaceholder")}
              value={systemPrompt}
              onChange={(event) => setSystemPrompt(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t("chat.settings.instructionsHint")}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={close}>
              {t("chat.dialog.cancel")}
            </Button>
            <Button type="submit" disabled={!canSave}>
              {t("chat.dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Hosts the chat dialogs. Sidebar rows are virtualized and unmount while
 * scrolled away, so they open dialogs through the store instead. */
export function ChatDialogs() {
  const dialog = useAppSelector(selectChatDialog);
  if (!dialog) return null;
  const key = `${dialog.kind}-${dialog.id}`;
  switch (dialog.kind) {
    case "renameGroup":
      return <RenameGroupDialog key={key} id={dialog.id} />;
    case "renameThread":
      return <RenameThreadDialog key={key} id={dialog.id} />;
    case "deleteGroup":
      return <DeleteGroupDialog key={key} id={dialog.id} />;
    case "deleteThread":
      return <DeleteThreadDialog key={key} id={dialog.id} />;
    case "groupSettings":
      return <GroupSettingsDialog key={key} id={dialog.id} />;
  }
}
