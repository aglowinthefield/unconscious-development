// After a task PR merges: when every task of its issue has merged, the change is done. The
// spec becomes `built` and its plan goes (git keeps it), then the issue closes, or moves to
// `verifying` when the spec has after-deploy criteria, which only production can settle.
//
// A task counts as done when a merged PR names its key (`gh-42/t2`) in its title or body, when
// its box is ticked in the plan, or when the runner's TaskState for it has a merge commit, which
// is how a task merged on a local board with no PR counts. A bare `Refs #42` isn't enough for a
// plan's task, because the spec PR says that too. A trivial issue has no spec PR and one task, so
// any merged PR that refers to it finishes it.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { findPlanForIssue, readPlan, readSpec, specPathFor, type Criterion } from "./spec.ts";
import { taskKey } from "./tasks.ts";
import type { Runner } from "./runner/runner.ts";
import { stateOf, type Change, type Issue, type Tracker } from "./tracker/tracker.ts";

export function taskIdsIn(text: string, issue: number): string[] {
  return [...text.matchAll(new RegExp(`\\bgh-${issue}/(t\\d+)\\b`, "g"))].map((m) => m[1]);
}

export function refersTo(text: string, issue: Issue): boolean {
  return (
    new RegExp(`(^|[^\\w/])#${issue.number}\\b`).test(text) ||
    text.includes(issue.url) ||
    taskIdsIn(text, issue.number).length > 0
  );
}

export type Decision =
  | { kind: "skip"; why: string }
  | { kind: "waiting"; left: string[] }
  | { kind: "done"; spec?: string; plan?: string; afterDeploy: Criterion[]; changes: Change[]; merges: Merge[] };

// A task the runner reports merged, by its merge commit.
export type Merge = { key: string; sha: string };
type States = Pick<Runner, "taskState">;

export function decide(root: string, issue: Issue, merged: Change[], runner?: States): Decision {
  const state = stateOf(issue);
  if (!issue.open) return { kind: "skip", why: `#${issue.number} is closed` };
  if (state !== "ready-for-agent" && state !== "ready-for-human")
    return {
      kind: "skip",
      why: `#${issue.number} is ${state ?? "unlabelled"}, not ready-for-agent or ready-for-human`,
    };
  const changes = merged.filter((c) => refersTo(`${c.title}\n${c.body}`, issue));

  // A trivial issue is one task, t1, which any PR that refers to the issue finishes.
  const planPath = findPlanForIssue(root, issue);
  const tasks = planPath ? readPlan(planPath).tasks : [{ id: "t1", done: false }];
  const named = new Set(
    planPath ? changes.flatMap((c) => taskIdsIn(`${c.title}\n${c.body}`, issue.number)) : changes.length ? ["t1"] : [],
  );
  // The runner is asked only about tasks no PR or ticked box has finished.
  const merges: Merge[] = [];
  const left = tasks
    .filter((t) => !t.done && !named.has(t.id))
    .filter((t) => {
      const key = taskKey(issue.number, t.id);
      const sha = runner?.taskState(key)?.mergedSha;
      if (sha) merges.push({ key, sha });
      return !sha;
    })
    .map((t) => t.id);
  if (!changes.length && !merges.length) return { kind: "skip", why: `no merged PR refers to #${issue.number}` };
  if (left.length) return { kind: "waiting", left };
  if (!planPath) return { kind: "done", afterDeploy: [], changes, merges };
  const specPath = specPathFor(planPath);
  const afterDeploy = existsSync(specPath) ? readSpec(specPath).criteria.filter((c) => c.afterDeploy) : [];
  return {
    kind: "done",
    spec: relative(root, specPath),
    plan: relative(root, planPath),
    afterDeploy,
    changes,
    merges,
  };
}

// The spec's status becomes `built` and its plan is removed, in the working tree. Returns the paths
// it changed.
export function markBuilt(root: string, d: Extract<Decision, { kind: "done" }>): string[] {
  if (!d.spec) return [];
  const specFull = `${root}/${d.spec}`;
  const text = readFileSync(specFull, "utf8");
  const built = text.replace(/^(---\n[\s\S]*?^status:)[^\n]*$/m, "$1 built");
  const changed: string[] = [];
  if (built !== text) {
    writeFileSync(specFull, built);
    changed.push(d.spec);
  }
  if (d.plan && existsSync(`${root}/${d.plan}`)) {
    rmSync(`${root}/${d.plan}`);
    changed.push(d.plan);
  }
  return changed;
}

