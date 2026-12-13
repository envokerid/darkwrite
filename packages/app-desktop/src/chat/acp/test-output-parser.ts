import type {
  ChatTestCase,
  ChatTestResultsData,
  ChatTestSuite,
} from "@darkwrite/common";

const TEST_COMMAND =
  /\b(vitest|jest|mocha|pytest|py\.test|go test|cargo test|bun test|deno test|node --test|npm (run )?test|pnpm (run )?test|yarn test|npx (vitest|jest)|tox|phpunit|rspec)\b/;

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI colour codes
const ANSI = /\u001b\[[0-9;]*m/g;

type Builder = {
  suites: Map<string, ChatTestCase[]>;
  add: (suite: string, test: ChatTestCase) => void;
};

function builder(): Builder {
  const suites = new Map<string, ChatTestCase[]>();
  return {
    suites,
    add: (suite, test) => {
      const tests = suites.get(suite) ?? [];
      tests.push(test);
      suites.set(suite, tests);
    },
  };
}

const ms = (value: string | undefined, unit: string | undefined) => {
  if (!value) return undefined;
  const n = Number.parseFloat(value);
  return unit === "s" ? Math.round(n * 1000) : Math.round(n);
};

type Parser = (lines: string[]) => ChatTestResultsData | null;

function resultOf(
  runner: string,
  b: Builder,
  totals?: { passed: number; failed: number; skipped: number },
  durationMs?: number,
): ChatTestResultsData | null {
  const suites: ChatTestSuite[] = [...b.suites].map(([name, tests]) => ({
    name,
    tests,
  }));
  const all = suites.flatMap((s) => s.tests);
  const count = (status: ChatTestCase["status"]) =>
    all.filter((t) => t.status === status).length;
  if (all.length === 0 && !totals) return null;
  return {
    runner,
    suites,
    passed: totals?.passed ?? count("passed"),
    failed: totals?.failed ?? count("failed"),
    skipped: totals?.skipped ?? count("skipped"),
    durationMs,
  };
}

const num = (match: RegExpMatchArray | null) =>
  match ? Number.parseInt(match[1], 10) : 0;

/** Vitest and Jest: check marks per test, file headers, a "Tests" line. */
const parseJsLike: Parser = (lines) => {
  const b = builder();
  let suite = "Tests";
  let summary: string | undefined;
  let duration: number | undefined;
  for (const line of lines) {
    const header = /^\s*(PASS|FAIL)\s+(\S+)/.exec(line);
    if (header) {
      suite = header[2];
      continue;
    }
    const file = /^\s*[✓✔√×✕✗✘❯]\s+(\S+\.(?:[cm]?[jt]sx?))\s+\(\d+ tests?/.exec(
      line,
    );
    if (file) {
      suite = file[1];
      continue;
    }
    const test =
      /^\s*([✓✔√×✕✗✘↓○])\s+(.+?)(?:\s+\(?(\d+(?:\.\d+)?)\s?(ms|s)\)?)?\s*$/.exec(
        line,
      );
    if (test) {
      const mark = test[1];
      const status = "✓✔√".includes(mark)
        ? "passed"
        : "↓○".includes(mark)
          ? "skipped"
          : "failed";
      const [name, ...path] = test[2].split(" > ").reverse();
      b.add(path.length > 0 ? path.reverse().join(" > ") : suite, {
        name,
        status,
        durationMs: ms(test[3], test[4]),
      });
      continue;
    }
    if (/^\s*Tests:?\s/.test(line)) summary = line;
    const time = /^\s*(?:Duration|Time):?\s+(\d+(?:\.\d+)?)\s?(ms|s)/.exec(
      line,
    );
    if (time) duration = ms(time[1], time[2]);
  }
  const totals = summary
    ? {
        passed: num(summary.match(/(\d+) passed/)),
        failed: num(summary.match(/(\d+) failed/)),
        skipped: num(summary.match(/(\d+) (?:skipped|todo)/)),
      }
    : undefined;
  return resultOf(summary ? "vitest/jest" : "tests", b, totals, duration);
};

/** pytest: `path::name PASSED` lines and a `== 3 passed in 0.1s ==` line. */
const parsePytest: Parser = (lines) => {
  const b = builder();
  let totals: { passed: number; failed: number; skipped: number } | undefined;
  let duration: number | undefined;
  for (const line of lines) {
    const test =
      /^(?:(FAILED|ERROR)\s+)?(\S+?)::(\S+)(?:\s+(PASSED|FAILED|SKIPPED|ERROR|XFAIL|XPASS))?(?:\s+-\s+(.*))?/.exec(
        line,
      );
    if (test && (test[1] || test[4])) {
      const word = test[1] ?? test[4];
      const status =
        word === "PASSED" || word === "XPASS"
          ? "passed"
          : word === "SKIPPED" || word === "XFAIL"
            ? "skipped"
            : "failed";
      const tests = b.suites.get(test[2]) ?? [];
      const existing = tests.find((t) => t.name === test[3]);
      if (existing) existing.error = test[5] ?? existing.error;
      else b.add(test[2], { name: test[3], status, error: test[5] });
      continue;
    }
    const summary = /^=+ (.*\d+ (?:passed|failed).*?) in (\d+(?:\.\d+)?)s/.exec(
      line,
    );
    if (summary) {
      totals = {
        passed: num(summary[1].match(/(\d+) passed/)),
        failed:
          num(summary[1].match(/(\d+) failed/)) +
          num(summary[1].match(/(\d+) error/)),
        skipped: num(summary[1].match(/(\d+) skipped/)),
      };
      duration = ms(summary[2], "s");
    }
  }
  return resultOf("pytest", b, totals, duration);
};

/** go test: `--- PASS: TestX (0.00s)` lines grouped by package. */
const parseGo: Parser = (lines) => {
  const b = builder();
  const pending: ChatTestCase[] = [];
  for (const line of lines) {
    const test = /^\s*--- (PASS|FAIL|SKIP): (\S+) \((\d+(?:\.\d+)?)s\)/.exec(
      line,
    );
    if (test) {
      pending.push({
        name: test[2],
        status:
          test[1] === "PASS"
            ? "passed"
            : test[1] === "SKIP"
              ? "skipped"
              : "failed",
        durationMs: ms(test[3], "s"),
      });
      continue;
    }
    const pkg = /^(?:ok|FAIL|---)\s+(\S+)\s/.exec(line);
    if (pkg && pending.length > 0) {
      for (const t of pending.splice(0)) b.add(pkg[1], t);
    }
  }
  for (const t of pending) b.add("go", t);
  return resultOf("go test", b);
};

/** cargo test: `test name ... ok` lines and a `test result:` line. */
const parseCargo: Parser = (lines) => {
  const b = builder();
  let totals: { passed: number; failed: number; skipped: number } | undefined;
  for (const line of lines) {
    const test = /^test (\S+) \.\.\. (ok|FAILED|ignored)/.exec(line);
    if (test) {
      const parts = test[1].split("::");
      const name = parts.pop() ?? test[1];
      b.add(parts.join("::") || "tests", {
        name,
        status:
          test[2] === "ok"
            ? "passed"
            : test[2] === "ignored"
              ? "skipped"
              : "failed",
      });
      continue;
    }
    const summary =
      /^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/.exec(
        line,
      );
    if (summary)
      totals = {
        passed: (totals?.passed ?? 0) + Number(summary[1]),
        failed: (totals?.failed ?? 0) + Number(summary[2]),
        skipped: (totals?.skipped ?? 0) + Number(summary[3]),
      };
  }
  return resultOf("cargo test", b, totals);
};

/** TAP, as printed by `node --test` and others. */
const parseTap: Parser = (lines) => {
  const b = builder();
  for (const line of lines) {
    const test = /^\s*(ok|not ok) \d+ - (.+?)(?:\s+#\s*(SKIP|TODO).*)?$/.exec(
      line,
    );
    if (!test) continue;
    b.add("tests", {
      name: test[2],
      status: test[3] ? "skipped" : test[1] === "ok" ? "passed" : "failed",
    });
  }
  return resultOf("tap", b);
};

const PARSERS: [RegExp, Parser][] = [
  [/^test result: /m, parseCargo],
  [/^\s*--- (PASS|FAIL|SKIP): /m, parseGo],
  [/::\S+ (PASSED|FAILED)|=+ .*\d+ (passed|failed).* in [\d.]+s/m, parsePytest],
  [/^\s*Tests:?\s+.*\d+ (passed|failed)|^\s*[✓✔×✕]\s/m, parseJsLike],
  [/^\s*(not )?ok \d+ - /m, parseTap],
];

/** Reads test results from a shell command's output. Returns null when the
 * command is not a test run or the output has no results in it. */
export function parseTestOutput(
  command: string,
  output: string,
): ChatTestResultsData | null {
  const clean = output.replace(ANSI, "");
  if (!TEST_COMMAND.test(command) && !/\b(passed|failed)\b/.test(clean))
    return null;
  const lines = clean.split(/\r?\n/);
  for (const [detect, parse] of PARSERS) {
    if (!detect.test(clean)) continue;
    const result = parse(lines);
    if (result) return result;
  }
  return null;
}
