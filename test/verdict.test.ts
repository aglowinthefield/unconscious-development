import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { validate } from "../src/json-schema.ts";

const root = join(import.meta.dirname, "..");
const contract = join(root, "docs/contract");
const fixture = (name: string) => JSON.parse(readFileSync(join(contract, "fixtures", name), "utf8"));
const isVerdict = (v: unknown) => validate(join(contract, "verdict.schema.json"), v);

// Stands in for pi and claude. It tells the Shadow from the Trickster by the role it was given,
// records each run, runs FAKE_<ROLE>_DOES in its shell, and replies with FAKE_<ROLE> in a JSON block.
// FAKE_EXIT=<role> makes that role exit 3.
const AGENT = `#!/usr/bin/env node
const fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const me = path.basename(process.argv[1]), args = process.argv.slice(2);
const role = me === "claude"
  ? args[args.indexOf("--agent") + 1]
  : /You are the Trickster/.test(args[args.indexOf("--append-system-prompt") + 1]) ? "trickster" : "shadow";
const prompt = me === "claude" ? args[1] : args[args.length - 1];
fs.appendFileSync(path.join(process.env.HOME, "runs"), JSON.stringify({ me, role, prompt, cwd: process.cwd() }) + "\\n");
const does = process.env["FAKE_" + role.toUpperCase() + "_DOES"];
if (does) try { execSync(does, { stdio: "ignore" }); } catch {}
if (process.env.FAKE_EXIT === role) process.exit(3);
console.log("I read the diff.\\n\\n\\\`\\\`\\\`json\\n" + (process.env["FAKE_" + role.toUpperCase()] ?? "{}") + "\\n\\\`\\\`\\\`");
`;

const PERSONA = (ids: string[]) =>
  `---\ndomain: orders\nstatus: confirmed\n---\n\n## Scope\n\nOrders.\n\n## Invariants\n\n| Id | Rule | Sources |\n| --- | --- | --- |\n${ids.map((id) => `| ${id} | Rule ${id}. | x |`).join("\n")}\n`;

const WHO = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };

