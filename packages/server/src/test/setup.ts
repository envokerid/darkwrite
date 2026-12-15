import { readdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Clean up test databases left over from earlier runs.
const tmp = tmpdir();
readdirSync(tmp)
  .filter((f) => f.startsWith(".dwtest-"))
  .forEach((f) => unlinkSync(join(tmp, f)));
