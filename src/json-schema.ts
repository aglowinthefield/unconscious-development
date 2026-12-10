import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

// Validates against the JSON Schema (2020-12) keywords docs/contract/ uses, so the contract tests
// and `verdict` need no dependency. A keyword it doesn't implement throws, so a schema can't pass
// unchecked.
type Schema = { [keyword: string]: any };

const ANNOTATIONS = new Set(["$schema", "$id", "title", "description", "$comment", "then"]);
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i;

const typeOf = (v: unknown) =>
  v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;
const isType = (v: unknown, t: string) => (t === "number" ? typeof v === "number" : typeOf(v) === t);
const isObject = (v: unknown): v is Record<string, unknown> => typeOf(v) === "object";
const show = (v: unknown) => JSON.stringify(v);

// Returns one message per problem, each starting with the JSON pointer it's at; [] means valid.
export function validate(schemaFile: string, value: unknown): string[] {
  const dir = dirname(schemaFile);
  const load = (file: string): Schema => JSON.parse(readFileSync(join(dir, file), "utf8"));
  const ok = (s: Schema, v: unknown) => check(s, v, "").length === 0;

  function check(s: Schema, v: unknown, at: string): string[] {
    const here = at || "/";
    const errs: string[] = [];
    for (const [k, x] of Object.entries(s)) {
      switch (k) {
        case "type": {
          const types: string[] = [x].flat();
          if (!types.some((t) => isType(v, t))) errs.push(`${here} is ${typeOf(v)}, not ${types.join(" or ")}`);
          break;
        }
        case "const":
          if (v !== x) errs.push(`${here} is ${show(v)}, not ${show(x)}`);
          break;
        case "enum":
          if (!x.includes(v)) errs.push(`${here} is ${show(v)}, not one of ${x.join(", ")}`);
          break;
        case "required":
          if (isObject(v)) for (const p of x) if (!(p in v)) errs.push(`${here} has no ${p}`);
          break;
        case "properties":
          if (isObject(v)) for (const p of Object.keys(x)) if (p in v) errs.push(...check(x[p], v[p], `${at}/${p}`));
          break;
        case "additionalProperties":
          if (x !== false) throw new Error("only additionalProperties: false is supported");
          if (isObject(v))
            for (const p of Object.keys(v))
              if (!(p in (s.properties ?? {}))) errs.push(`${here} has unknown field ${p}`);
          break;
        case "items":
          if (Array.isArray(v)) v.forEach((item, i) => errs.push(...check(x, item, `${at}/${i}`)));
          break;
        case "contains":
          if (Array.isArray(v) && !v.some((item) => ok(x, item))) errs.push(`${here} has no item matching ${show(x)}`);
          break;
        case "minItems":
          if (Array.isArray(v) && v.length < x) errs.push(`${here} has fewer than ${x} items`);
          break;
        case "minLength":
          if (typeof v === "string" && v.length < x) errs.push(`${here} is shorter than ${x}`);
          break;
        case "minimum":
          if (typeof v === "number" && v < x) errs.push(`${here} is below ${x}`);
          break;
        case "pattern":
          if (typeof v === "string" && !new RegExp(x, "u").test(v)) errs.push(`${here} doesn't match ${x}`);
          break;
        case "format":
          if (x !== "date-time") throw new Error(`unsupported format ${x}`);
          if (typeof v === "string" && !(DATE_TIME.test(v) && !Number.isNaN(Date.parse(v))))
            errs.push(`${here} is not a date-time`);
          break;
        case "$ref":
          errs.push(...check(load(x), v, at));
          break;
        case "anyOf":
          if (!x.some((sub: Schema) => ok(sub, v)))
            errs.push(`${here} matches none of its anyOf: ${x.flatMap((sub: Schema) => check(sub, v, at)).join("; ")}`);
          break;
        case "allOf":
          // A branch with a description is a named rule; report the rule rather than its parts.
          for (const sub of x) {
            const failed = check(sub, v, at);
            if (failed.length) errs.push(...(sub.description ? [`${here}: ${sub.description}`] : failed));
          }
          break;
        case "if":
          if (ok(x, v) && s.then) errs.push(...check(s.then, v, at));
          break;
        case "not":
          if (ok(x, v)) errs.push(`${here} must not match ${show(x)}`);
          break;
        default:
          if (!ANNOTATIONS.has(k)) throw new Error(`unsupported schema keyword ${k}`);
      }
    }
    return errs;
  }

  return check(load(basename(schemaFile)), value, "");
}
