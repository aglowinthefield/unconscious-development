import { test } from "node:test";
import assert from "node:assert/strict";
import { syncProject } from "../src/cli.ts";
import type { Runner } from "../src/runner/runner.ts";
import type { Issue, Tracker } from "../src/tracker/tracker.ts";
import { PERSONA, PLAN, SPEC, repo } from "./fixtures.ts";

// One sync of a repo holding #412's approved spec and plan (t1, then t2 after t1), with #412
// labelled ud:build, against a board that already has `cards`.
function sync(
  cards: Record<string, string>,
  issues = [412],
  prs: { open?: string[]; merged?: string[] } = {},
  plan = PLAN,
) {
  const root = repo({
    "docs/personas/orders.md": PERSONA,
    "docs/specs/orders/bulk-archive.md": SPEC,
    "docs/specs/orders/bulk-archive.plan.md": plan,
  });
  const calls: string[] = [];
  const issue = (number: number): Issue => ({
    number,
    url: `https://github.com/o/r/issues/${number}`,
    title: "Bulk archive",
    body: "",
    labels: ["ready-for-agent"],
    open: true,
  });
  const tracker = {
    openIssues: () => issues.map(issue),
    openChangesFor: () => (prs.open ?? []).map((title, n) => ({ number: n, url: "", title, body: "", merged: false })),
    mergedChangesFor: () =>
      (prs.merged ?? []).map((title, n) => ({ number: n, url: "", title, body: "", merged: true })),
    comment: (i: Issue, body: string) => calls.push(`comment #${i.number} ${body}`),
  } as unknown as Tracker;
  const runner: Runner = {
    name: "fake",
    createTask: (t, ids) => {
      calls.push(`card ${t.key}${t.after.length ? ` after ${t.after.map((k) => ids.get(k)).join(",")}` : ""}`);
      return `new-${t.key}`;
    },
    taskState: () => null,
  };
  const failed = syncProject(root, tracker, runner, new Map(Object.entries(cards)));
  return { calls, failed };
}

test("a ud:build issue with no cards gets one per task, and one comment naming them", () => {
  assert.deepEqual(sync({}), {
    failed: 0,
    calls: [
      "card gh-412/t1",
      "card gh-412/t2 after new-gh-412/t1",
      "comment #412 Topiary cards created: `gh-412/t1` (card new-gh-4), `gh-412/t2` (card new-gh-4).",
    ],
  });
});

test("a rerun once every task has a card creates nothing and stays quiet", () => {
  assert.deepEqual(sync({ "gh-412/t1": "c1", "gh-412/t2": "c2" }), { failed: 0, calls: [] });
});

test("a run that stopped partway creates only the missing card, waiting on the existing one", () => {
  assert.deepEqual(sync({ "gh-412/t1": "c1" }), {
    failed: 0,
    calls: ["card gh-412/t2 after c1", "comment #412 Topiary cards created: `gh-412/t2` (card new-gh-4)."],
  });
});

test("an issue that can't become tasks counts as a failure and doesn't stop the others", () => {
  const { calls, failed } = sync({}, [7, 412]);
  assert.equal(failed, 1);
  assert.deepEqual(calls.slice(0, 2), ["card gh-412/t1", "card gh-412/t2 after new-gh-412/t1"]);
});

test("a task a merged PR already built gets no card, and the task after it doesn't wait for one", () => {
  assert.deepEqual(sync({}, [412], { merged: ["gh-412/t1: Add the bulk archive mutation"] }).calls, [
    "card gh-412/t2",
    "comment #412 Topiary cards created: `gh-412/t2` (card new-gh-4).",
  ]);
});

test("a task with an open PR gets no card, and the task after it waits for a later run", () => {
  assert.deepEqual(sync({}, [412], { open: ["gh-412/t1: Add the bulk archive mutation"] }).calls, []);
});

test("a trivial issue that a PR already refers to gets no card", () => {
  assert.deepEqual(sync({}, [7], { open: ["Fix the typo (#7)"] }), { failed: 0, calls: [] });
});

// The same plan split before the task-shape rules: t2 also names AC2, which t1 names.
const SHARED = PLAN.replace("Criteria: AC1. after: t1", "Criteria: AC1, AC2. after: t1");

test("a plan that breaks a task-shape rule gets no cards when none of its tasks has started", () => {
  assert.deepEqual(sync({}, [412], {}, SHARED), { failed: 1, calls: [] });
});

test("a plan split before the task-shape rules keeps syncing once a task has a card", () => {
  assert.deepEqual(sync({ "gh-412/t1": "c1" }, [412], {}, SHARED), {
    failed: 0,
    calls: ["card gh-412/t2 after c1", "comment #412 Topiary cards created: `gh-412/t2` (card new-gh-4)."],
  });
});

test("a plan split before the task-shape rules keeps syncing once a PR names one of its tasks", () => {
  assert.deepEqual(sync({}, [412], { merged: ["gh-412/t1: Add the bulk archive mutation"] }, SHARED), {
    failed: 0,
    calls: ["card gh-412/t2", "comment #412 Topiary cards created: `gh-412/t2` (card new-gh-4)."],
  });
});
