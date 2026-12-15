import { describe, expect, it } from "vitest";
import { parseTestOutput } from "./test-output-parser";

describe("parseTestOutput", () => {
  it("reads vitest output", () => {
    const output = [
      " ✓ src/math.test.ts (3 tests) 4ms",
      "   ✓ math > adds 1ms",
      "   ✓ math > subtracts",
      "   × math > divides 2ms",
      "     → expected 1 to be 2",
      "",
      " Test Files  1 failed (1)",
      "      Tests  1 failed | 2 passed (3)",
      "   Duration  412ms",
    ].join("\n");
    const result = parseTestOutput("npx vitest run", output);
    expect(result).toMatchObject({
      passed: 2,
      failed: 1,
      skipped: 0,
      durationMs: 412,
    });
    expect(result?.suites).toEqual([
      {
        name: "math",
        tests: [
          { name: "adds", status: "passed", durationMs: 1 },
          { name: "subtracts", status: "passed", durationMs: undefined },
          { name: "divides", status: "failed", durationMs: 2 },
        ],
      },
    ]);
  });

  it("reads jest output with file headers", () => {
    const output = [
      "PASS src/a.test.js",
      "  ✓ works (3 ms)",
      "FAIL src/b.test.js",
      "  ✕ breaks (1 ms)",
      "  ○ skipped later",
      "Tests:       1 failed, 1 skipped, 1 passed, 3 total",
      "Time:        1.2 s",
    ].join("\n");
    const result = parseTestOutput("npm test", output);
    expect(result).toMatchObject({
      passed: 1,
      failed: 1,
      skipped: 1,
      durationMs: 1200,
    });
    expect(result?.suites.map((s) => s.name)).toEqual([
      "src/a.test.js",
      "src/b.test.js",
    ]);
  });

  it("reads pytest output", () => {
    const output = [
      "tests/test_a.py::test_ok PASSED                      [ 50%]",
      "tests/test_a.py::test_bad FAILED                     [100%]",
      "FAILED tests/test_a.py::test_bad - assert 1 == 2",
      "========= 1 failed, 1 passed in 0.12s =========",
    ].join("\n");
    const result = parseTestOutput("pytest -v", output);
    expect(result).toMatchObject({ runner: "pytest", passed: 1, failed: 1 });
    expect(result?.durationMs).toBe(120);
    expect(result?.suites[0].tests[1]).toEqual({
      name: "test_bad",
      status: "failed",
      error: "assert 1 == 2",
    });
  });

  it("reads go test output", () => {
    const output = [
      "=== RUN   TestAdd",
      "--- PASS: TestAdd (0.00s)",
      "--- FAIL: TestSub (0.01s)",
      "FAIL",
      "FAIL\texample.com/math\t0.012s",
    ].join("\n");
    const result = parseTestOutput("go test ./...", output);
    expect(result).toMatchObject({ runner: "go test", passed: 1, failed: 1 });
    expect(result?.suites[0].name).toBe("example.com/math");
  });

  it("reads cargo test output", () => {
    const output = [
      "test math::adds ... ok",
      "test math::subtracts ... FAILED",
      "test math::later ... ignored",
      "test result: FAILED. 1 passed; 1 failed; 1 ignored; 0 measured",
    ].join("\n");
    expect(parseTestOutput("cargo test", output)).toMatchObject({
      runner: "cargo test",
      passed: 1,
      failed: 1,
      skipped: 1,
    });
  });

  it("reads TAP output", () => {
    const output = ["ok 1 - adds", "not ok 2 - subtracts", "ok 3 - x # SKIP"];
    expect(parseTestOutput("node --test", output.join("\n"))).toMatchObject({
      passed: 1,
      failed: 1,
      skipped: 1,
    });
  });

  it("strips colour codes", () => {
    const output = "\u001b[32m✓\u001b[39m adds\n Tests  1 passed (1)";
    expect(parseTestOutput("vitest", output)).toMatchObject({ passed: 1 });
  });

  it("returns null for commands that are not test runs", () => {
    expect(parseTestOutput("ls -la", "total 0\nfile.txt")).toBeNull();
  });
});
