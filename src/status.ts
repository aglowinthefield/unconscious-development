// What `next` prints for a repo, gathered from GitHub and the repo with no agent in it, and the
// project pages in the 🌀 Now folder that `questions` and `sync-tasks` read their projects from.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { parseDoc, section, type Frontmatter } from "./markdown.ts";
import { parseTasks } from "./spec.ts";
import { taskKey } from "./tasks.ts";
import { issueLabels, STATE_LABELS } from "./tracker/github.ts";
import type { Runner, TaskState } from "./runner/runner.ts";

export type Checks = "failing" | "pending" | "green" | "none";

export interface PR {
  number: number;
  url: string;
  title: string;
  draft: boolean;
  createdAt: string;
  review: string; // APPROVED, CHANGES_REQUESTED, REVIEW_REQUIRED or ""
  mergeable: string; // mergeStateStatus
  checks: Checks;
  autoMerge: boolean;
}

export interface IssueRef {
  number: number;
  url: string;
  title: string;
  labels: string[];
}

export interface SpecState {
  path: string;
  status: string; // "approved", or "draft" when tasks merged before anyone approved it
  issues: string[];
  done: number;
  total: number;
  tasks: SpecTask[]; // empty when the plan names no issue, since a task's key needs one
}

export interface SpecTask {
  key: string;
  ticked: boolean;
  state?: TaskState | null; // unset until the runner is read; null when it has no such task
}

export interface MainRun {
  workflow: string;
  conclusion: string;
  status: string;
  at: string;
  url: string;
}

export interface Snapshot {
  repo: string;
  at: string;
  mine: PR[];
  reviewRequested: PR[];
  issues: IssueRef[];
  specs: SpecState[];
  main: MainRun | null;
  limits: string[];
}

// ---- gathering ---------------------------------------------------------------------------------

const run = (cmd: string, args: string[], cwd?: string) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 }).trim();