type Done = Extract<Decision, { kind: "done" }>;

const links = (d: Done) =>
  [...d.changes.map((c) => `#${c.number}`), ...d.merges.map((m) => `\`${m.key}\` in ${m.sha.slice(0, 7)}`)].join(", ");

export function closingComment(d: Done, landed: string): string {
  const head = `Every task has merged (${links(d)}).${d.spec ? ` ${landed}` : ""}`;
  if (!d.afterDeploy.length) return head;
  return `${head}\n\nThese criteria can only be checked in production, so this stays open as \`verifying\` until they pass:\n\n${d.afterDeploy.map((c) => `- ${c.id}: ${c.text}`).join("\n")}`;
}

// The PR that marks a spec built, when it can't be pushed straight to the base branch. The title
// is a conventional commit, `docs(<domain>): mark the <name> spec built`, since repos that gate PR
// titles mostly gate on that shape; `template` overrides it, with `{domain}` and `{name}` filled
// in. `tail` is appended to the body: a repo whose PR template has required sections puts them
// there.
export function builtChange(
  d: Done,
  issue: Issue,
  opts: { template?: string; tail?: string } = {},
): { title: string; body: string } {
  const spec = d.spec ?? "";
  const name = spec.split("/").pop()!.replace(/\.md$/, "");
  const domain = spec.split("/").slice(-2, -1)[0] ?? "specs";
  const title = (opts.template ?? "docs({domain}): mark the {name} spec built")
    .replaceAll("{domain}", domain)
    .replaceAll("{name}", name);
  const body = [
    `Marks \`${spec}\` built${d.plan ? " and removes its plan" : ""}: every task of #${issue.number} has merged (${links(d)}).`,
    `Refs #${issue.number}`,
    ...(opts.tail?.trim() ? [opts.tail.trim()] : []),
  ].join("\n\n");
  return { title, body };
}

