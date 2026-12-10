import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const PERSONA = `---
domain: orders
status: confirmed
---

## Scope

Orders.

## Invariants

| Id | Rule | Sources |
| --- | --- | --- |
| I1 | One. | x |
| I2 | Two. | y |
`;

export const SPEC = `---
domain: orders
status: approved
issues:
  - https://github.com/o/r/issues/412
surfaces:
  - web
---

## Goal

Archive many orders at once.

## Non-goals

- Undo.

## Acceptance criteria

- AC1: Selecting 30 orders and archiving leaves 20 in the list.
- AC2: More than 500 ids is refused with a 400.
- AC3 (after deploy): Archive errors stay under 1 per day for a week.

## Setup note

Seed 50 orders.

## Surfaces touched

- Web

## Cost and scale

none
`;

export const PLAN = `---
issue: https://github.com/o/r/issues/412
budget_usd: 5
---

## Approach

One mutation.

## Data model and contracts

none

## Invariants

- orders/I1: holds
- orders/I2: exception: the bulk path skips the audit hook; approved in review

## Tasks

- [ ] t1: Add the bulk archive mutation with a 500-id limit. Criteria: AC2
- [ ] t2: Add selection and the archive button to the orders list.
      Criteria: AC1. after: t1
`;

export const CONTRACT_FIXTURES = join(import.meta.dirname, "../docs/contract/fixtures");

// A fake `alice`, Topiary's CLI, answering `show --key KEY --json` the way the real one does. A key
// mapped to a fixture name ("done", "running") gets docs/contract/fixtures/task-state.valid.<name>.json
// with the key swapped in; one mapped to "down" fails like a stopped server; any other key gets
// Topiary's 404. `calls()` lists each call's arguments.
export function fakeAlice(states: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "ud-alice-"));
  const cli = join(dir, "alice");
  const log = join(dir, "calls");
  const cases = Object.entries(states).map(([key, name]) =>
    name === "down"
      ? `  '${key}') echo 'topiary: Cannot reach Topiary at http://127.0.0.1:7787: fetch failed' >&2; exit 1 ;;`
      : `  '${key}') sed 's#"key": "[^"]*"#"key": "'"$3"'"#' '${join(CONTRACT_FIXTURES, `task-state.valid.${name}.json`)}' ;;`,
  );
  writeFileSync(
    cli,
    [
      "#!/bin/sh",
      `echo "$*" >> '${log}'`,
      'case "$3" in',
      ...cases,
      `  *) echo "topiary: Topiary 404: No card on this board has the key \\"$3\\"" >&2; exit 1 ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(cli, 0o755);
  return { cli, calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
}

export function repo(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "ud-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
