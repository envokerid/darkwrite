import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { DarkwriteChatMessage, DwResultAsync } from "@darkwrite/common";
import mime from "mime";
import { okAsync } from "neverthrow";
import { ensureDir, fsResult } from "@/lib/fs";

/** Subfolder of a chat's folder that holds what the person attached. */
const ATTACHMENTS_DIR = "attachments";

const DATA_URL = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/s;

/** Splits a base64 data URL. Null for any other address. */
export function parseDataUrl(url: string) {
  const match = DATA_URL.exec(url);
  return match ? { mimeType: match[1], data: match[2] } : null;
}

/** A name that is safe to create in the attachments folder. The extension
 * is kept or taken from the type, since tools go by it. */
function fileNameOf(filename: string | undefined, mimeType: string) {
  const name = basename((filename ?? "").replaceAll("\\", "/"))
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strips them
    .replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, "_")
    .replace(/^[.\s]+/, "");
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length).slice(0, 60);
  const known = mime.getExtension(mimeType);
  return {
    stem: stem || "attachment",
    ext: ext.slice(0, 16) || (known ? `.${known}` : ""),
  };
}

const isCode = (error: unknown, code: string) =>
  error instanceof Error && "code" in error && error.code === code;

/** Writes the file unless one with that name exists. A file that is there
 * already counts as written when it has the same contents. */
async function writeOnce(path: string, contents: Buffer) {
  try {
    await writeFile(path, contents, { flag: "wx" });
    return true;
  } catch (error) {
    if (!isCode(error, "EEXIST")) return Promise.reject(error);
    // the agent may have put a folder there
    const existing = await readFile(path).catch(() => null);
    return existing?.equals(contents) ?? false;
  }
}

/** Never overwrites: pasted pictures are all called "image.png", and the
 * agent may have edited an earlier attachment in place. */
async function writeAttachment(
  dir: string,
  { stem, ext }: { stem: string; ext: string },
  contents: Buffer,
) {
  for (let n = 1; ; n++) {
    const path = join(dir, `${n === 1 ? stem : `${stem}-${n}`}${ext}`);
    if (await writeOnce(path, contents)) return path;
  }
}

/** Saves the files attached to a message in the folder its agent works in,
 * so the agent's tools can open them. Returns a path for each file part, in
 * order; null for one that is only a link. Saving a message again returns
 * the same paths. */
export function saveAttachments(
  cwd: string,
  message: DarkwriteChatMessage,
): DwResultAsync<(string | null)[]> {
  const files = message.parts.filter((part) => part.type === "file");
  if (files.length === 0) return okAsync([]);
  const dir = join(cwd, ATTACHMENTS_DIR);
  return ensureDir(dir).andThen(() =>
    fsResult(
      (async () => {
        const paths: (string | null)[] = [];
        for (const file of files) {
          const parsed = parseDataUrl(file.url);
          paths.push(
            parsed &&
              (await writeAttachment(
                dir,
                fileNameOf(file.filename, parsed.mimeType),
                Buffer.from(parsed.data, "base64"),
              )),
          );
        }
        return paths;
      })(),
    ),
  );
}
