---
status: needs-review
proposed: 2026-11-28
---

UD and Alice plug together through three JSON shapes. This folder is their one home, and Alice's copy of the schemas must match it. [Who owns what](../Who%20owns%20what.md) says how the two split the work.

| Schema | What it is | Produced by | Consumed by |
|---|---|---|---|
| [`task.schema.json`](task.schema.json) | Task: one unit of work, for one Creator in one worktree | UD's `spec-to-tasks`, one per unticked plan task, or one for a trivial issue | The runner. Alice makes a card from it, and the session runner prints it for `/build`. |
| [`task-state.schema.json`](task-state.schema.json) | TaskState: where a task's card stands | Alice, one per card | UD, to see which tasks are in flight and what their review said |
| [`verdict.schema.json`](verdict.schema.json) | Verdict: one review of a task's change | The Shadow, and Alice's reviewer | Alice's review gate, which approves, sends the card back, or leaves it for a person. TaskState carries the latest one. |

Every object carries `contract: 1`. Every change to a schema bumps that number, because both sides reject fields they don't know. Change the schema and its fixtures here first, then Alice's copy.

Not all of it is wired yet. Alice takes a Task as `alice create` flags, with the criteria in its body, and UD reads Alice's own `alice cards --json` rather than a TaskState.

## Task

`criteria` holds the task's acceptance criteria from the spec, or from a trivial issue's body, with each one's `(after deploy)` mark. `check-spec` keeps after-deploy criteria off tasks, since no task makes them true, so UD's tasks carry `afterDeploy: false` today.

## TaskState

A task is done only when a merged PR names its key. A TaskState's `status` reports progress and never answers that.

## Verdict

`criteria` gives one entry per acceptance criterion or Persona invariant (`billing/I2`). `findings` lists problems outside the criteria. The schema enforces these rules:

- An `unmet` criterion rules out `approve`.
- A `blocker` finding rules out `approve`.
- A `needs-run` criterion is one nobody has run yet, so it makes the verdict `needs_human`. Once the Trickster runs it, it becomes `met` or `unmet`.
- `met`, `unmet` and `needs-run` need evidence. `after-deploy` may leave it empty, since production settles it later.

## Fixtures

[`fixtures/`](fixtures) holds valid and invalid examples of each shape, named `<schema>.<valid|invalid>.<case>.json`. `npm test` validates every one with `test/json-schema.ts`, which implements only the keywords these schemas use and throws on any other. `test/contract.test.ts` names the reason each invalid fixture must fail for.
