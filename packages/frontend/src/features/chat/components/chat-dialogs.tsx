import { GENERAL_CHAT_GROUP_ID } from "@darkwrite/common";
import type React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  OynaButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { useAppDispatch, useAppSelector } from "@/features/store/hooks";
import { reportChatError } from "../lib/report-chat-error";
import { updateChatGroup, updateChatThread } from "../store/chat.thunk";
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
            <OynaButton onClick={close}>{t("chat.dialog.cancel")}</OynaButton>
            <OynaButton type="submit" variant="primary" disabled={!trimmed}>
              {t("chat.dialog.save")}
            </OynaButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
  const general = id === GENERAL_CHAT_GROUP_ID;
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
          <DialogTitle>
            {general ? t("chat.general.settings") : t("chat.group.settings")}
          </DialogTitle>
          <DialogDescription>
            {t("chat.settings.description")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {!general && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="chat-settings-title">
                {t("chat.settings.name")}
              </Label>
              <Input
                autoFocus
                id="chat-settings-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          )}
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
            <OynaButton onClick={close}>{t("chat.dialog.cancel")}</OynaButton>
            <OynaButton type="submit" variant="primary" disabled={!canSave}>
              {t("chat.dialog.save")}
            </OynaButton>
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
    case "groupSettings":
      return <GroupSettingsDialog key={key} id={dialog.id} />;
  }
}
