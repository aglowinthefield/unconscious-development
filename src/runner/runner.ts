import type { Criterion } from "../spec.ts";
import type { Verdict } from "../verdict.ts";

// The runner adapter. A task is one vessel: one agent session in one fresh worktree.

// The contract's Task: docs/contract/task.schema.json.
export interface TaskInput {
  contract: 1;
  key: string; // gh-<issue>/<task>, stable so a rerun finds the same task
  title: string;
  body: string;
  after: string[]; // keys of tasks this one waits on
  criteria: Criterion[];
}

// The contract's TaskState: docs/contract/task-state.schema.json.
export interface TaskState {
  contract: 1;
  key: string;
  cardId: string;
  status: "triage" | "ready" | "running" | "review" | "done" | "failed" | "archived";
  verdict: Verdict | null; // the latest review's
  mergedSha: string | null;
  prUrl: string | null;
  updatedAt: string;
}

export interface Runner {
  name: string;
  // Creates the task, or returns the existing one with the same key. Returns the runner's id.
  createTask(task: TaskInput, idsByKey: Map<string, string>): string;
  // Where the task with this key stands, or null when the runner has no such task or keeps no
  // state. Throws when the runner can't be read.
  taskState(key: string): TaskState | null;
}
