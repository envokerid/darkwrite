import { ResultAsync } from "neverthrow";

/** Runs async tasks one at a time, in the order they were queued. Tree
 * edits go through one, so two apps moving notes at once both plan against
 * the latest state. */
export function SerialQueue() {
  let tail: Promise<unknown> = Promise.resolve();

  return <T, E>(task: () => ResultAsync<T, E>): ResultAsync<T, E> => {
    const run = tail.then(() => task());
    // A failed task must not stall the ones queued after it.
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return new ResultAsync(run);
  };
}
