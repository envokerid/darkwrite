import { dwErrAsync } from "@darkwrite/common";
import { okAsync } from "neverthrow";
import type { IBlobStore } from "@/lib/blob-store";

/** Keeps blobs in memory. */
export function MemoryBlobStore(): IBlobStore & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    put: (name, buf) => {
      files.set(name, buf);
      return okAsync();
    },
    get: (name) => {
      const buf = files.get(name);
      return buf ? okAsync(buf) : dwErrAsync(`${name} not found.`);
    },
    delete: (name) => {
      files.delete(name);
      return okAsync();
    },
  };
}
