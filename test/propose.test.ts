import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Stands in for pi and claude. It records its arguments, prints the JSON stream that harness
// prints, and edits the page its prompt names, as the Magician would. FAKE_EXIT=<project> makes
// that project's run exit 1, and FAKE_IDLE=<project> makes it finish without touching the page.
const AGENT = `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const me = path.basename(process.argv[1]), args = process.argv.slice(2);
fs.appendFileSync(path.join(process.env.HOME, "runs"), JSON.stringify([me, ...args]) + "\\n");
const page = /project page (.*\\.md)\\. Today/.exec(args.join(" "))[1];
const project = path.basename(page, ".md");
const say = (o) => console.log(JSON.stringify(o));
const next = "unconscious next --root ~/code/" + project;
if (me === "pi") say({ type: "tool_execution_start", toolName: "bash", args: { command: next, timeout: null } });
else say({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: next } }] } });
if (process.env.FAKE_EXIT === project) process.exit(1);
if (process.env.FAKE_IDLE !== project) fs.appendFileSync(page, "\\n## Proposed next\\n");
const reply = "Do next: an issue of " + project;
if (me === "pi") {
  say({ type: "tool_execution_start", toolName: "edit", args: { path: page, edits: [] } });
  say({ type: "turn_end", message: { content: [{ type: "text", text: reply }], usage: { cost: { total: 0.25 } } } });
} else say({ type: "result", result: reply, total_cost_usd: 0.25, is_error: false });
`;

// A Now folder with two project pages and two pages that aren't projects, and the fake agents on PATH.
function setup() {
  const home = mkdtempSync(join(tmpdir(), "ud-propose-"));
  const bin = join(home, "bin");
  const now = join(home, "now");
  mkdirSync(bin);
  mkdirSync(join(now, "beta"), { recursive: true });
  for (const h of ["pi", "claude"]) {
    writeFileSync(join(bin, h), AGENT);
    chmodSync(join(bin, h), 0o755);
  }
  writeFileSync(join(now, "alpha.md"), "---\nrepo: o/alpha\npath: ~/code/alpha\n---\n");
  writeFileSync(join(now, "beta", "beta.md"), "---\nrepo: o/beta\npath: ~/code/beta\n---\n");
  writeFileSync(join(now, "journal.md"), "No frontmatter, so not a project.\n");
  writeFileSync(join(now, "index.md"), "---\nrepo: o/index\n---\n");
  appendFileSync(join(home, "runs"), "");
  const propose = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(join(root, "bin", "unconscious"), ["propose", ...args], {
      env: {
        HOME: home,
        PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
        UD_NOW_DIR: now,
        NO_COLOR: "1",
        ...env,
      },
      encoding: "utf8",
    });
  // Each agent run so far, as [harness, ...its arguments].
  const runs = (): string[][] =>
    readFileSync(join(home, "runs"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  return { propose, runs, now };
}

test("propose with no project prints its usage and the projects, and starts no agent", () => {
  const { propose, runs } = setup();
  const r = propose([]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^Usage: unconscious propose PROJECT\|all\nProjects: alpha, beta\n$/);
  assert.deepEqual(runs(), []);
});

test("propose all runs the Magician once per project page, printing each step as it happens", () => {
  const { propose, runs, now } = setup();
  const r = propose(["all"]);
  assert.equal(r.status, 0, r.stderr);
  const prompts = runs().map((run) => run.at(-1)!);
  assert.equal(prompts.length, 2);
  assert.ok(prompts[0].includes(`the project page ${join(now, "alpha.md")}.`), prompts[0]);
  assert.ok(prompts[1].includes(`the project page ${join(now, "beta", "beta.md")}.`), prompts[1]);
  for (const run of runs()) assert.equal(run[run.indexOf("--skill") + 1], join(root, "skills", "propose"));

  const progress = r.stderr.split("\n").map((l) => l.trim());
  const at = (line: string) => progress.indexOf(line);
  assert.ok(at("alpha (1 of 2, pi)") >= 0, r.stderr);
  assert.ok(at("bash   unconscious next --root ~/code/alpha") > at("alpha (1 of 2, pi)"), r.stderr);
  assert.ok(at("beta (2 of 2, pi)") > at("bash   unconscious next --root ~/code/alpha"), r.stderr);
  assert.match(r.stderr, /✓ wrote \S+alpha\.md in \d+s, \$0\.25/);
  assert.match(
    r.stdout,
    /^Do next: an issue of alpha\nDo next: an issue of beta\n\npropose: 2 of 2 pages written in \d+s, \$0\.50\n$/,
  );
});

test("propose PROJECT runs only that project, and Claude gets the prompt first and the Now folder to edit", () => {
  const { propose, runs, now } = setup();
  const r = propose(["beta"], { UD_HARNESS: "claude" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(runs().length, 1);
  const [harness, flag, prompt, ...rest] = runs()[0];
  // --add-dir and --allowedTools take every argument after them, so a prompt after either is lost.
  assert.deepEqual([harness, flag], ["claude", "-p"]);
  assert.ok(prompt.includes(`the project page ${join(now, "beta", "beta.md")}.`), prompt);
  assert.equal(rest[rest.indexOf("--add-dir") + 1], now);
  assert.match(r.stderr, /beta \(1 of 1, claude\)\n\s+bash\s+unconscious next --root ~\/code\/beta\n/);
  assert.equal(r.stdout, "Do next: an issue of beta\n");
});

test("propose fails loudly: an unknown project, a missing Now folder, an agent that exits 1 or leaves its page alone", () => {
  const { propose, runs } = setup();
  const unknown = propose(["gamma"]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /No project page named gamma in .*\nProjects: alpha, beta\n/);
  const nowhere = propose(["alpha"], { UD_NOW_DIR: "/nonexistent" });
  assert.equal(nowhere.status, 1);
  assert.match(nowhere.stderr, /^no 🌀 Now folder; set UD_NOW_DIR\n$/);
  assert.deepEqual(runs(), []);

  const exited = propose(["all"], { FAKE_EXIT: "alpha" });
  assert.equal(exited.status, 1);
  assert.match(exited.stderr, /✗ pi exited 1, after \d+s/);
  assert.equal(runs().length, 2, "beta still runs after alpha fails");
  assert.match(exited.stdout, /propose: 1 of 2 pages written/);

  const idle = propose(["beta"], { FAKE_IDLE: "beta" });
  assert.equal(idle.status, 1);
  assert.match(idle.stderr, /✗ pi finished without changing \S+beta\.md, after \d+s, \$0\.25/);
});