// The issues a task PR is for: those it names a task key of, or says `Refs` to.
export function issuesOf(text: string): number[] {
  const keys = [...text.matchAll(/\bgh-(\d+)\/t\d+\b/g)].map((m) => Number(m[1]));
  const refs = [...text.matchAll(/\bRefs:?\s+(?:#|https:\/\/\S+\/issues\/)(\d+)\b/gi)].map((m) => Number(m[1]));
  return [...new Set([...keys, ...refs])];
}

// The merged task PRs of every issue still handed out, for a sweep that finishes the issues a push
// missed: a run that failed, or tasks that merged before the workflow was installed. A PR counts
// only when it says `Refs` to the issue or names one of its task keys, as a push's PRs do, so a
// passing mention never closes an issue.
export function handedOutChanges(tracker: Tracker): Change[] {
  const seen = new Map<number, Change>();
  for (const state of ["ready-for-agent", "ready-for-human"] as const)
    for (const issue of tracker.openIssues(state))
      for (const c of tracker.mergedChangesFor(issue))
        if (c.merged && issuesOf(`${c.title}\n${c.body}`).includes(issue.number)) seen.set(c.number, c);
  return [...seen.values()];
}

export interface TaskMergedOptions {
  runner?: Runner; // counts the tasks it reports merged
  sweep?: boolean; // also check every handed-out issue no given PR is for, by the runner alone
  branch?: string; // where the spec change goes (default: the current branch)
  viaPr?: boolean; // always land it through a PR, never a direct push
  title?: string; // that PR's title template; see builtChange
  tail?: string; // appended to that PR's body
  dryRun?: boolean;
}

// The runner's task states, until one read fails. After that only PRs and ticked boxes count, and
// the rest of the run doesn't wait on a runner that isn't answering.
function readOnce(runner: Runner): States {
  let down = false;
  return {
    taskState(key) {
      if (down) return null;
      try {
        return runner.taskState(key);
      } catch (e: any) {
        down = true;
        console.error(
          `${runner.name} task states not read, so only PRs count: ${String(e.stderr || e.message).split("\n")[0]}`,
        );
        return null;
      }
    },
  };
}

export function taskMerged(root: string, tracker: Tracker, changes: Change[], opts: TaskMergedOptions) {
  const git = (args: string[], cwd = root) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  // Each issue is decided once, with every given PR that is for it. The tracker's search may not
  // have indexed a PR that merged moments ago, so the given ones come first.
  const byIssue = new Map<number, Change[]>();
  for (const change of changes) {
    if (!change.merged) {
      console.log(`#${change.number} isn't merged; nothing to do`);
      continue;
    }
    for (const n of issuesOf(`${change.title}\n${change.body}`)) byIssue.set(n, [...(byIssue.get(n) ?? []), change]);
  }
  // A task merged on a local board has no PR, so a sweep also asks the runner about every issue
  // still handed out. Only the runner counts for those: a PR that merely mentions the issue doesn't.
  const fetched = new Map<number, Issue>();
  if (opts.sweep && opts.runner)
    for (const state of ["ready-for-agent", "ready-for-human"] as const)
      for (const issue of tracker.openIssues(state))
        if (!byIssue.has(issue.number)) {
          fetched.set(issue.number, issue);
          byIssue.set(issue.number, []);
        }
  const runner = opts.runner && readOnce(opts.runner);
  for (const [n, mine] of byIssue) {
    const issue = fetched.get(n) ?? tracker.getIssue(n);
    const known = new Set(mine.map((c) => c.number));
    const merged = mine.length
      ? [...mine, ...tracker.mergedChangesFor(issue).filter((c) => c.merged && !known.has(c.number))]
      : [];
    const d = decide(root, issue, merged, runner);
    if (d.kind === "skip") {
      if (mine.length) console.log(`#${n}: ${d.why}`);
      continue;
    }
    if (d.kind === "waiting") {
      console.log(`#${n}: waiting on ${d.left.join(", ")}`);
      continue;
    }
    const next = d.afterDeploy.length ? "verifying" : "closed";
    if (opts.dryRun) {
      console.log(`#${n}: every task merged; would mark ${d.spec ?? "nothing"} built and move the issue to ${next}`);
      continue;
    }

    const base = opts.branch ?? git(["rev-parse", "--abbrev-ref", "HEAD"]);
    const side = `ud/built-${n}`;
    const openPr = () => {
      const { title, body } = builtChange(d, issue, { template: opts.title, tail: opts.tail });
      return tracker.openChange({ branch: side, base, title, body });
    };
    const message = `Mark ${d.spec} built\n\nEvery task of #${n} has merged (${links(d)}); the plan goes with it.`;
    let landed = "";
    if (d.spec && opts.viaPr) {
      // A scratch worktree holding only the spec and plan, so the checkout it runs from is never
      // touched and each issue's change starts from the same commit.
      const tmp = mkdtempSync(join(tmpdir(), "ud-built-"));
      try {
        git(["worktree", "add", "-q", "--no-checkout", "--detach", tmp, "HEAD"]);
        git(["reset", "-q"], tmp);
        git(["checkout", "--", d.spec, ...(d.plan ? [d.plan] : [])], tmp);
        const changed = markBuilt(tmp, d);
        if (changed.length) {
          git(["add", "-A", "--", ...changed], tmp);
          git(["commit", "-q", "-m", message], tmp);
          git(["push", "-q", "-f", "origin", `HEAD:refs/heads/${side}`], tmp);
          landed = `Marking the spec \`built\` is in ${openPr()}.`;
        }
      } finally {
        try {
          git(["worktree", "remove", "--force", tmp]);
        } catch {
          rmSync(tmp, { recursive: true, force: true });
        }
      }
    } else {
      // The spec's new status lands on the base branch, or in a PR when the branch refuses a push.
      const changed = markBuilt(root, d);
      if (changed.length) {
        git(["add", "-A", "--", ...changed]);
        git(["commit", "-m", message]);
        const sha = git(["rev-parse", "--short", "HEAD"]);
        try {
          git(["push", "origin", `HEAD:${base}`]);
          landed = `The spec is now \`built\` and its plan is removed, in ${sha}.`;
        } catch {
          git(["push", "-f", "origin", `HEAD:refs/heads/${side}`]);
          landed = `${base} refused a direct push, so marking the spec \`built\` is in ${openPr()}.`;
        }
      }
    }
    if (d.afterDeploy.length) tracker.setState(issue, "verifying");
    // The comment is a courtesy: if it fails, say so and close the issue anyway.
    try {
      tracker.comment(issue, closingComment(d, landed));
    } catch (e: any) {
      console.error(`#${n}: closing comment not posted: ${String(e.stderr || e.message).split("\n")[0]}`);
    }
    if (!d.afterDeploy.length) tracker.close(issue);
    console.log(`#${n}: every task merged; ${next}${landed ? `. ${landed}` : ""}`);
  }
}
