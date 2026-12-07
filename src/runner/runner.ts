import type { Criterion } from "../spec.ts";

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

export interface Runner {
  name: string;
  // Creates the task, or returns the existing one with the same key. Returns the runner's id.
  createTask(task: TaskInput, idsByKey: Map<string, string>): string;
}
