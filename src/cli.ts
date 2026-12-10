import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import { parseArgs } from "node:util";
import {
  checkFiles,
  checkIssueBody,
  errorsIn,
  findPlanForIssue,
  isPlan,
  planPathFor,
  readPlan,
  readSpec,
  scopeTaskShape,
  specFiles,
  specPathFor,
  type Problem,
} from "./spec.ts";
import { taskFromIssue, tasksFromPlan } from "./tasks.ts";
import { githubTracker, LABELS, repoFromRemote } from "./tracker/github.ts";
import { STATES, stateOf, type Change, type Issue, type Tracker } from "./tracker/tracker.ts";
import { topiaryBoards, topiaryCardIds, topiaryRunner, topiaryTaskLines } from "./runner/topiary.ts";
import { sessionRunner } from "./runner/session.ts";
import type { Runner, TaskInput } from "./runner/runner.ts";
import { gather, mainLine, nowDir, projectPages, renderOwned } from "./status.ts";
import { piInterpreter } from "./interpret.ts";
import { pollChangeRequest, pollQuestions, type PollOptions } from "./questions.ts";
import { postCheckResult } from "./check-comment.ts";
import { domainProblem, init } from "./init.ts";
import { ask, Cancelled, doneAsking } from "./prompt.ts";
import { c, no, yes } from "./style.ts";
import { handedOutChanges, refersTo, taskIdsIn, taskMerged } from "./task-merged.ts";
import { commandFor, help } from "./help.ts";
import { projectNames, propose } from "./propose.ts";
import { formatStatus, setupStatus } from "./setup-status.ts";
import { reviewVerdict } from "./verdict.ts";

class Refusal extends Error {}

function report(problems: Problem[]) {
  for (const p of problems) {
    const where = p.line ? `${p.file}:${p.line}` : p.file;
    console.error(`${where}: ${p.warning ? "warning: " : ""}${p.message}`);
    if (process.env.GITHUB_ACTIONS)
      console.log(
        `::${p.warning ? "warning" : "error"} file=${p.file}${p.line ? `,line=${p.line}` : ""}::${p.message.replace(/\n/g, " ")}`,
      );
  }
}

