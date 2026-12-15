import { join } from "node:path";
import { type DwResultAsync, dwErrAsync } from "@darkwrite/common";
import { fsResult, readBinaryFile, rmIfExists, writeBinaryFile } from "./fs";

export interface IBlobStore {
  put: (fileName: string, buf: Buffer) => DwResultAsync<void>;
  get: (fileName: string) => DwResultAsync<Buffer>;
  delete: (fileName: string) => DwResultAsync<void>;
}

/** Keeps binary files in a folder, one file per name. */
export function FileBlobStore(directory: string): IBlobStore {
  const isSafe = (fileName: string) =>
    fileName !== "" && !/[/\\]/.test(fileName) && !fileName.startsWith(".");
  const withPath =
    <T>(fn: (path: string) => DwResultAsync<T>) =>
    (fileName: string): DwResultAsync<T> =>
      isSafe(fileName)
        ? fn(join(directory, fileName))
        : dwErrAsync("Invalid file name.", fileName);

  return {
    put: (fileName, buf) =>
      withPath((path) => writeBinaryFile(path, buf))(fileName),
    get: withPath(readBinaryFile),
    delete: withPath((path) => fsResult(rmIfExists(path))),
  };
}
