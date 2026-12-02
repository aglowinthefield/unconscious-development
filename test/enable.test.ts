import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "unconscious");

// A home with fake harness CLIs on PATH, so enable sees only the harnesses the test names.
function run(harnesses: string[]) {
  const home = mkdtempSync(join(tmpdir(), "ud-enable-"));
  const bin = join(home, "bin");
  mkdirSync(bin);
  for (const h of harnesses) {
    writeFileSync(join(bin, h), "#!/bin/sh\n");
    chmodSync(join(bin, h), 0o755);
  }
  const env = {
    HOME: home,
    PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
    NO_COLOR: "1",
  };
  const ud = (...args: string[]) => execFileSync(cli, args, { env, encoding: "utf8", stdio: "pipe" });
  const pi = () => existsSync(join(home, ".pi/agent/agents/unconscious/shadow.md"));
  const claude = () => existsSync(join(home, ".claude/agents/shadow.md"));
  return { ud, pi, claude, home };
}

test("enable installs into every harness on PATH", () => {
  const both = run(["pi", "claude"]);
  both.ud("enable");
  assert.deepEqual([both.pi(), both.claude()], [true, true]);

  const claudeOnly = run(["claude"]);
  claudeOnly.ud("enable");
  assert.deepEqual([claudeOnly.pi(), claudeOnly.claude()], [false, true]);
});

test("enable falls back to pi when no harness is on PATH, and --harness picks one", () => {
  const none = run([]);
  none.ud("enable");
  assert.deepEqual([none.pi(), none.claude()], [true, false]);

  const picked = run(["pi", "claude"]);
  picked.ud("enable", "--harness", "claude");
  assert.deepEqual([picked.pi(), picked.claude()], [false, true]);
});

test("disable removes the cast from both harnesses, and works where only one was set up", () => {
  const h = run(["pi", "claude"]);
  h.ud("enable");
  h.ud("disable");
  assert.deepEqual([h.pi(), h.claude()], [false, false]);

  const claudeOnly = run(["claude"]);
  claudeOnly.ud("enable");
  claudeOnly.ud("disable");
  assert.deepEqual([claudeOnly.pi(), claudeOnly.claude()], [false, false]);
});

test("enable and disable remove a link to a skill that no longer exists, and leave other links", () => {
  const { ud, home } = run(["claude"]);
  const skills = join(home, ".claude/skills");
  mkdirSync(skills, { recursive: true });
  const ours = join(dirname(cli), "..", "skills");
  symlinkSync(join(ours, "retired"), join(skills, "retired"));
  symlinkSync(join(home, "elsewhere"), join(skills, "someone-elses"));
  const linked = (name: string) => {
    try {
      return lstatSync(join(skills, name)).isSymbolicLink();
    } catch {
      return false;
    }
  };
  ud("enable");
  assert.deepEqual([linked("retired"), linked("someone-elses"), linked("spec")], [false, true, true]);
  symlinkSync(join(ours, "retired"), join(skills, "retired"));
  ud("disable");
  assert.deepEqual([linked("retired"), linked("someone-elses"), linked("spec")], [false, true, false]);
});

test("enable removes a role an earlier version installed, in both harnesses", () => {
  const { ud, home } = run(["pi", "claude"]);
  const piAgents = join(home, ".pi/agent/agents/unconscious");
  const claudeAgents = join(home, ".claude/agents");
  ud("enable");
  const roles = join(dirname(cli), "..", "docs", "roles");
  symlinkSync(join(roles, "sage.md"), join(piAgents, "sage.md"));
  const mark = readFileSync(join(claudeAgents, "shadow.md"), "utf8");
  writeFileSync(join(claudeAgents, "sage.md"), mark);
  writeFileSync(join(claudeAgents, "mine.md"), "---\nname: mine\n---\n");
  ud("enable");
  assert.equal(lstatExists(join(piAgents, "sage.md")), false);
  assert.deepEqual(
    [existsSync(join(claudeAgents, "sage.md")), existsSync(join(claudeAgents, "mine.md"))],
    [false, true],
  );
});

function lstatExists(p: string) {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}
