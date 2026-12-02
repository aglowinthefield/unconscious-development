// The Magician, headless: one agent run with the propose skill for each project page. Each stage of
// the skill prints when the agent reaches it, and anything else it does prints as a Jungian aside,
// so a run that takes minutes shows it's alive and where it is. Each page ends with how long it
// took, what it cost and the agent's reply.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { c, no, yes } from "./style.ts";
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
  calls: [tool: string, about: string][]; // tool calls that started, each with the text of its arguments
  reply?: string; // the agent's text so far
  cost?: number; // dollars: this turn's from pi, the whole run's from claude
}

// One line of a harness's JSON stream, reduced to what the progress and the summary need.
function read(harness: Harness, line: string): Told {
  let e: any = {};
  try {
    e = JSON.parse(line) ?? {};
  } catch {
    // not JSON: a harness's own notice, which says nothing about the run
  }
  const call = (tool: unknown, args: unknown): [string, string] => [
    String(tool).toLowerCase(),
    Object.values(args ?? {})
      .filter((v) => typeof v === "string")
      .join(" "),
  ];
  const content: any[] = Array.isArray(e.message?.content) ? e.message.content : [];
  const blocks = (type: string) => content.filter((b) => b?.type === type);
  if (harness === "pi") {
    if (e.type === "tool_execution_start") return { calls: [call(e.toolName, e.args)] };
    if (e.type !== "turn_end") return { calls: [] };
    const text = blocks("text").map((b) => b.text);
    return { calls: [], reply: text.join("").trim(), cost: e.message?.usage?.cost?.total };
  }
  if (e.type === "assistant") return { calls: blocks("tool_use").map((b) => call(b.name, b.input)) };
  if (e.type === "result") return { calls: [], reply: String(e.result ?? "").trim(), cost: e.total_cost_usd };
  return { calls: [] };
}

// The inputs the propose skill reads, each with what a tool call for it mentions. Keep these in
// step with "Refresh the inputs" in skills/propose/SKILL.md.
const INPUTS: [stage: string, mentions: RegExp][] = [
  ["Checking what's waiting and stuck", /\bunconscious next\b/],
  ["Reading open issues", /\bgh issue\b/],
  ["Checking what merged", /\bgh pr\b|\bgit (fetch|log)\b/],
  ["Reading Personas", /\bpersonas\b/],
  ["Reading specs", /\bspecs\b/],
];

// The stages of the skill a tool call belongs to, so progress reads as the skill's steps and not
// as shell commands. A call that fits none, such as a look at the code, gets an aside.
function stages(tool: string, about: string, page: string): string[] {
  const onPage = about.includes(basename(page));
  if (/edit|write/.test(tool)) return onPage ? ["Writing Proposed next"] : [];
  const inputs = INPUTS.filter(([, mentions]) => mentions.test(about)).map(([stage]) => stage);
  return onPage ? ["Reading the page", ...inputs] : inputs;
}

// What the Magician is said to be doing when a tool call fits no stage. None names a member of the
// cast, so "Integrating the shadow" can't be read as a Shadow review.
const ASIDES = [
  "Analyzing dream symbols",
  "Consulting the collective unconscious",
  "Following a synchronicity",
  "Amplifying an archetype",
  "Withdrawing a projection",
  "Circling the mandala",
  "Listening to the anima",
  "Entering active imagination",
  "Holding the tension of opposites",
  "Stirring the alchemical vessel",
  "Taking the night sea journey",
  "Untangling a complex",
  "Paging through the Red Book",
  "Timing a word association",
];

// Deals the asides in a shuffled order, so none repeats until every one has been used.
function dealer(): () => string {
  let deck: string[] = [];
  return () => {
    if (!deck.length)
      deck = ASIDES.map((a) => [Math.random(), a] as const)
        .sort(([x], [y]) => x - y)
        .map(([, a]) => a);
    return deck.pop()!;
  };
}

const took = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};
const spent = (dollars: number) => (dollars ? `, $${dollars.toFixed(2)}` : "");
const progress = (line: string) => process.stderr.write(`${line}\n`);

// One page: run the agent, print each stage it reaches, and check the page changed. Returns what
// went wrong.
async function run(page: ProjectPage, o: Options, aside: () => string): Promise<{ problem: string; cost: number }> {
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
  const reached = new Set<string>();
  for await (const line of createInterface({ input: child.stdout })) {
    const told = read(o.harness, line);
    for (const [tool, about] of told.calls) {
      const fits = stages(tool, about, file);
      if (!fits.length) progress(`  ${c.dim(aside())}`);
      for (const stage of fits) {
        if (!reached.has(stage)) progress(`  ${stage}`);
        reached.add(stage);
      }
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
  const aside = dealer();
  let failed = 0;
  let cost = 0;
  for (const [i, page] of pages.entries()) {
    progress(
      `${i ? "\n" : ""}${c.bold(basename(page.file, ".md"))} ${c.dim(`(${i + 1} of ${pages.length}, ${o.harness})`)}`,
    );
    const r = await run(page, o, aside);
    if (r.problem) failed++;
    cost += r.cost;
  }
  if (pages.length > 1)
    console.log(
      `\npropose: ${pages.length - failed} of ${pages.length} pages written in ${took(Date.now() - started)}${spent(cost)}`,
    );
  return failed ? 1 : 0;
}
