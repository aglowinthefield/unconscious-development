import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { topiaryRunner } from "../src/runner/topiary.ts";
import { sessionRunner } from "../src/runner/session.ts";
import { CONTRACT_FIXTURES, fakeAlice } from "./fixtures.ts";
import { validate } from "../src/json-schema.ts";

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(CONTRACT_FIXTURES, `task-state.valid.${name}.json`), "utf8"));

test("the Topiary runner reads a task's state with show --key, as a contract TaskState", () => {
  const alice = fakeAlice({ "gh-412/t2": "done", "gh-412/t3": "running" });
  const runner = topiaryRunner({ cwd: tmpdir(), cli: alice.cli, board: "b1" });
  const done = runner.taskState("gh-412/t2");
  assert.deepEqual(done, { ...fixture("done"), key: "gh-412/t2" });
  assert.deepEqual(validate(join(CONTRACT_FIXTURES, "../task-state.schema.json"), done), []);
  assert.equal(runner.taskState("gh-412/t3")?.mergedSha, null);
  assert.deepEqual(alice.calls(), ["show --key gh-412/t2 --json --board b1", "show --key gh-412/t3 --json --board b1"]);
});

test("a key with no card is null, and a runner that can't be reached throws", () => {
  const alice = fakeAlice({ "gh-412/t2": "down" });
  const runner = topiaryRunner({ cwd: tmpdir(), cli: alice.cli });
  assert.equal(runner.taskState("gh-412/t9"), null);
  assert.throws(
    () => runner.taskState("gh-412/t2"),
    (e: any) => /Cannot reach Topiary/.test(e.stderr),
  );
});

test("the session runner keeps no task state", () => {
  assert.equal(sessionRunner(() => {}).taskState("gh-412/t1"), null);
});
