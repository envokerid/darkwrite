import { buildDwError, type IDesktopFileLinkAPI } from "@darkwrite/common";
import { shell } from "electron";
import { errAsync, okAsync, ResultAsync } from "neverthrow";
import { showOpenDialog, whenDialogCancelled } from "@/api/dialog";
import { assertExists } from "@/lib/fs";
import { type HandlerImplements, handler } from "@/types";

/** Picking and opening linked files. The link records live on the server. */
export function FileLinkAPI(): HandlerImplements<IDesktopFileLinkAPI> {
  const pickFile = handler(() =>
    showOpenDialog({ properties: ["openFile"] })
      .map(([filePath]): string | null => filePath)
      .orElse(whenDialogCancelled<string | null>(null)),
  );

  const open = handler((filePath: string) =>
    assertExists(filePath)
      .mapErr(() =>
        buildDwError("This file is not on this computer.", filePath),
      )
      .andThen(() => ResultAsync.fromSafePromise(shell.openPath(filePath)))
      // openPath answers with an error message, or "" when it worked
      .andThen((failure) =>
        failure ? errAsync(buildDwError(failure, filePath)) : okAsync(),
      ),
  );

  return { pickFile, open };
}
