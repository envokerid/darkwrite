/* biome-ignore-all lint/suspicious/noConsole: the server logs to stdout,
 * which Docker collects. */

type Level = "debug" | "info" | "warn" | "error";

const LEVELS: Level[] = ["debug", "info", "warn", "error"];

const threshold = LEVELS.indexOf(
  (process.env.DARKWRITE_LOG_LEVEL as Level | undefined) ?? "info",
);

const write =
  (level: Level) =>
  (...args: unknown[]) => {
    if (LEVELS.indexOf(level) < threshold) return;
    const line = [`${new Date().toISOString()} [${level}]`, ...args];
    if (level === "error") console.error(...line);
    else if (level === "warn") console.warn(...line);
    else console.log(...line);
  };

/** Leveled logger for the server. Set `DARKWRITE_LOG_LEVEL` to `debug`,
 * `info`, `warn` or `error`. */
const log = {
  debug: write("debug"),
  info: write("info"),
  warn: write("warn"),
  error: write("error"),
};

export default log;
