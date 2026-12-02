// The Magician, headless: one agent run with the propose skill for each project page. The agent's
// tool calls print as they happen, so a run that takes minutes shows what it's doing, and each page
// ends with how long it took, what it cost and the agent's reply.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { c, columns, no, pad, yes } from "./style.ts";
import { projectPages, type ProjectPage } from "./status.ts";

type Harness = "pi" | "claude";

interface Options {
  dir: string; // the Now folder
  udRoot: string;
  harness: Harness;
}

// What to type for a page: its file name, which never needs quoting the way a `name:` might.
export const projectNames = (dir: string) => projectPages(dir).map((p) => basename(p.file, ".md"));

function command(page: string, o: Options): [cmd: string, args: string[]] {
  const today = new Date().toLocaleDateString("sv"); // the local date, as 2026-12-02
  const prompt = `Use the propose skill headless. Write Proposed next on the project page ${page}. Today is ${today}.`;
  if (o.harness === "claude") {
    // The prompt goes first, since --add-dir and --allowedTools each take every argument after
    // them. The Now folder sits outside any repo, so Claude needs it named to edit there.
    const allowed = "Read Grep Glob Bash Edit Write Skill";
    const stream = ["--output-format", "stream-json", "--verbose"];
    return ["claude", ["-p", prompt, ...stream, "--add-dir", o.dir, "--allowedTools", allowed]];
  }
  const skill = join(o.udRoot, "skills", "propose");
  return ["pi", ["-p", "--mode", "json", "--no-session", "--skill", skill, "--tools", "read,bash,edit,write", prompt]];
}

interface Told {
  steps: [tool: string, detail: string][]; // tool calls that started
  reply?: string; // the agent's text so far
  cost?: number; // dollars: this turn's from pi, the whole run's from claude
}

// One line of a harness's JSON stream, reduced to what someone watching wants to know.
function read(harness: Harness, line: string): Told {
  let e: any = {};
  try {
    e = JSON.parse(line) ?? {};
  } catch {
    // not JSON: a harness's own notice, which says nothing about a step
  }
  // A tool's first string argument says what it's working on: bash's command, read's and edit's path.
  const step = (tool: unknown, args: unknown): [string, string] => [
    String(tool).toLowerCase(),
    String(Object.values(args ?? {}).find((v) => typeof v === "string") ?? ""),
  ];
  const content: any[] = Array.isArray(e.message?.content) ? e.message.content : [];
  const blocks = (type: string) => content.filter((b) => b?.type === type);
  if (harness === "pi") {
    if (e.type === "tool_execution_start") return { steps: [step(e.toolName, e.args)] };
    if (e.type !== "turn_end") return { steps: [] };
    const text = blocks("text").map((b) => b.text);
    return { steps: [], reply: text.join("").trim(), cost: e.message?.usage?.cost?.total };
  }
  if (e.type === "assistant") return { steps: blocks("tool_use").map((b) => step(b.name, b.input)) };
  if (e.type === "result") return { steps: [], reply: String(e.result ?? "").trim(), cost: e.total_cost_usd };
  return { steps: [] };
}

const took = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};
const spent = (dollars: number) => (dollars ? `, $${dollars.toFixed(2)}` : "");
const progress = (line: string) => process.stderr.write(`${line}\n`);

// One page: run the agent, print its steps, and check the page changed. Returns what went wrong.
async function run(page: ProjectPage, o: Options): Promise<{ problem: string; cost: number }> {
  const file = join(o.dir, page.file);
  const before = readFileSync(file, "utf8");
  const started = Date.now();
  const [cmd, args] = command(file, o);
  const child = spawn(cmd, args, {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, PATH: `${join(o.udRoot, "bin")}:${process.env.PATH}` }, // the skill runs `unconscious next`
  });
  const exit = new Promise<string>((done) => {
    child.on("error", (e) => done(`${cmd} didn't start: ${e.message}`));
    child.on("close", (code, signal) =>
      done(code === 0 ? "" : `${cmd} ${signal ? `stopped on ${signal}` : `exited ${code}`}`),
    );
  });
  let reply = "";
  let cost = 0;
  for await (const line of createInterface({ input: child.stdout })) {
    const told = read(o.harness, line);
    for (const [tool, detail] of told.steps) {
      const one = detail.replaceAll(homedir(), "~").replace(/\s+/g, " ").trim();
      const room = Math.max(20, columns() - 9);
      progress(`  ${c.dim(pad(tool, 6))} ${one.length > room ? `${one.slice(0, room - 1)}…` : one}`);
    }
    if (told.reply) reply = told.reply;
    if (told.cost) cost = o.harness === "pi" ? cost + told.cost : told.cost;
  }
  const problem =
    (await exit) || (readFileSync(file, "utf8") === before ? `${cmd} finished without changing ${file}` : "");
  const time = `${took(Date.now() - started)}${spent(cost)}`;
  progress(`  ${problem ? no(`${problem}, after ${time}`) : yes(`wrote ${file} in ${time}`)}`);
  if (reply) console.log(reply);
  return { problem, cost };
}

// `unconscious propose PROJECT|all`. Returns the exit code.
export async function propose(target: string, o: Options): Promise<number> {
  const pages = projectPages(o.dir, target === "all" ? undefined : target);
  if (!pages.length) {
    const names = projectNames(o.dir);
    console.error(
      names.length
        ? `No project page named ${target} in ${o.dir}.\nProjects: ${names.join(", ")}`
        : `No page in ${o.dir} has repo: in its frontmatter, so there are no projects.`,
    );
    return 2;
  }
  const started = Date.now();
  let failed = 0;
  let cost = 0;
  for (const [i, page] of pages.entries()) {
    progress(
      `${i ? "\n" : ""}${c.bold(basename(page.file, ".md"))} ${c.dim(`(${i + 1} of ${pages.length}, ${o.harness})`)}`,
    );
    const r = await run(page, o);
    if (r.problem) failed++;
    cost += r.cost;
  }
  if (pages.length > 1)
    console.log(
      `\npropose: ${pages.length - failed} of ${pages.length} pages written in ${took(Date.now() - started)}${spent(cost)}`,
    );
  return failed ? 1 : 0;
}
