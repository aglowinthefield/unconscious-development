import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// A Now folder with two project pages and two pages that aren't projects, and fake pi and claude
// CLIs that record the arguments they were started with, one per line.
function setup() {
  const home = mkdtempSync(join(tmpdir(), "ud-propose-"));
  const bin = join(home, "bin");
  const now = join(home, "now");
  mkdirSync(bin);
  mkdirSync(join(now, "beta"), { recursive: true });
  for (const h of ["pi", "claude"]) {
    writeFileSync(join(bin, h), `#!/bin/sh\nprintf '%s\\n' "$@" > "$HOME/${h}-args"\n`);
    chmodSync(join(bin, h), 0o755);
  }
  writeFileSync(join(now, "alpha.md"), "---\nrepo: o/alpha\npath: ~/code/alpha\n---\n");
  writeFileSync(join(now, "beta", "beta.md"), "---\nrepo: o/beta\npath: ~/code/beta\n---\n");
  writeFileSync(join(now, "journal.md"), "No frontmatter, so not a project.\n");
  writeFileSync(join(now, "index.md"), "---\nrepo: o/index\n---\n");
  const run = (args: string[], env: Record<string, string> = {}) =>
    execFileSync(join(root, "bin", "unconscious"), ["propose", ...args], {
      env: {
        HOME: home,
        PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
        UD_NOW_DIR: now,
        ...env,
      },
      encoding: "utf8",
      stdio: "pipe",
    });
  const started = (h: string) =>
    existsSync(join(home, `${h}-args`))
      ? readFileSync(join(home, `${h}-args`), "utf8")
          .trimEnd()
          .split("\n")
      : null;
  return { run, started, now };
}

test("propose starts one headless run with the propose skill, naming every project page", () => {
  const { run, started, now } = setup();
  run([]);
  const args = started("pi")!;
  assert.equal(args[args.indexOf("--skill") + 1], join(root, "skills", "propose"));
  const prompt = args.at(-1)!;
  assert.match(prompt, /propose skill headless/);
  assert.ok(prompt.includes(`The Now folder is ${now}.`), prompt);
  assert.ok(prompt.includes("Write Proposed next on: alpha.md, beta/beta.md."), prompt);
  assert.equal(started("claude"), null);
});

test("propose PROJECT names only that project's page, and Claude is given the Now folder to edit", () => {
  const { run, started, now } = setup();
  run(["beta"], { UD_HARNESS: "claude" });
  const args = started("claude")!;
  assert.equal(args[args.indexOf("--add-dir") + 1], now);
  assert.ok(args.at(-1)!.includes("Write Proposed next on: beta/beta.md."), args.at(-1));
  assert.equal(started("pi"), null);
});

test("propose stops before any agent starts when the project has no page or the Now folder is missing", () => {
  const { run, started } = setup();
  const fails = (args: string[], env: Record<string, string>, message: RegExp) =>
    assert.throws(
      () => run(args, env),
      (e: any) => e.status === 2 && message.test(e.stderr),
    );
  fails(["gamma"], {}, /no project page named gamma/);
  fails([], { UD_NOW_DIR: "/nonexistent" }, /no 🌀 Now folder; set UD_NOW_DIR/);
  assert.deepEqual([started("pi"), started("claude")], [null, null]);
});