const onPath = (cmd: string) => {
  try {
    execFileSync("sh", ["-c", `command -v ${cmd}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// The Topiary CLI: TOPIARY_CLI, else `topiary` on the path.
function topiaryCli(): string | undefined {
  const set = process.env.TOPIARY_CLI;
  if (set) return set;
  if (onPath("topiary")) return "topiary";
  return undefined;
}

function pickRunner(name: string | undefined, root: string, board?: string): Runner {
  const cli = topiaryCli();
  const chosen = name ?? (cli ? "topiary" : "session");
  if (chosen === "topiary") return topiaryRunner({ cwd: root, board, cli: cli ?? "topiary" });
  if (chosen === "session") return sessionRunner();
  throw new Refusal(`unknown runner "${chosen}"; use topiary or session`);
}

// `started` says the plan's tasks already have cards or PRs. The task-shape rules judge a plan
// being split, so a plan split before they existed keeps its tasks and gets them as warnings.
function specToTasks(
  root: string,
  tracker: Tracker,
  issue: Issue,
  runner: Runner,
  dryRun: boolean,
  started = false,
): TaskInput[] {
  const problems: string[] = [];
  const state = stateOf(issue);
  if (!issue.open) problems.push(`#${issue.number} is closed`);
  if (state !== "ready-for-agent")
    problems.push(`#${issue.number} is ${state ? LABELS[state] : "unlabelled"}, not ${LABELS["ready-for-agent"]}`);
  // Approval may have only added the label; drop the state it left behind.
  else if (!dryRun && issue.labels.some((l) => l !== state && (STATES as readonly string[]).includes(l)))
    tracker.setState(issue, state);

  let tasks: TaskInput[];
  const plan = findPlanForIssue(root, issue);
  if (plan) {
    const spec = readSpec(specPathFor(plan));
    if (spec.status !== "approved")
      problems.push(`${spec.path.slice(root.length + 1)} is ${spec.status}, not approved`);
    const checked = checkFiles(root, [specPathFor(plan), plan]);
    const found = started ? scopeTaskShape(checked, null) : checked;
    report(found);
    if (errorsIn(found).length) problems.push("the spec or plan fails check-spec");
    const built = tasksFromPlan(root, plan, issue);
    if (built.skipped.length) console.error(`already done in the plan, skipped: ${built.skipped.join(", ")}`);
    tasks = built.tasks;
  } else {
    const found = checkIssueBody(`#${issue.number}`, issue.body);
    if (found.length) {
      report(found);
      problems.push("the issue's criteria fail check-spec");
    }
    tasks = [taskFromIssue(issue)];
  }

  if (problems.length && !dryRun) throw new Refusal(`spec-to-tasks refused: ${problems.join("; ")}`);
  for (const p of problems) console.error(`would refuse: ${p}`);
  if (dryRun) {
    const preview = sessionRunner();
    tasks.forEach((t) => preview.createTask(t, new Map()));
    return tasks;
  }
  const ids = new Map<string, string>();
  for (const t of tasks) {
    ids.set(t.key, runner.createTask(t, ids));
  }
  return tasks;
}

// How many merges back on-merge looks for an approved spec whose issue was never flipped.
const LOOKBACK_MERGES = 50;

// After a merge to main: every approved spec the merge touched flips its plan's issue to
// ready-for-agent and gets its tasks. A run can miss its range: a workflow concurrency group keeps
// one waiting run and cancels the one before it, so a merge-queue batch of three loses the middle
// push. So each run also takes approved specs from the last LOOKBACK_MERGES merges whose issue
// has no state yet; an issue that has one was flipped by an earlier run and is left alone.
export function onMerge(root: string, tracker: Tracker, runner: Runner, base: string, head: string) {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter((f) => f.endsWith(".md"));
  const approved = (files: string[]) =>
    [...new Set(files.map((f) => (isPlan(f) ? specPathFor(f) : f)))]
      .map((f) => join(root, f))
      .filter((p) => existsSync(p) && readSpec(p).status === "approved");
  const inRange = approved(git("diff", "--name-only", `${base}..${head}`, "--", "docs/specs"));
  const recent = approved(
    git("log", "--first-parent", `-n${LOOKBACK_MERGES}`, "--name-only", "--format=", head, "--", "docs/specs"),
  ).filter((p) => !inRange.includes(p));
  const specs = [...inRange, ...recent];
  if (!specs.length) return console.log("no approved spec changed; nothing to flip");
  for (const specPath of specs) {
    const earlier = recent.includes(specPath);
    const planPath = planPathFor(specPath);
    if (!existsSync(planPath)) {
      if (!earlier) console.error(`${specPath}: approved with no plan; skipped`);
      continue;
    }
    const issueRef = errorsIn(checkFiles(root, [planPath])).length ? null : readPlan(planPath).issue;
    if (!issueRef) {
      if (!earlier) console.error(`${planPath}: fails check-spec; skipped`);
      continue;
    }
    const issue = tracker.getIssue(issueRef);
    const rel = specPath.slice(root.length + 1);
    if (earlier && (!issue.open || ![null, "needs-spec"].includes(stateOf(issue)))) continue;
    if (!issue.open || stateOf(issue) === "verifying") {
      console.log(`#${issue.number} is already ${issue.open ? LABELS.verifying : "closed"}; not flipping`);
      continue;
    }
    // An issue already ready-for-agent may be from an earlier run that failed partway through
    // creating tasks. Creating them again is safe, since a runner keys each task, so finish it.
    if (stateOf(issue) === "ready-for-agent")
      console.log(`#${issue.number} is already ${LABELS["ready-for-agent"]}; creating any missing tasks`);
    else {
      tracker.setState(issue, "ready-for-agent");
      tracker.comment(issue, `Spec approved: \`${rel}\`. Creating its tasks.`);
      console.log(`#${issue.number} → ${LABELS["ready-for-agent"]} (${rel})`);
    }
    specToTasks(root, tracker, issue, runner, false);
  }
}

// The Topiary host's half of on-merge. CI runners can't reach Topiary, so on-merge there flips the
// issue to ud:build and prints its tasks; this turns every open ud:build issue's tasks into cards.
// `cards` holds the board's keyed cards. A task that has one keeps it, and Topiary orders the cards
// it waits on. A task with no card that a PR already names (built in a session or by hand) gets none. A task waiting on one with an open PR and no card waits for
// a later run, after that PR merges. So a rerun creates only what's missing, and an issue gets one
// comment per run that created any. Returns the failures.
export function syncProject(
  root: string,
  tracker: Tracker,
  runner: Runner,
  cards: Map<string, string>,
  dryRun = false,
): number {
  const BUILT = "(built)";
  const IN_FLIGHT = "(in flight)";
  let failed = 0;
  for (const issue of tracker.openIssues("ready-for-agent")) {
    const created: string[] = [];
    try {
      const prs = (changes: Change[]) => changes.filter((c) => refersTo(`${c.title}\n${c.body}`, issue));
      const named = (changes: Change[]) =>
        new Set(changes.flatMap((c) => taskIdsIn(`${c.title}\n${c.body}`, issue.number)));
      const open = prs(tracker.openChangesFor(issue));
      const merged = prs(tracker.mergedChangesFor(issue));
      // A trivial issue's one task is any PR that refers to it, as task-merged counts it.
      if (!findPlanForIssue(root, issue) && (open.length || merged.length)) continue;
      const [built, inFlight] = [named(merged), named(open)];
      const started =
        built.size > 0 || inFlight.size > 0 || [...cards.keys()].some((k) => k.startsWith(`gh-${issue.number}/`));
      const once: Runner = {
        ...runner,
        createTask(task, ids) {
          const have = cards.get(task.key);
          if (have) return have;
          const id = task.key.slice(task.key.indexOf("/") + 1);
          if (built.has(id)) return BUILT;
          if (inFlight.has(id) || task.after.some((k) => ids.get(k) === IN_FLIGHT)) return IN_FLIGHT;
          const card = runner.createTask({ ...task, after: task.after.filter((k) => ids.get(k) !== BUILT) }, ids);
          cards.set(task.key, card);
          created.push(`\`${task.key}\` (card ${card.slice(0, 8)})`);
          return card;
        },
      };
      specToTasks(root, tracker, issue, once, false, started);
    } catch (e: any) {
      console.error(`#${issue.number}: ${String(e.stderr || e.message).split("\n")[0]}`);
      failed++;
    }
    if (!created.length || dryRun) continue;
    try {
      tracker.comment(issue, `Topiary cards created: ${created.join(", ")}.`);
    } catch (e: any) {
      console.error(`#${issue.number}: comment not posted: ${String(e.stderr || e.message).split("\n")[0]}`);
    }
  }
  return failed;
}

// The checkout's docs/specs and docs/personas at origin/main, in a temporary folder the caller
// removes, so a stale or dirty working tree never decides which tasks exist. Empty when main has
// neither, which still serves a trivial-tier issue.
function specsAtMain(checkout: string): string {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: checkout, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 });
  git("fetch", "-q", "origin", "main");
  const paths = ["docs/specs", "docs/personas"].filter((p) => git("ls-tree", "origin/main", p).length);
  const dir = mkdtempSync(join(tmpdir(), "ud-sync-"));
  try {
    if (paths.length) execFileSync("tar", ["-x", "-C", dir], { input: git("archive", "origin/main", ...paths) });
    return dir;
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

async function main(argv: string[]): Promise<number> {
  const [given, ...rest] = argv;
  if (!given || given === "help" || given === "-h" || given === "--help") return help(rest);
  const command = commandFor(given)?.name ?? given;
  if (command !== given) console.error(`unconscious ${given} is now unconscious ${command}; run that instead.`);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      root: { type: "string" },
      repo: { type: "string" },
      issue: { type: "string" },
      runner: { type: "string" },
      board: { type: "string" },
      "dry-run": { type: "boolean" },
      triage: { type: "boolean" },
      base: { type: "string" },
      head: { type: "string" },
      dir: { type: "string" },
      help: { type: "boolean", short: "h" },
      pr: { type: "string" },
      domain: { type: "string" },
      branch: { type: "string" },
      yes: { type: "boolean", short: "y" },
      "via-pr": { type: "boolean" },
      sweep: { type: "boolean" },
      title: { type: "string" },
      "body-tail": { type: "string" },
      worktree: { type: "string" },
      task: { type: "string" },
    },
  });
  if (values.help) return help([command]);
  const root = resolve(values.root ?? process.cwd());
  const tracker = () => githubTracker(values.repo ?? repoFromRemote(root));

  if (command === "doctor") {
    console.log(formatStatus(setupStatus(resolve(import.meta.dirname, ".."))));
    return 0;
  }
  if (command === "init") {
    const git = (args: string[], cwd: string) =>
      execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    let top: string;
    try {
      top = git(["rev-parse", "--show-toplevel"], root);
    } catch {
      throw new Refusal(`${root} isn't a git repo; run init from your project's repo`);
    }
    const udRoot = resolve(import.meta.dirname, "..");
    if (top === udRoot) throw new Refusal("run init from your project's repo, not from Unconscious Development itself");
    const udSha = git(["rev-parse", "HEAD"], udRoot);
    let owner: string | undefined;
    try {
      owner = git(["config", "user.name"], top) || undefined;
    } catch {}
    let domain = values.domain;
    const dryRun = Boolean(values["dry-run"]);
    // On a terminal with no --domain, ask for what the flags would have said, then confirm.
    const interactive = !values.domain && !values.yes && Boolean(process.stdin.isTTY && process.stdout.isTTY);
    if (interactive) {
      console.log(`Setting up ${c.bold(top)} for Unconscious Development.\n`);
      const personas = existsSync(join(top, "docs/personas"))
        ? readdirSync(join(top, "docs/personas"))
            .filter((f) => f.endsWith(".md"))
            .map((f) => f.slice(0, -3))
        : [];
      if (personas.length) console.log(c.dim(`Domains with a Persona already: ${personas.join(", ")}`));
      console.log(c.dim("A domain is an area of the code with its own rules, like billing. Each spec belongs to one."));
      for (;;) {
        domain = (await ask(`First domain ${c.dim("(blank to skip)")}: `)).trim() || undefined;
        const problem = domain && domainProblem(domain);
        if (!problem) break;
        console.log(no(problem));
      }
      if (domain) owner = (await ask(`Its owner ${c.dim(`(${owner ?? "you"})`)}: `)).trim() || owner;
    }
    const run = (dry: boolean) => {
      try {
        return init(top, { udRoot, udSha, domain, owner, dryRun: dry });
      } catch (e: any) {
        throw new Refusal(e.message);
      }
    };
    let r = run(interactive || dryRun);
    if (interactive) {
      console.log("");
      for (const f of r.created) console.log(`  ${c.ok("+")} ${f}`);
      for (const f of r.kept) console.log(`  ${c.dim(`= ${f} (exists, left alone)`)}`);
      if (!r.created.length) console.log("\nNothing to create.");
      else if (dryRun) console.log(c.dim("\n--dry-run: nothing written."));
      else if (
        /^n/i.test(
          (
            await ask(`\nCreate ${r.created.length} file${r.created.length === 1 ? "" : "s"}? ${c.dim("[Y/n]")} `)
          ).trim(),
        )
      ) {
        console.log("Nothing written.");
        return 1;
      } else {
        r = run(false);
        console.log(yes(`created ${r.created.length} file${r.created.length === 1 ? "" : "s"}`));
      }
    } else {
      const verb = dryRun ? "would create" : "created";
      for (const f of r.created) console.log(`${verb} ${f}`);
      for (const f of r.kept) console.log(`exists, left alone: ${f}`);
    }
    try {
      if (!git(["branch", "-r", "--contains", udSha], udRoot))
        console.log(
          `\nwarning: the workflow pins ${udSha.slice(0, 7)}, which isn't pushed; CI can't fetch it until it is`,
        );
    } catch {}
    console.log(`\n${c.head("Next")}`);
    r.next.forEach((n, i) => console.log(`${i + 1}. ${n}`));
    return 0;
  }
  if (command === "task-merged") {
    if (!values.pr && !values.head && !values.sweep)
      throw new Refusal("task-merged needs --pr N, --head SHA for the PRs a push merged, or --sweep");
    const t = tracker();
    const changes = values.pr
      ? [t.getChange(values.pr)]
      : values.sweep
        ? handedOutChanges(t)
        : t.mergedChangesIn(values.base ?? "", values.head!);
    if (!values.pr)
      console.log(
        `${values.sweep ? "Task PRs of handed-out issues" : "PRs merged in this push"}: ${changes.map((c) => `#${c.number}`).join(", ") || "none"}`,
      );
    taskMerged(root, t, changes, {
      // CI can't reach Topiary, so there only PRs count; on its host, so do the tasks it merged.
      runner: topiaryCli() ? pickRunner(values.runner, root, values.board) : undefined,
      sweep: Boolean(values.sweep),
      branch: values.branch,
      viaPr: Boolean(values["via-pr"]),
      title: values.title,
      tail: values["body-tail"] ? readFileSync(resolve(values["body-tail"]), "utf8") : undefined,
      dryRun: Boolean(values["dry-run"]),
    });
    return 0;
  }
  if (command === "check-spec") {
    if (values.issue) {
      const issue = tracker().getIssue(values.issue);
      const problems = checkIssueBody(`#${issue.number}`, issue.body);
      report(problems);
      return problems.length ? 1 : 0;
    }
    const files = positionals.length
      ? positionals.map((f) => resolve(f)).filter((f) => f.endsWith(".md"))
      : specFiles(root);
    // A PR is held to the task-shape rules for the plans it touches, a named file always.
    const cr = values.pr ? tracker().getChangeRequest(values.pr) : undefined;
    const touched = positionals.length ? files.map((f) => relative(root, f)) : (cr?.files ?? null);
    const problems = scopeTaskShape(checkFiles(root, files), touched);
    const failed = errorsIn(problems).length;
    report(problems);
    if (!failed) console.log(`check-spec: ${files.length} file${files.length === 1 ? "" : "s"} ok`);
    if (values.pr) {
      // The comment only explains the result; failing to post it (a fork's read-only token) doesn't
      // change it.
      try {
        console.log(postCheckResult(tracker(), cr!, problems, { dryRun: Boolean(values["dry-run"]) }));
      } catch (e: any) {
        const msg = `check comment not posted: ${String(e.stderr || e.message).split("\n")[0]}`;
        console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : msg);
      }
    }
    return failed ? 1 : 0;
  }
  if (command === "spec-to-tasks") {
    const ref = positionals[0] ?? values.issue;
    if (!ref) throw new Refusal("spec-to-tasks needs an issue number or URL");
    const t = tracker();
    specToTasks(root, t, t.getIssue(ref), pickRunner(values.runner, root, values.board), Boolean(values["dry-run"]));
    return 0;
  }
  if (command === "next") {
    // What's waiting on you, stuck, in flight and ready, from GitHub and this checkout, plus Topiary's task cards.
    const cli = topiaryCli();
    const runner = cli ? topiaryRunner({ cwd: root, board: values.board, cli }) : undefined;
    const s = gather({ repo: values.repo ?? repoFromRemote(root), path: root }, runner);
    const owned = renderOwned(s);
    if (cli)
      owned["Topiary"] = topiaryTaskLines({ cwd: root, board: values.board, cli }).join("\n") || "No task cards open.";
    for (const heading of ["Waiting on you", "Stuck", "In flight", "Ready", "Topiary"])
      if (owned[heading]) console.log(`## ${heading}\n\n${owned[heading]}\n`);
    console.log(mainLine(s));
    for (const l of s.limits) console.log(`- ${l}`);
    return 0;
  }
  if (command === "on-merge") {
    if (!values.base) throw new Refusal("on-merge needs --base SHA");
    onMerge(root, tracker(), pickRunner(values.runner, root, values.board), values.base, values.head ?? "HEAD");
    return 0;
  }
  if (command === "questions") {
    const opts: PollOptions = {
      self: (process.env.UD_SELF ?? "").split(/[\s,]+/).filter(Boolean),
      dryRun: Boolean(values["dry-run"]),
      interpreter: piInterpreter(),
    };
    if (values.pr) {
      const t = tracker();
      pollChangeRequest(t, t.getChangeRequest(values.pr), opts).forEach((l) => console.log(l));
      return 0;
    }
    let failed = 0;
    for (const page of projectPages(values.dir ? resolve(values.dir) : nowDir(), positionals[0])) {
      try {
        pollQuestions(githubTracker(page.repo), opts).forEach((l) => console.log(`${page.repo}${l}`));
      } catch (e: any) {
        failed++;
        console.error(`${page.file}: ${String(e.stderr || e.message).split("\n")[0]}`);
      }
    }
    return failed ? 1 : 0;
  }
  if (command === "sync-tasks") {
    const cli = topiaryCli();
    if (!cli) throw new Refusal("sync-tasks needs the topiary CLI on the path");
    const boards = topiaryBoards(cli);
    const dir = values.dir ? resolve(values.dir) : nowDir();
    let failed = 0;
    for (const { name, repo, fm } of projectPages(dir, positionals[0])) {
      if (typeof fm.path !== "string") continue;
      const checkout = fm.path.replace(/^~(?=\/)/, homedir());
      const board = boards.get(checkout);
      if (!board) continue; // no board here, so this project's tasks stay with /build
      let docs: string | null = null;
      try {
        docs = specsAtMain(checkout);
        const opts = { cwd: checkout, board, cli };
        const dryRun = Boolean(values["dry-run"]);
        const runner: Runner = dryRun
          ? {
              name: "dry-run",
              createTask: (t) => (console.log(`would create ${t.key}\t${t.title}`), `dry-${t.key}`),
              taskState: () => null,
            }
          : topiaryRunner({ ...opts, triage: Boolean(values.triage) });
        failed += syncProject(docs, githubTracker(repo), runner, topiaryCardIds(opts), dryRun);
      } catch (e: any) {
        console.error(`${name}: ${String(e.stderr || e.message).split("\n")[0]}`);
        failed++;
      } finally {
        if (docs) rmSync(docs, { recursive: true, force: true });
      }
    }
    const ok = values["dry-run"] ? "dry run, nothing created" : "every ud:build task has a card";
    console.log(`sync-tasks: ${failed ? `${failed} problem(s)` : ok}`);
    return failed ? 1 : 0;
  }
  if (command === "verdict") {
    const { worktree, base, task } = values;
    if (!worktree || !base || !task) throw new Refusal("verdict needs --worktree PATH, --base REF and --task FILE");
    let verdict;
    try {
      verdict = reviewVerdict({
        worktree: resolve(worktree),
        base,
        task: resolve(task),
        udRoot: resolve(import.meta.dirname, ".."),
        harness: process.env.UD_HARNESS === "claude" ? "claude" : "pi",
      });
    } catch (e: any) {
      throw new Refusal(`verdict: ${e.message}`);
    }
    console.log(JSON.stringify(verdict, null, 2));
    return 0;
  }
  if (command === "propose") {
    const [target] = positionals;
    let dir = "";
    try {
      dir = nowDir();
    } catch (e: any) {
      if (target) throw new Refusal(e.message);
    }
    if (!target) {
      console.error("Usage: unconscious propose PROJECT|all");
      const names = dir ? projectNames(dir) : [];
      if (names.length) console.error(`Projects: ${names.join(", ")}`);
      return 2;
    }
    const harness = process.env.UD_HARNESS === "claude" ? "claude" : "pi";
    return propose(target, { dir, udRoot: resolve(import.meta.dirname, ".."), harness });
  }
  return help([command]);
}

if (import.meta.main) await run();

async function run() {
  try {
    process.exitCode = await main(process.argv.slice(2));
    doneAsking();
  } catch (e) {
    doneAsking();
    if (e instanceof Cancelled) {
      console.error("\nCancelled; nothing written.");
      process.exitCode = 130;
    } else if (e instanceof Refusal) {
      console.error(e.message);
      process.exitCode = 1;
    } else if ((e as any)?.code?.startsWith?.("ERR_PARSE_ARGS")) {
      console.error(
        `unconscious ${process.argv[2]}: ${(e as Error).message.split(". ")[0]}.\nRun unconscious help ${process.argv[2]} for its options.`,
      );
      process.exitCode = 2;
    } else throw e;
  }
}
