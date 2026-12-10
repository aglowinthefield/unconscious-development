import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate } from "../src/json-schema.ts";

const dir = join(import.meta.dirname, "../docs/contract");
const schemas = ["task", "task-state", "verdict"];
const schema = (name: string) => join(dir, `${name}.schema.json`);

// Why each invalid fixture must fail, so one can't pass the test by failing for another reason.
const reasons: Record<string, string> = {
  "task.invalid.no-criteria.json": "/criteria has fewer than 1 items",
  "task.invalid.criterion-without-id.json": "/criteria/0/id doesn't match ^AC[0-9]+$",
  "task.invalid.unknown-contract.json": "/contract is 2, not 1",
  "task.invalid.after-deploy-as-text.json": "/criteria/0/afterDeploy is string, not boolean",
  "verdict.invalid.approve-with-unmet.json": "/: an unmet criterion rules out approve",
  "verdict.invalid.approve-with-blocker.json": "/: a blocker finding rules out approve",
  "verdict.invalid.needs-run-sent-back.json": "/: a needs-run criterion nobody has run means needs_human",
  "verdict.invalid.met-without-evidence.json":
    "/criteria/0: met, unmet and needs-run carry evidence; only after-deploy may leave it empty",
  "verdict.invalid.unknown-category.json": '/findings/0/category is "style", not one of',
  "task-state.invalid.unknown-status.json": '/status is "blocked", not one of',
  "task-state.invalid.approved-with-unmet.json": "/verdict matches none of its anyOf",
  "task-state.invalid.short-sha.json": "/mergedSha doesn't match",
  "task-state.invalid.updated-at-not-a-time.json": "/updatedAt is not a date-time",
};

const fixtures = readdirSync(join(dir, "fixtures"))
  .filter((f) => f.endsWith(".json"))
  .map((file) => {
    const [name, kind] = file.split(".");
    return {
      file,
      name,
      kind,
      errors: validate(schema(name), JSON.parse(readFileSync(join(dir, "fixtures", file), "utf8"))),
    };
  });

test("every schema has valid and invalid fixtures, and every fixture names a schema", () => {
  for (const name of schemas)
    for (const kind of ["valid", "invalid"])
      assert.ok(
        fixtures.some((f) => f.name === name && f.kind === kind),
        `no ${kind} fixture for ${name}`,
      );
  for (const f of fixtures) assert.ok(schemas.includes(f.name) && ["valid", "invalid"].includes(f.kind), f.file);
});

test("valid fixtures pass", () => {
  for (const f of fixtures.filter((f) => f.kind === "valid")) assert.deepEqual(f.errors, [], f.file);
});

test("invalid fixtures fail for the reason they're named after", () => {
  for (const f of fixtures.filter((f) => f.kind === "invalid")) {
    const reason = reasons[f.file];
    assert.ok(reason, `${f.file} has no expected reason in contract.test.ts`);
    assert.ok(
      f.errors.some((e) => e.startsWith(reason)),
      `${f.file}: expected "${reason}", got ${JSON.stringify(f.errors)}`,
    );
  }
});

test("an unmet criterion and a needs-run together still mean needs_human", () => {
  const verdict = JSON.parse(readFileSync(join(dir, "fixtures/verdict.valid.request-changes.json"), "utf8"));
  verdict.criteria.push({ id: "AC1", verdict: "needs-run", evidence: "Archive 30 of 50 orders and count the rows." });
  assert.deepEqual(validate(schema("verdict"), verdict), ["/: a needs-run criterion nobody has run means needs_human"]);
  assert.deepEqual(validate(schema("verdict"), { ...verdict, verdict: "needs_human" }), []);
});

test("the validator refuses a keyword it doesn't implement", () => {
  const file = join(mkdtempSync(join(tmpdir(), "ud-schema-")), "x.schema.json");
  writeFileSync(file, JSON.stringify({ type: "string", maxLength: 3 }));
  assert.throws(() => validate(file, "abcd"), /unsupported schema keyword maxLength/);
});
