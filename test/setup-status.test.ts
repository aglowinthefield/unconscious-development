import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatStatus, setupStatus } from "../src/setup-status.ts";

const udRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function withHome(fn: (home: string) => void) {
  const home = mkdtempSync(join(tmpdir(), "ud-status-"));
  const saved = { ...process.env };
  for (const k of [
    "PI_AGENTS_DIR",
    "UD_SKILLS_DIR",
    "PI_SETTINGS",
    "BILI_CONFIG",
    "CLAUDE_AGENTS_DIR",
    "CLAUDE_SKILLS_DIR",
    "PI_PROMPTS_DIR",
    "XDG_CONFIG_HOME",
  ])
    delete process.env[k];
  process.env.HOME = home;
  process.env.NO_COLOR = "1";
  try {
    fn(home);
  } finally {
    process.env = saved;
  }
}

test("status says nothing is on in a fresh home, and how to turn it on", () =>
  withHome(() => {
    const s = setupStatus(udRoot);
    assert.deepEqual([s.pi.roles, s.pi.skills, s.claude.roles], [[], [], []]);
    assert.ok(s.jobs.every((j) => !j.on));
    const text = formatStatus(s);
    for (const hint of ["unconscious enable", "unconscious enable --harness claude", "unconscious schedule tasks"])
      assert.ok(text.includes(`→ ${hint}\n`) || text.endsWith(`→ ${hint}`), hint);
  }));

test("status reads what enable and schedule wrote", () =>
  withHome((home) => {
    mkdirSync(join(home, ".pi/agent/agents/unconscious"), { recursive: true });
    symlinkSync(join(udRoot, "docs/roles/ruler.md"), join(home, ".pi/agent/agents/unconscious/ruler.md"));
    mkdirSync(join(home, ".agents/skills"), { recursive: true });
    symlinkSync(join(udRoot, "skills/spec"), join(home, ".agents/skills/spec"));
    symlinkSync("/elsewhere/ud/skills/persona", join(home, ".agents/skills/persona"));
    writeFileSync(
      join(home, ".pi/agent/settings.json"),
      JSON.stringify({ packages: ["npm:pi-subagents"], subagents: { disableBuiltins: true } }),
    );
    mkdirSync(join(home, ".config/systemd/user"), { recursive: true });
    writeFileSync(
      join(home, ".config/systemd/user/unconscious-sync-tasks.timer"),
      "[Timer]\nOnBootSec=2min\nOnUnitActiveSec=60\n",
    );
    // left by an older `schedule tasks`; no longer a job
    writeFileSync(join(home, ".config/systemd/user/unconscious-questions.timer"), "[Timer]\nOnUnitActiveSec=120\n");
    const s = setupStatus(udRoot);
    assert.deepEqual(s.pi.roles, ["ruler"]);
    assert.deepEqual(s.pi.skills.sort(), ["persona", "spec"]);
    assert.equal(s.pi.from, "/elsewhere/ud");
    assert.ok(s.pi.installed && s.pi.builtinsHidden && !s.pi.acpOff);
    assert.deepEqual(
      s.jobs.map((j) => [j.name, j.on, j.when]),
      [["sync-tasks", true, "every 1 minute"]],
    );
    assert.match(formatStatus(s), /✗ acp_delegate off/);
  }));
