import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Stands in for pi and claude. It records its arguments, prints the JSON stream that harness
// prints for the tool calls a Magician makes, and edits the page its prompt names.
// FAKE_EXIT=<project> makes that project's run exit 1, and FAKE_IDLE=<project> makes it finish
// without touching the page.
const AGENT = `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const me = path.basename(process.argv[1]), args = process.argv.slice(2);
fs.appendFileSync(path.join(process.env.HOME, "runs"), JSON.stringify([me, ...args]) + "\\n");
const page = /project page (.*\\.md)\\. Today/.exec(args.join(" "))[1];
const project = path.basename(page, ".md");
const say = (o) => console.log(JSON.stringify(o));
const repo = "~/code/" + project;
const call = (tool, args) =>
  me === "pi"
    ? say({ type: "tool_execution_start", toolName: tool, args })
    : say({ type: "assistant", message: { content: [{ type: "tool_use", name: tool, input: args }] } });
call(me === "pi" ? "read" : "Read", { [me === "pi" ? "path" : "file_path"]: page });
call("bash", { command: "cd " + repo + " && unconscious next --root . --repo o/" + project });
if (process.env.FAKE_EXIT === project) process.exit(1);
call("bash", { command: "gh issue list -R o/" + project + " --limit 100; gh pr list -R o/" + project + " --state merged" });
call("bash", { command: "sed -n 1,40p " + repo + "/src/main.ts" });
call("bash", { command: "ls " + repo + "/src" });
call("bash", { command: "gh issue view 7 -R o/" + project });
call(me === "pi" ? "read" : "Read", { [me === "pi" ? "path" : "file_path"]: repo + "/docs/personas/billing.md" });
if (process.env.FAKE_IDLE !== project) fs.appendFileSync(page, "\\n## Proposed next\\n");
const reply = "Do next: an issue of " + project;
if (me === "pi") {
  call("edit", { path: page, edits: [] });
  say({ type: "turn_end", message: { content: [{ type: "text", text: reply }], usage: { cost: { total: 0.25 } } } });
} else {
  call("Edit", { file_path: page, old_string: "see docs/specs", new_string: "## Proposed next" });
  say({ type: "result", result: reply, total_cost_usd: 0.25, is_error: false });
}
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
  const cli = join(root, "bin", "unconscious");
  const environment = (env: Record<string, string>) => ({
    HOME: home,
    PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
    UD_NOW_DIR: now,
    NO_COLOR: "1",
    ...env,
  });
  const propose = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(cli, ["propose", ...args], { env: environment(env), encoding: "utf8" });
  // The same on a terminal: `script` gives it a pty, and returns everything the terminal was sent.
  const onTerminal = (project: string) =>
    spawnSync("script", ["-qec", `'${cli}' propose ${project}`, "/dev/null"], {
      env: environment({ TERM: "xterm" }),
      encoding: "utf8",
    });
  // Each agent run so far, as [harness, ...its arguments].
  const runs = (): string[][] =>
    readFileSync(join(home, "runs"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  return { propose, onTerminal, runs, now };
}

// The stages the fake agent's tool calls reach, as propose prints them: each once, in the skill's
// words, with nothing of the commands themselves.
const STAGES = [
  "  Reading the page",
  "  Checking what's waiting and stuck",
  "  Reading open issues",
  "  Checking what merged",
  "  Reading Personas",
  "  Writing Proposed next",
];
const untimed = (s: string) => s.replace(/ in \d+s,/g, " in Ns,");

// Checks propose's progress: the expected lines in order, plus the asides. The fake agent's two looks
// at the code fit no stage, so each page shows two asides in their place, right after "Checking what
// merged". An aside is drawn at random, says nothing of the command, and isn't repeated in a run.
function assertProgress(stderr: string, expected: string[], pages: number) {
  const lines = untimed(stderr).split("\n");
  const asides = lines.filter((l) => !expected.includes(l));
  assert.equal(lines.filter((l) => expected.includes(l)).join("\n"), expected.join("\n"));
  assert.equal(asides.length, 2 * pages, stderr);
  assert.equal(new Set(asides).size, asides.length, stderr);
  for (const a of asides) assert.match(a, /^  [A-Z][a-z]+ing [A-Za-z ]+$/, stderr);
  lines.forEach((l, i) => {
    if (l === "  Checking what merged") assert.deepEqual(lines.slice(i + 1, i + 3), asides.splice(0, 2), stderr);
  });
}

test("propose with no project prints its usage and the projects, and starts no agent", () => {
  const { propose, runs } = setup();
  const r = propose([]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^Usage: unconscious propose PROJECT\|all\nProjects: alpha, beta\n$/);
  assert.deepEqual(runs(), []);
});

test("propose all runs the Magician once per project page, printing each stage it reaches and an aside for anything else", () => {
  const { propose, runs, now } = setup();
  const r = propose(["all"]);
  assert.equal(r.status, 0, r.stderr);
  const prompts = runs().map((run) => run.at(-1)!);
  assert.equal(prompts.length, 2);
  assert.ok(prompts[0].includes(`the project page ${join(now, "alpha.md")}.`), prompts[0]);
  assert.ok(prompts[1].includes(`the project page ${join(now, "beta", "beta.md")}.`), prompts[1]);
  for (const run of runs()) assert.equal(run[run.indexOf("--skill") + 1], join(root, "skills", "propose"));

  const expected = [
    "alpha (1 of 2, pi)",
    ...STAGES,
    `  ✓ wrote ${join(now, "alpha.md")} in Ns, $0.25`,
    "",
    "beta (2 of 2, pi)",
    ...STAGES,
    `  ✓ wrote ${join(now, "beta", "beta.md")} in Ns, $0.25`,
    "",
  ];
  assertProgress(r.stderr, expected, 2);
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
  const expected = ["beta (1 of 1, claude)", ...STAGES, `  ✓ wrote ${join(now, "beta", "beta.md")} in Ns, $0.25`, ""];
  assertProgress(r.stderr, expected, 1);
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

// What a terminal shows once it has been sent `raw`: on each row, whatever was written after the row
// was last wiped.
const screen = (raw: string) =>
  raw.split("\n").map((row) =>
    row
      .replace(/\r$/, "")
      .split("\r")
      .pop()!
      .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""),
  );
const hasPty = process.platform === "linux" && spawnSync("script", ["-qec", "true", "/dev/null"]).status === 0;

test("on a terminal the newest line turns a moon by the clock, then settles with a mark", { skip: !hasPty }, () => {
  const { onTerminal, now } = setup();
  const r = onTerminal("alpha");
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /  [◐◓◑◒] Summoning the Magician  \d:\d\d/);
  assert.match(r.stdout, /  [◐◓◑◒] Reading the page  \d:\d\d/);
  assert.deepEqual(
    screen(untimed(r.stdout)).map((row) => row.replace(/^  ☾ [A-Z][a-z]+ing [A-Za-z ]+$/, "  ☾ an aside")),
    [
      "alpha (1 of 1, pi)",
      "  ✓ Reading the page",
      "  ✓ Checking what's waiting and stuck",
      "  ✓ Reading open issues",
      "  ✓ Checking what merged",
      "  ☾ an aside",
      "  ☾ an aside",
      "  ✓ Reading Personas",
      "  ✓ Writing Proposed next",
      `  ✓ wrote ${join(now, "alpha.md")} in Ns, $0.25`,
      "Do next: an issue of alpha",
      "",
    ],
  );
  const cursor = (code: string) => r.stdout.lastIndexOf(`\x1b[?25${code}`);
  assert.ok(
    cursor("l") >= 0 && cursor("h") > cursor("l"),
    "the cursor is hidden while the moon turns, and shown again",
  );
});
