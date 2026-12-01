import { test } from "node:test";
import assert from "node:assert/strict";
import { checksOf, prStage, renderOwned, type PR, type Snapshot } from "../src/status.ts";

const at = "2026-11-15T15:00:00.000Z";
const pr = (over: Partial<PR>): PR => ({
  number: 1,
  url: "https://github.com/o/r/pull/1",
  title: "t",
  draft: false,
  createdAt: "2026-11-13T00:00:00Z",
  review: "",
  mergeable: "CLEAN",
  checks: "green",
  autoMerge: false,
  ...over,
});
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  repo: "o/r",
  at,
  mine: [],
  reviewRequested: [],
  issues: [],
  specs: [],
  limits: [],
  main: {
    workflow: "CI",
    conclusion: "success",
    status: "completed",
    at: "2026-11-15T14:00:00Z",
    url: "https://x/run",
  },
  ...over,
});

test("checks: any failure fails, else any pending is pending, skipped counts as green", () => {
  assert.equal(checksOf([]), "none");
  assert.equal(
    checksOf([
      { status: "COMPLETED", conclusion: "SKIPPED" },
      { status: "COMPLETED", conclusion: "SUCCESS" },
    ]),
    "green",
  );
  assert.equal(checksOf([{ status: "IN_PROGRESS" }, { status: "COMPLETED", conclusion: "SUCCESS" }]), "pending");
  assert.equal(checksOf([{ status: "IN_PROGRESS" }, { __typename: "StatusContext", state: "FAILURE" }]), "failing");
});

test("a PR is stuck, yours, or waiting", () => {
  assert.equal(prStage(pr({ checks: "failing" })), "stuck");
  assert.equal(prStage(pr({ mergeable: "DIRTY" })), "stuck");
  assert.equal(prStage(pr({ checks: "pending" })), "waiting");
  assert.equal(prStage(pr({ draft: true })), "waiting");
  assert.equal(prStage(pr({})), "yours");
});

test("each section lists what belongs there", () => {
  const owned = renderOwned(
    snap({
      mine: [pr({ checks: "failing" }), pr({ number: 2, url: "https://github.com/o/r/pull/2", review: "APPROVED" })],
    }),
  );
  assert.equal(owned["Stuck"], "- https://github.com/o/r/pull/1 (2d): checks failing");
  assert.equal(owned["Waiting on you"], "- https://github.com/o/r/pull/2 (2d): approved, green: merge it");
  assert.equal(owned["In flight"], "Nothing.");
  assert.equal(owned["Ready"], "Nothing ready for an agent.");
});

test("a red main is stuck, and specs show task progress", () => {
  const owned = renderOwned(
    snap({
      main: {
        workflow: "CI",
        conclusion: "failure",
        status: "completed",
        at: "2026-11-14T09:00:00Z",
        url: "https://x/run",
      },
      specs: [
        {
          path: "docs/specs/a/b.md",
          status: "approved",
          issues: ["https://github.com/o/r/issues/4"],
          done: 1,
          total: 3,
        },
      ],
    }),
  );
  assert.match(owned["Stuck"], /^- Main: CI failure at 2026-11-14 09:00Z/);
  assert.match(
    owned["In flight"],
    /- `docs\/specs\/a\/b.md`: 1 of 3 tasks done, https:\/\/github.com\/o\/r\/issues\/4/,
  );
});

test("tasks merged against a draft spec are stuck, not in flight", () => {
  const owned = renderOwned({
    ...snap(),
    specs: [
      { path: "docs/specs/f/g.md", status: "draft", issues: ["https://github.com/o/r/issues/9"], done: 5, total: 6 },
    ],
  });
  assert.match(owned["Stuck"], /`docs\/specs\/f\/g.md`: 5 of 6 tasks done, but the spec is still `draft`/);
  assert.equal(owned["In flight"], "Nothing.");
});
