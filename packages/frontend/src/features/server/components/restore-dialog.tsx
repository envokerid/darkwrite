import { ArchiveRestore, FileArchive } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DarkwriteAPIClient } from "@/api/api-client";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
  OynaButton,
} from "@/components/ui";
import notify from "@/features/notifications/notify";
import { cn } from "@/lib/utils";

const POLL_MS = 1500;
/** How long to wait for the server to come back before giving up. */
const GIVE_UP_MS = 3 * 60 * 1000;

/** Waits for the restarted server, then reloads into the restored data. */
const reloadWhenBack = (onGiveUp: () => void) => {
  const started = Date.now();
  const poll = () =>
    DarkwriteAPIClient.server.isRestored().match(
      (restored) => {
        if (restored) window.location.reload();
        else setTimeout(poll, POLL_MS);
      },
      () => {
        if (Date.now() - started > GIVE_UP_MS) onGiveUp();
        else setTimeout(poll, POLL_MS);
      },
    );
  setTimeout(poll, POLL_MS);
};

/** Replaces everything on the server with an uploaded backup. */
export function RestoreDataDialog() {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<"idle" | "uploading" | "restarting">(
    "idle",
  );
  const input = useRef<HTMLInputElement>(null);
  const { t } = useTranslation(undefined, { keyPrefix: "settings.workspace" });

  const restore = () => {
    if (!file) return;
    setState("uploading");
    DarkwriteAPIClient.server.restoreBackup(file).match(
      () => {
        setState("restarting");
        reloadWhenBack(() => {
          setState("idle");
          notify.error(t("restoreDialog.noReturn"));
        });
      },
      (error) => {
        setState("idle");
        notify.error(error.message);
      },
    );
  };

  const busy = state !== "idle";
  return (
    <AlertDialog onOpenChange={() => !busy && setFile(null)}>
      <AlertDialogTrigger asChild>
        <OynaButton className="shrink-0 w-fit">
          <ArchiveRestore size={18} />
          {t("restoreButton")}
        </OynaButton>
      </AlertDialogTrigger>
      <AlertDialogContent className={cn("p-4 max-w-120")}>
        <AlertDialogTitle>{t("restoreDialog.title")}</AlertDialogTitle>
        <AlertDialogDescription>
          {state === "restarting" ? (
            t("restoreDialog.restarting")
          ) : (
            <>
              {t("restoreDialog.description")}
              <strong>{t("restoreDialog.warningText")}</strong>
            </>
          )}
        </AlertDialogDescription>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <OynaButton
          disabled={busy}
          onClick={() => input.current?.click()}
          className={cn(
            "overflow-hidden",
            file && "grid grid-cols-[18px_auto] gap-2 text-start justify-start",
          )}
        >
          {file ? (
            <>
              <FileArchive size={18} />
              <span className="w-full whitespace-nowrap overflow-hidden text-ellipsis">
                {file.name}
              </span>
            </>
          ) : (
            t("restoreDialog.chooseFile")
          )}
        </OynaButton>
        <AlertDialogFooter className="flex flex-row [&>button]:grow">
          <AlertDialogCancel asChild disabled={busy}>
            <OynaButton>{t("restoreDialog.cancel")}</OynaButton>
          </AlertDialogCancel>
          <OynaButton
            disabled={file == null}
            loading={busy}
            variant="danger"
            onClick={restore}
          >
            {t("restoreDialog.restore")}
          </OynaButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