export function checksOf(rollup: any[]): Checks {
  if (!rollup?.length) return "none";
  let pending = false;
  for (const c of rollup) {
    const result = c.__typename === "StatusContext" ? c.state : c.status === "COMPLETED" ? c.conclusion : "PENDING";
    if (["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(result)) return "failing";
    if (["PENDING", "EXPECTED", "QUEUED", "IN_PROGRESS", "WAITING", "REQUESTED"].includes(result)) pending = true;
  }
  return pending ? "pending" : "green";
}

const PR_FIELDS =
  "number,url,title,isDraft,createdAt,reviewDecision,mergeStateStatus,statusCheckRollup,autoMergeRequest";
const toPR = (j: any): PR => ({
  number: j.number,
  url: j.url,
  title: j.title,
  draft: j.isDraft,
  createdAt: j.createdAt,
  review: j.reviewDecision ?? "",
  mergeable: j.mergeStateStatus ?? "",
  checks: checksOf(j.statusCheckRollup),
  autoMerge: !!j.autoMergeRequest,
});

function prs(repo: string, search: string): PR[] {
  return JSON.parse(
    run("gh", ["pr", "list", "-R", repo, "--search", search, "--limit", "100", "--json", PR_FIELDS]),
  ).map(toPR);
}

// Specs from the remote's main, so a stale local checkout doesn't matter.
function specsOnMain(path: string): SpecState[] {
  try {
    run("git", ["fetch", "-q", "origin", "main"], path);
  } catch {
    /* offline: use what we have */
  }
  let files: string[];
  try {
    files = run("git", ["ls-tree", "-r", "--name-only", "origin/main", "docs/specs"], path).split("\n").filter(Boolean);
  } catch {
    return [];
  }
  const show = (f: string) => run("git", ["show", `origin/main:${f}`], path);
  const out: SpecState[] = [];
  for (const f of files.filter((f) => f.endsWith(".md") && !f.endsWith(".plan.md"))) {
    const spec = parseDoc(show(f));
    const status = String(spec.frontmatter?.status ?? "");
    if (status !== "approved" && status !== "draft") continue;
    const planFile = f.replace(/\.md$/, ".plan.md");
    const plan = files.includes(planFile) ? parseDoc(show(planFile)) : null;
    const tasks = parseTasks(plan ? (section(plan, "Tasks")?.body ?? "") : "");
    const issue = /(?:\/issues\/|#)(\d+)$/.exec(String(plan?.frontmatter?.issue ?? ""))?.[1];
    if (status === "draft" && !tasks.some((t) => t.done)) continue; // an ordinary draft
    const issues = spec.frontmatter?.issues;
    out.push({
      path: f,
      status,
      issues: Array.isArray(issues) ? issues : issues ? [issues] : [],
      done: tasks.filter((t) => t.done).length,
      total: tasks.length,
      tasks: issue ? tasks.map((t) => ({ key: taskKey(Number(issue), t.id), ticked: t.done })) : [],
    });
  }
  return out;
}

// Reads each approved spec's task states from the runner, and counts a task it merged as done.
// Returns why they aren't listed, if they aren't: no runner that keeps them, or one that didn't answer.
export function readTaskStates(specs: SpecState[], runner?: Runner): string | null {
  if (!runner) return "No Topiary CLI, so each spec's tasks aren't listed.";
  const approved = specs.filter((sp) => sp.status !== "draft");
  const tasks = approved.flatMap((sp) => sp.tasks);
  try {
    for (const t of tasks) t.state = runner.taskState(t.key);
    for (const sp of approved)
      if (sp.tasks.length) sp.done = sp.tasks.filter((t) => t.ticked || t.state?.mergedSha).length;
    return null;
  } catch (e: any) {
    for (const t of tasks) delete t.state;
    return `${runner.name} didn't answer, so each spec's tasks aren't listed: ${String(e.stderr || e.message).split("\n")[0]}`;
  }
}

export function gather(fm: Frontmatter, runner?: Runner, now = new Date()): Snapshot {
  const repo = String(fm.repo);
  const limits: string[] = [];
  const mine = [...prs(repo, "is:open author:@me"), ...prs(repo, "is:open assignee:@me -author:@me")];
  const reviewRequested = prs(repo, "is:open user-review-requested:@me -author:@me");
  const issues: IssueRef[] = JSON.parse(
    run("gh", [
      "issue",
      "list",
      "-R",
      repo,
      "--search",
      `is:open label:${STATE_LABELS.map((l) => `"${l}"`).join(",")}`,
      "--limit",
      "100",
      "--json",
      "number,url,title,labels",
    ]),
  ).map((j: any) => ({
    number: j.number,
    url: j.url,
    title: j.title,
    labels: issueLabels(j.labels.map((l: any) => l.name)),
  }));

  const path = typeof fm.path === "string" ? fm.path.replace(/^~(?=\/)/, homedir()) : "";
  let specs: SpecState[] = [];
  if (path && existsSync(path)) specs = specsOnMain(path);
  else limits.push(path ? `${fm.path} not found, so specs weren't read` : "no `path:`, so specs weren't read");

  const runs = JSON.parse(
    run("gh", [
      "run",
      "list",
      "-R",
      repo,
      "--branch",
      "main",
      "--limit",
      "30",
      "--json",
      "workflowName,conclusion,status,createdAt,url,event",
    ]),
  );
  const ci = typeof fm.ci === "string" ? fm.ci : null;
  const r = runs.find((r: any) => (ci ? r.workflowName === ci : r.event === "push"));
  const main = r
    ? { workflow: r.workflowName, conclusion: r.conclusion, status: r.status, at: r.createdAt, url: r.url }
    : null;
  if (!main) limits.push(ci ? `no "${ci}" run in the last 30 on main` : "no push run in the last 30 on main");

  const unread = readTaskStates(specs, runner);
  if (unread) limits.push(unread);
  return { repo, at: now.toISOString(), mine, reviewRequested, issues, specs, main, limits };
}

// ---- rendering ---------------------------------------------------------------------------------

const days = (from: string, at: string) => Math.max(0, Math.floor((Date.parse(at) - Date.parse(from)) / 86_400_000));
const hhmm = (iso: string) => iso.slice(11, 16) + "Z";
const day = (iso: string) => iso.slice(0, 10);
const when = (iso: string, at: string) => (day(iso) === day(at) ? hhmm(iso) : `${day(iso)} ${hhmm(iso)}`);

export function prStage(p: PR): "stuck" | "yours" | "waiting" {
  if (p.checks === "failing" || p.mergeable === "DIRTY") return "stuck";
  if (p.draft || p.checks === "pending" || p.autoMerge) return "waiting";
  return "yours"; // green and ready: needs a review, or approval is in and it can merge
}

function prLine(p: PR, at: string): string {
  const age = `${days(p.createdAt, at)}d`;
  const why =
    p.mergeable === "DIRTY"
      ? "conflicts with main"
      : p.checks === "failing"
        ? "checks failing"
        : p.draft
          ? "draft"
          : p.autoMerge
            ? "set to merge when checks pass"
            : p.checks === "pending"
              ? "checks running"
              : p.review === "APPROVED"
                ? "approved, green: merge it"
                : p.review === "CHANGES_REQUESTED"
                  ? "changes requested"
                  : "green, needs a review";
  return `- ${p.url} (${age}): ${why}`;
}

const issueLine = (i: IssueRef) => `- ${i.url}`;

function taskLine({ key, ticked, state }: SpecTask): string {
  if (!state) return `  - \`${key}\`: ${ticked ? "ticked in the plan" : "no card"}`;
  const verdict = state.verdict ? `verdict ${state.verdict.verdict.replace("_", " ")}` : "no verdict yet";
  const merged = state.mergedSha ? `, merged in ${state.mergedSha.slice(0, 7)}` : "";
  return `  - \`${key}\`: ${state.status}, ${verdict}${merged}${state.prUrl ? `, ${state.prUrl}` : ""}`;
}
const has = (i: IssueRef, l: string) => i.labels.includes(l);

export function mainLine(s: Snapshot): string {
  if (!s.main) return "Main: unknown.";
  const m = s.main;
  const result = m.status !== "completed" ? "running" : m.conclusion === "success" ? "green" : m.conclusion;
  return `Main: ${m.workflow} ${result} at ${when(m.at, s.at)} (${m.url}).`;
}

// Task PRs merged against a draft spec: the approval was skipped, so nothing moves the spec or its issue on.
const draftWork = (s: Snapshot) => s.specs.filter((sp) => sp.status === "draft");
const approved = (s: Snapshot) => s.specs.filter((sp) => sp.status !== "draft");

export function renderOwned(s: Snapshot): Record<string, string> {
  const stuck = s.mine.filter((p) => prStage(p) === "stuck");
  const yours = s.mine.filter((p) => prStage(p) === "yours");
  const waiting = s.mine.filter((p) => prStage(p) === "waiting");
  const mainRed = s.main?.status === "completed" && !["success", "skipped", "neutral"].includes(s.main.conclusion);

  const out: Record<string, string> = {};
  const block = (lines: string[], empty: string) => (lines.length ? lines.join("\n") : empty);

  out["Waiting on you"] = block(
    [
      ...yours.map((p) => prLine(p, s.at)),
      ...s.reviewRequested.map((p) => `- ${p.url} (${days(p.createdAt, s.at)}d): review requested`),
      ...s.issues.filter((i) => has(i, "ready-for-human")).map((i) => `${issueLine(i)}: ready for a human`),
      ...s.issues.filter((i) => has(i, "needs-spec")).map((i) => `${issueLine(i)}: needs a spec`),
    ],
    "Nothing.",
  );

  out["Stuck"] = block(
    [
      ...(mainRed ? [`- ${mainLine(s)}`] : []),
      ...stuck.map((p) => prLine(p, s.at)),
      ...draftWork(s).map(
        (sp) =>
          `- \`${sp.path}\`: ${sp.done} of ${sp.total} tasks done, but the spec is still \`draft\`. Approve it, or mark it built${sp.issues.length ? ` and move ${sp.issues.join(", ")} on` : ""}.`,
      ),
    ],
    "Nothing.",
  );

  const flight: string[] = [];
  if (approved(s).length) {
    flight.push("### Specs", "");
    for (const sp of approved(s)) {
      flight.push(
        `- \`${sp.path}\`: ${sp.done} of ${sp.total} tasks done${sp.issues.length ? `, ${sp.issues.join(", ")}` : ""}`,
      );
      if (sp.tasks.some((t) => t.state !== undefined)) flight.push(...sp.tasks.map(taskLine));
    }
    flight.push("");
  }
  if (waiting.length) flight.push("### Your PRs", "", ...waiting.map((p) => prLine(p, s.at)), "");
  const verifying = s.issues.filter((i) => has(i, "verifying"));
  if (verifying.length) flight.push("### Verifying after deploy", "", ...verifying.map(issueLine), "");
  out["In flight"] = flight.length ? flight.join("\n").trimEnd() : "Nothing.";

  out["Ready"] = block(s.issues.filter((i) => has(i, "ready-for-agent")).map(issueLine), "Nothing ready for an agent.");

  return out;
}

// ---- the Now folder ----------------------------------------------------------------------------

export function nowDir(): string {
  const candidates = [process.env.UD_NOW_DIR, process.env.DEV_VAULT && join(process.env.DEV_VAULT, "🌀 Now")];
  const dir = candidates.find((d) => d && existsSync(d));
  if (!dir) throw new Error(`no 🌀 Now folder; set UD_NOW_DIR`);
  return dir;
}

export interface ProjectPage {
  name: string;
  file: string;
  fm: Frontmatter;
  repo: string;
}

// The project pages in the Now folder (or the one named `only`): pages with `repo:` in frontmatter.
// A page sits either at `<name>.md` or in its own folder, `<name>/<name>.md`.
export function projectPages(dir: string, only?: string): ProjectPage[] {
  const pages: ProjectPage[] = [];
  const files = readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? [`${e.name}/${e.name}.md`] : e.name.endsWith(".md") && e.name !== "index.md" ? [e.name] : [],
  );
  for (const f of files.filter((f) => existsSync(join(dir, f))).sort()) {
    const fm = parseDoc(readFileSync(join(dir, f), "utf8")).frontmatter;
    if (typeof fm?.repo !== "string") continue;
    const name = typeof fm.name === "string" ? fm.name : basename(f, ".md");
    if (only && only !== name && only !== basename(f, ".md")) continue;
    pages.push({ name, file: f, fm, repo: fm.repo });
  }
  return pages;
}