// A repo whose main has the orders Persona, pushed to a bare origin, and a card branch with one
// commit and one untracked file, as a runner's worktree has before review. The fake agents are on PATH.
function setup() {
  const home = mkdtempSync(join(tmpdir(), "ud-verdict-"));
  const bin = join(home, "bin");
  const agents = join(home, "claude-agents");
  const wt = join(home, "work");
  const remote = join(home, "origin.git");
  mkdirSync(bin);
  mkdirSync(agents);
  for (const h of ["pi", "claude"]) {
    writeFileSync(join(bin, h), AGENT);
    chmodSync(join(bin, h), 0o755);
  }
  writeFileSync(join(home, "runs"), "");
  const env = {
    HOME: home,
    PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
    NO_COLOR: "1",
    ...WHO,
  };
  const git = (...args: string[]) => execFileSync("git", args, { cwd: wt, env, encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-q", "--bare", remote], { env });
  mkdirSync(join(wt, "docs/personas"), { recursive: true });
  git("init", "-q", "-b", "main");
  writeFileSync(join(wt, "docs/personas/orders.md"), PERSONA(["I1"]));
  git("add", "-A");
  git("commit", "-qm", "main");
  git("remote", "add", "origin", remote);
  git("push", "-q", "origin", "main");
  git("checkout", "-qb", "card");
  mkdirSync(join(wt, "src"));
  writeFileSync(join(wt, "src/archive.ts"), "export const limit = 500;\n");
  git("add", "-A");
  git("commit", "-qm", "archive");
  writeFileSync(join(wt, "notes.md"), "uncommitted\n");

  const verdict = (task: object | string, extra: Record<string, string> = {}, flags?: string[]) => {
    const file = join(home, "task.json");
    writeFileSync(file, typeof task === "string" ? task : JSON.stringify(task));
    const args = flags ?? ["--worktree", wt, "--base", "main", "--task", file];
    return spawnSync(join(root, "bin/unconscious"), ["verdict", ...args], {
      env: { ...env, CLAUDE_AGENTS_DIR: agents, ...extra },
      encoding: "utf8",
    });
  };
  const runs = (): { me: string; role: string; prompt: string; cwd: string }[] =>
    readFileSync(join(home, "runs"), "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  return { home, wt, remote, agents, git, verdict, runs };
}

const task = (criteria: [id: string, afterDeploy?: boolean][], persona = true) => ({
  contract: 1,
  key: "gh-412/t1",
  title: "gh-412/t1: Add the bulk archive mutation",
  body: `${persona ? "Persona: `docs/personas/orders.md`. Read it first.\n\n" : ""}## Task\n\nAdd it.\n`,
  after: [],
  criteria: criteria.map(([id, afterDeploy = false]) => ({ id, text: `Criterion ${id}.`, afterDeploy })),
});

const byId = (cs: { id: string }[]) => [...cs].sort((a, b) => a.id.localeCompare(b.id));

test("the Verdict matches each valid contract fixture the Shadow's judgements make", () => {
  for (const name of ["approve", "request-changes", "needs-run"]) {
    const fx = fixture(`verdict.valid.${name}.json`);
    const s = setup();
    writeFileSync(join(s.agents, "shadow.md"), "---\nname: shadow\n---\n"); // Claude Code with no Trickster
    const acs = fx.criteria.filter((c: any) => !c.id.includes("/"));
    const t = task(
      acs.map((c: any) => [c.id, c.verdict === "after-deploy"]),
      fx.criteria.some((c: any) => c.id.includes("/")),
    );
    const judged = fx.criteria.filter((c: any) => c.verdict !== "after-deploy");
    const r = s.verdict(t, {
      UD_HARNESS: "claude",
      FAKE_SHADOW: JSON.stringify({ criteria: judged, findings: fx.findings }),
    });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(isVerdict(out), [], name);
    assert.equal(out.verdict, fx.verdict, name);
    assert.deepEqual(byId(out.criteria), byId(fx.criteria), name);
    assert.deepEqual(out.findings, fx.findings, name);
    assert.deepEqual(
      s.runs().map((x) => x.role),
      ["shadow"],
      name,
    );
  }
});

test("the Shadow reviews the working tree against the base, with the Persona as it is at the base", () => {
  const s = setup();
  writeFileSync(join(s.wt, "docs/personas/orders.md"), PERSONA(["I1", "I2"])); // the card's own change
  const status = s.git("status", "--porcelain");
  const r = s.verdict(task([["AC2"], ["AC3", true]]), {
    FAKE_SHADOW: JSON.stringify({
      criteria: [
        { id: "AC2", verdict: "met", evidence: "src/archive.ts:1 sets the limit to 500." },
        { id: "orders/I1", verdict: "met", evidence: "src/archive.ts:1 writes nothing." },
      ],
      findings: [
        {
          severity: "minor",
          category: "testing",
          title: "No test",
          why: "x",
          fix: "y",
          path: "src/archive.ts",
          line: null,
        },
      ],
    }),
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(isVerdict(out), []);
  assert.equal(out.verdict, "approve");
  assert.equal(out.reason, "Every criterion checked holds. AC3 waits for production.");
  assert.deepEqual(
    out.criteria.map((c: any) => [c.id, c.verdict]),
    [
      ["AC2", "met"],
      ["AC3", "after-deploy"],
      ["orders/I1", "met"],
    ],
  );
  assert.equal(out.findings[0].line, undefined);
  const [run] = s.runs();
  assert.equal(run.cwd, s.wt);
  const base = s.git("rev-parse", "main");
  assert.match(run.prompt, new RegExp(`git diff ${base}`));
  for (const f of ["src/archive.ts", "notes.md", "docs/personas/orders.md"])
    assert.match(run.prompt, new RegExp(`- ${f}`));
  assert.match(run.prompt, /- AC2: Criterion AC2\./);
  assert.doesNotMatch(run.prompt, /- AC3:/);
  assert.match(run.prompt, /Rule I1\./);
  assert.doesNotMatch(run.prompt, /Rule I2\./);
  assert.equal(s.git("status", "--porcelain"), status);
});

test("a Trickster runs what the Shadow marked needs-run, and its result decides the criterion", () => {
  const needsRun = { id: "AC1", verdict: "needs-run", evidence: "Seed 50 orders, archive 30, count the rows." };
  const cases: [result: string, verdict: string, overall: string][] = [
    ["pass", "met", "approve"],
    ["fail", "unmet", "request_changes"],
    ["blocked", "needs-run", "needs_human"],
  ];
  for (const [result, verdict, overall] of cases) {
    const s = setup();
    const r = s.verdict(task([["AC1"]], false), {
      FAKE_SHADOW: JSON.stringify({ criteria: [needsRun], findings: [] }),
      FAKE_TRICKSTER: JSON.stringify({ results: [{ id: "AC1", result, evidence: "npm test: 20 rows remain" }] }),
    });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(isVerdict(out), [], result);
    assert.equal(out.verdict, overall, result);
    assert.equal(out.criteria[0].verdict, verdict, result);
    assert.match(out.criteria[0].evidence, /npm test: 20 rows remain/, result);
    const [shadow, trickster] = s.runs();
    assert.equal(shadow.role, "shadow");
    assert.equal(trickster.role, "trickster");
    assert.equal(trickster.cwd, s.wt);
    assert.match(trickster.prompt, /AC1: Criterion AC1\.\n {2}The Shadow says to run: Seed 50 orders/);
  }
});

test("without a Trickster in the harness, needs-run criteria stay and the verdict is needs_human", () => {
  const s = setup();
  writeFileSync(join(s.agents, "shadow.md"), "x");
  const r = s.verdict(task([["AC1"], ["AC2"]], false), {
    UD_HARNESS: "claude",
    FAKE_SHADOW: JSON.stringify({
      criteria: [
        { id: "AC1", verdict: "needs-run", evidence: "Run it." },
        { id: "AC2", verdict: "unmet", evidence: "src/archive.ts:1 is 500, not 50." },
      ],
      findings: [],
    }),
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(isVerdict(out), []);
  assert.equal(out.verdict, "needs_human");
  assert.equal(out.reason, "AC1 needs a run, and this harness has no Trickster to run it. Unmet: AC2.");
  assert.match(r.stderr, /no trickster agent/);
});

test("the agents can't push, and an edit, commit or new file they leave means no Verdict", () => {
  const ok = JSON.stringify({ criteria: [{ id: "AC1", verdict: "met", evidence: "src/archive.ts:1." }], findings: [] });
  const pushed = setup();
  const r = pushed.verdict(task([["AC1"]], false), {
    FAKE_SHADOW: ok,
    FAKE_SHADOW_DOES: "git push origin HEAD:refs/heads/pushed",
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    execFileSync("git", ["--git-dir", pushed.remote, "branch", "--list", "pushed"], { encoding: "utf8" }),
    "",
  );

  const run = JSON.stringify({ criteria: [{ id: "AC1", verdict: "needs-run", evidence: "Run it." }], findings: [] });
  const cases: [env: Record<string, string>, error: RegExp][] = [
    [{ FAKE_SHADOW: ok, FAKE_SHADOW_DOES: "echo more >> src/archive.ts" }, /the Shadow changed src\/archive\.ts in /],
    [
      { FAKE_SHADOW: ok, FAKE_SHADOW_DOES: "git commit -qam sneaky --allow-empty" },
      /the Shadow moved HEAD from \w{7} to \w{7}/,
    ],
    [
      { FAKE_SHADOW: ok, FAKE_SHADOW_DOES: "git checkout -qb other" },
      /the Shadow switched from refs\/heads\/card to refs\/heads\/other/,
    ],
    [
      { FAKE_SHADOW: run, FAKE_TRICKSTER: "{}", FAKE_TRICKSTER_DOES: "touch scratch.txt" },
      /the Trickster changed scratch\.txt/,
    ],
  ];
  for (const [env, error] of cases) {
    const s = setup();
    const r = s.verdict(task([["AC1"]], false), env);
    assert.equal(r.status, 1, r.stdout);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, error);
  }
});

test("anything short of a valid Verdict exits non-zero with the reason on stderr and nothing on stdout", () => {
  const met = (id: string) => ({ id, verdict: "met", evidence: `${id} holds at src/archive.ts:1.` });
  const s = setup();
  const t = task([["AC1"], ["AC2"]], false);
  const cases: [task: object | string, env: Record<string, string>, error: RegExp, flags?: string[]][] = [
    [
      JSON.stringify(fixture("task.invalid.no-criteria.json")),
      {},
      /isn't a contract Task:\n {2}\/criteria has fewer than 1 items/,
    ],
    ["{", {}, /can't read the Task/],
    [t, {}, /verdict needs --worktree PATH, --base REF and --task FILE/, ["--worktree", s.wt]],
    [t, {}, /nope isn't a commit/, ["--worktree", s.wt, "--base", "nope", "--task", join(s.home, "task.json")]],
    [t, { FAKE_SHADOW: JSON.stringify({ criteria: [met("AC1")] }) }, /no verdict for AC2/],
    [t, { FAKE_SHADOW: JSON.stringify({ criteria: [met("AC1"), met("AC2"), met("AC9")] }) }, /a verdict for "AC9"/],
    [
      t,
      { FAKE_SHADOW: JSON.stringify({ criteria: [met("AC1"), { ...met("AC2"), verdict: "after-deploy" }] }) },
      /AC2 is "after-deploy"/,
    ],
    [
      t,
      { FAKE_SHADOW: JSON.stringify({ criteria: [met("AC1"), { ...met("AC2"), evidence: "" }] }) },
      /doesn't make a valid Verdict:\n {2}\/criteria\/1: met, unmet and needs-run carry evidence/,
    ],
    [t, { FAKE_SHADOW: "not json" }, /the Shadow's reply has no JSON block/],
    [t, { FAKE_EXIT: "shadow" }, /the Shadow \(pi\) exited 3/],
    [t, { UD_HARNESS: "claude" }, /Claude Code has no shadow agent; run unconscious enable --harness claude/],
  ];
  for (const [given, env, error, flags] of cases) {
    const r = s.verdict(given, env, flags);
    assert.notEqual(r.status, 0, String(error));
    assert.equal(r.stdout, "", String(error));
    assert.match(r.stderr, error);
  }
  assert.equal(s.runs().length, 6); // only the cases that got as far as the Shadow ran it
});

test("a worktree with nothing to review gets no Verdict", () => {
  const s = setup();
  s.git("checkout", "-q", "main");
  s.git("clean", "-qfd");
  const r = s.verdict(task([["AC1"]], false));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /nothing in .* differs from main/);
  assert.equal(s.runs().length, 0);
});
