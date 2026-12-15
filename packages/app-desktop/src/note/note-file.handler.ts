import { extname } from "node:path";
import {
  dwErrAsync,
  FileFormatMap,
  type INoteFileAPI,
  type NoteExportFormat,
  type PageSize,
} from "@darkwrite/common";
import { ok, ResultAsync } from "neverthrow";
import {
  showOpenDialog,
  showSaveDialog,
  whenDialogCancelled,
} from "@/api/dialog";
import { readFileUtf8, writeBinaryFile, writeFileUtf8 } from "@/lib/fs";
import printToPdf from "@/lib/print-to-pdf";
import { type HandlerImplements, handler } from "@/types/ipc-handler";

const importTypeMap: Record<string, NoteExportFormat> = {
  ".md": "md",
  ".markdown": "md",
  ".json": "json",
  ".html": "html",
  ".htm": "html",
};

const determineImportType = (t: string) => importTypeMap[extname(t)] ?? "json";

/** Note calls that need this machine's file dialogs. Note storage lives on
 * the Darkwrite server. */
export function NoteFileAPI(): HandlerImplements<INoteFileAPI> {
  const saveExportedNote = handler(
    (fileContent: string, fileType: NoteExportFormat, title?: string) =>
      showSaveDialog({
        defaultPath: `${title ?? "document"}.${fileType}`,
        filters: [{ extensions: [fileType], name: FileFormatMap[fileType] }],
      })
        .andThen((path) => writeFileUtf8(path, fileContent).map(() => path))
        .orElse(whenDialogCancelled(undefined)),
  );

  const saveToPDF = handler(
    (html: string, title: string | undefined, pageSize: PageSize = "A4") =>
      ResultAsync.fromSafePromise(printToPdf(html, title, pageSize))
        .andThen((buffer) =>
          buffer ? ok(buffer) : dwErrAsync("Failed to print to PDF."),
        )
        .andThen((buffer) =>
          showSaveDialog({
            defaultPath: `${title ?? "document"}.pdf`,
            filters: [{ extensions: ["pdf"], name: "PDF Document" }],
          })
            .map((path) => ({ buffer, path }))
            .andThen(({ buffer, path }) =>
              writeBinaryFile(path, Buffer.from(buffer.buffer)).map(() => path),
            ),
        )
        .orElse(whenDialogCancelled(undefined)),
  );

  const importFiles = handler(() =>
    showOpenDialog({
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Markdown files", extensions: ["md", "markdown"] },
        { name: "HTML files", extensions: ["html", "html"] },
        { name: "Darkwrite JSON", extensions: ["json"] },
      ],
    })
      .map((files) => ({ files, type: determineImportType(files[0]) }))
      .andThen(({ files, type }) =>
        ResultAsync.combine(files.map(readFileUtf8)).map((content) => ({
          content,
          type,
        })),
      )
      .orElse(whenDialogCancelled({ content: [], type: "html" as const })),
  );

  return {
    export: saveExportedNote,
    exportPdf: saveToPDF,
    import: importFiles,
  };
}
