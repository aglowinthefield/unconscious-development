import { c, columns, pad, paint } from "./style.ts";

// Every command `unconscious` knows, and the help it prints. Adding a command means adding an entry
// here; the bash entry point and src/cli.ts route `help`, `-h` and unknown commands through it.

export type Command = {
  name: string;
  group: Group;
  args?: string;
  summary: string;
  usage?: string[]; // extra forms, after `unconscious <name> <args>`
  details?: string;
  options?: [flag: string, what: string][];
  examples?: [cmd: string, what: string][];
  env?: string[]; // names from ENV this command reads
  aliases?: string[]; // old names that still run it, with a notice on stderr
};

export const GROUPS = ["Set up", "Specs and tasks", "Cast on demand"] as const;
type Group = (typeof GROUPS)[number];

const ROOT_REPO: [string, string][] = [
  ["--root DIR", "the project repo (default: the current directory)"],
  ["--repo OWNER/NAME", "the GitHub repo (default: from the origin remote)"],
];

export const COMMANDS: Command[] = [
  {
    name: "init",
    group: "Set up",
    args: "[--domain NAME]",
    summary: "set a repo up: docs, CI workflows, a Persona",
    details:
      "Run it from your project's repo. Creates docs/specs/, a draft Persona for the domain, and the CI workflows pinned to this checkout's commit. It never overwrites a file.\nOn a terminal with no --domain, it asks for the domain and its owner, lists the files, and asks before writing them.",
    options: [
      ["--domain NAME", "draft docs/personas/NAME.md, and ask nothing"],
      ["-y, --yes", "ask nothing"],
      ["--root DIR", "the project repo (default: the current directory)"],
      ["--dry-run", "say what it would create, write nothing"],
    ],
    examples: [
      ["unconscious init", "answer a few questions"],
      ["unconscious init --domain billing", "set up a repo whose first domain is billing"],
    ],
  },
  {
    name: "enable",
    group: "Set up",
    args: "[--harness pi|claude]",
    summary: "install the cast into pi and Claude Code",
    details:
      "pi: links docs/roles/*.md into ~/.pi/agent/agents/unconscious and skills/* into ~/.agents/skills and prompts/*.md into ~/.pi/agent/prompts, hides pi-subagents' builtin presets and turns off billion-context's acp_delegate.\nclaude: writes the roles into ~/.claude/agents and links skills/* into ~/.claude/skills.\nClaude Code gets copies, so run enable again after pulling role changes.\nIt touches only what it owns, so running it twice is safe. Changes apply to new sessions.",
    options: [
      ["--harness pi|claude", "which harness to install into (default: each one on PATH, or pi if neither is)"],
    ],
    examples: [
      ["unconscious enable", "install into every harness on PATH"],
      ["unconscious enable --harness pi", "install into pi only"],
      ["unconscious enable --harness claude", "install into Claude Code"],
    ],
  },
  {
    name: "disable",
    group: "Set up",
    args: "[--harness pi|claude]",
    summary: "remove what enable installed",
    options: [["--harness pi|claude", "which harness to remove from (default: both)"]],
  },
  {
    name: "doctor",
    group: "Set up",
    summary: "show what's installed and scheduled",
    details:
      "For pi and Claude Code: which roles and skills enable installed, and for pi the settings it changed. Then which schedule jobs are on, how often they run and where they log.\nIts old name, status, still runs it and prints a notice naming doctor.",
    aliases: ["status"],
  },
  {
    name: "schedule",
    group: "Set up",
    args: "tasks|off",
    summary: "run the background jobs with systemd",
    details:
      "`tasks` runs sync-tasks every 5 minutes, on the Linux host that runs Topiary, and removes any jobs an older version scheduled. The job keeps the PATH and Now folder of the shell that turned it on. `off` removes it, and any jobs an older version scheduled. With no argument, says what's on.",
    examples: [
      ["unconscious schedule tasks", ""],
      ["journalctl --user -u unconscious-sync-tasks", "watch a job"],
    ],
    env: ["UD_NOW_DIR"],
  },
  {
    name: "check-spec",
    group: "Specs and tasks",
    args: "[FILE...]",
    summary: "check the specs and plans in docs/specs/",
    usage: ["--pr N [--repo O/R]", "--issue N [--repo O/R]"],
    details:
      "With --pr it also keeps one comment on the PR saying why the check fails, and rewrites it once it passes; the workflow runs it that way. With --issue it checks a trivial issue's criteria instead.",
    options: [
      ["--pr N", "explain the result in a comment on PR N"],
      ["--issue N", "check issue N's criteria"],
      ...ROOT_REPO,
      ["--dry-run", "with --pr, print the comment instead of posting it"],
    ],
    examples: [
      ["unconscious check-spec", "check the whole repo"],
      ["unconscious check-spec docs/specs/billing/refunds.md", "check one spec"],
    ],
  },
  {
    name: "next",
    group: "Specs and tasks",
    args: "",
    summary: "what's waiting on you, stuck, in flight and ready",
    details:
      "Reads this repo's open PRs and ud: labelled issues from GitHub, the specs on origin/main, and, when the topiary CLI is on the path, each approved spec's tasks with their card's status and verdict, and the board's task cards that aren't done. Prints them under Waiting on you, Stuck, In flight, Ready and Topiary, then the last CI run on main.",
    options: [["--board ID", "the Topiary board"], ...ROOT_REPO],
    examples: [["unconscious next", ""]],
  },
  {
    name: "spec-to-tasks",
    group: "Specs and tasks",
    args: "ISSUE",
    summary: "turn an issue's plan into tasks",
    details:
      "Tasks are keyed gh-N/t1, gh-N/t2… They go to Topiary when the topiary CLI is on the path, else they're printed for you to start in a session. Refuses unless the issue is labelled ud:build and its spec is approved and passes check-spec.",
    options: [
      ["--runner topiary|session", "where tasks go (default: topiary if installed)"],
      ["--board ID", "the Topiary board"],
      ...ROOT_REPO,
      ["--dry-run", "show the tasks, skip the state checks"],
    ],
    examples: [["unconscious spec-to-tasks 42 --dry-run", "preview issue 42's tasks"]],
  },
  {
    name: "on-merge",
    group: "Specs and tasks",
    args: "--base SHA",
    usage: ["--base SHA --head SHA"],
    summary: "after a spec merges, start its issue's tasks",
    details:
      "The CI workflow runs it on every push to main. Each approved spec the merge touched moves its plan's issue to ud:build, then runs spec-to-tasks on it.",
    options: [
      ["--base SHA", "the commit before the merge"],
      ["--head SHA", "the merge (default: HEAD)"],
      ["--runner topiary|session", ""],
      ["--board ID", ""],
      ...ROOT_REPO,
    ],
  },
  {
    name: "sync-tasks",
    group: "Specs and tasks",
    args: "[PROJECT]",
    summary: "make Topiary cards for every ud:build issue's tasks",
    details:
      "For the host that runs Topiary, since CI runners can't reach it. For each project page whose path: is a Topiary board, reads docs/specs from origin/main and runs spec-to-tasks on every open ud:build issue. A task that already has a card, or that an open or merged PR names, gets none; a task waiting on one with an open PR waits for a later run. An issue gets one comment naming the cards a run created. Cards start in Ready, so a board with pickup on starts them. `schedule tasks` runs it every 5 minutes.",
    options: [
      ["--dir DIR", "the Now folder"],
      ["--dry-run", "list the cards it would create; create and comment nothing"],
      ["--triage", "create cards in Triage, where pickup never starts them, as for a backlog"],
    ],
    env: ["UD_NOW_DIR", "DEV_VAULT"],
    examples: [["unconscious sync-tasks Orders --dry-run", "what one project would get"]],
  },
  {
    name: "questions",
    group: "Specs and tasks",
    args: "[PROJECT]",
    summary: "ask spec PRs' open questions, apply replies",
    usage: ["--pr N [--repo O/R]"],
    details:
      "Posts each open marker on a spec PR as a review comment, once, and turns a reply in that thread into the text that replaces the marker, committed to the PR branch. Plain replies are read by a small model; a reply in quotes or backticks goes in as written. A reply that asks back or is unclear changes nothing, and a later reply corrects the answer. A marker can be a short slot with the full question in a `> **Open:**` note on the line below; the answer removes the note. With no PR or project it reads every project with a Now page. The project workflow runs it for one PR when a spec PR opens or changes and when someone replies in a question thread.",
    options: [
      ["--pr N", "only PR N"],
      ["--dir DIR", "the Now folder"],
      ["--repo O/R", ""],
      ["--dry-run", "say what it would post and commit"],
    ],
    env: ["UD_SELF", "UD_INTERPRETER_MODEL", "UD_NOW_DIR"],
  },
  {
    name: "task-merged",
    group: "Specs and tasks",
    args: "--pr N | --head SHA [--base SHA] | --sweep",
    summary: "after a task merges, close out its issue",
    details:
      "When every task of the issue has merged, sets the spec to built, removes its plan, and closes the issue, or moves it to ud:verify when the spec has after-deploy criteria. Pushes the spec change to the base branch, or opens a PR when the branch refuses. With --via-pr it always opens the PR, from a scratch worktree, so the checkout it runs in is never touched. The PR's title is a conventional commit, docs(<domain>): mark the <name> spec built. On GitHub, set UD_PR_TOKEN to open it with a token whose PRs run checks; one opened with Actions' GITHUB_TOKEN runs none. A task has merged when a merged PR names its key, its plan box is ticked, or, when the topiary CLI is on the path, its card has a merge commit; so on the Topiary host --sweep also finishes issues whose tasks merged on a local board, with no PR.",
    options: [
      ["--pr N", "the task PR that merged"],
      ["--head SHA", "instead of --pr: every PR merged in a push, up to this commit"],
      ["--base SHA", "with --head: the commit before the push (default: just --head)"],
      ["--sweep", "instead: check every open ud:build and ud:human issue, finishing any a push missed"],
      ["--branch B", "where the spec change goes (default: the current branch)"],
      ["--via-pr", "always land the spec change through a PR, never a direct push"],
      ["--title T", "that PR's title, with {domain} and {name} filled in"],
      ["--body-tail FILE", "appended to that PR's body, for a repo's required PR sections"],
      ...ROOT_REPO,
      ["--dry-run", "say what it would do"],
    ],
    env: ["UD_PR_TOKEN"],
  },
  {
    name: "review",
    group: "Cast on demand",
    args: "PR [--comment]",
    summary: "the Shadow reviews a PR against its criteria",
    details:
      "Runs headless in a temporary worktree, against the criteria in the PR or its linked issues, or the ones the PR claims when nobody wrote any. A first try that needs no setup.",
    options: [["--comment", "post the verdicts on the PR"]],
    examples: [
      ["unconscious review 128", "print the verdicts"],
      ["unconscious review 128 --comment", "and post them"],
    ],
    env: ["UD_HARNESS"],
  },
  {
    name: "verdict",
    group: "Cast on demand",
    args: "--worktree PATH --base REF --task FILE",
    summary: "the Shadow reviews a worktree against a Task, as a Verdict",
    details:
      "An external reviewer for a runner such as Topiary. Reads the Task (docs/contract/task.schema.json) and the Persona its body names, as that Persona is at REF. Runs the Shadow headless in PATH against the Task's criteria and the Persona's invariants. The change is the working tree against its merge base with REF, so uncommitted and untracked work counts. A criterion marked after deploy gets after-deploy without a review.\nCriteria the Shadow marks needs-run go to a Trickster when the harness has one: pi always does, and Claude Code does once enable --harness claude has installed it. Otherwise they stay needs-run and the verdict is needs_human.\nPrints one Verdict (docs/contract/verdict.schema.json) on stdout and exits 0. The overall verdict follows from the criteria and findings, by the contract's rules. The agents can't push from PATH. If either changes a file, HEAD or the branch there, it prints no Verdict and exits 1, naming what changed. Any other failure exits non-zero with the reason on stderr.",
    options: [
      ["--worktree PATH", "the checkout holding the change"],
      ["--base REF", "what the change is reviewed against, such as origin/main"],
      ["--task FILE", "the Task, as contract JSON"],
    ],
    examples: [["unconscious verdict --worktree . --base origin/main --task task.json", "print the Verdict"]],
    env: ["UD_HARNESS"],
  },
  {
    name: "propose",
    group: "Cast on demand",
    args: "PROJECT|all",
    summary: "the Magician proposes what to spec next",
    details:
      "Runs the Magician headless on one project's Now page, or with `all` on each project page in turn, one agent run per page. It writes the page's Proposed next section: one issue to do next and up to four more, chosen from the repo's open issues, Personas, specs and what `next` prints. Nothing schedules it.\nWhile it runs, it prints each stage as the agent reaches it: reading the page, checking what's waiting and stuck, reading open issues, checking what merged, reading Personas and specs, writing Proposed next. Anything else the agent does prints as a Jungian aside, such as \"Analyzing dream symbols\"; those are for fun and mean only that it's still working. On a terminal the newest line turns a moon beside the run's clock until the next line settles it; piped, each line prints once. Each page ends with how long it took, what it cost and the agent's Do next. Progress goes to stderr and the Do next to stdout. It exits 1 if an agent fails or leaves its page unchanged.\nWith no argument, prints its usage and the projects it found.",
    examples: [
      ["unconscious propose my-project", "write 🌀 Now/my-project.md"],
      ["unconscious propose all", "every project page, one after another"],
    ],
    env: ["UD_HARNESS", "UD_NOW_DIR", "DEV_VAULT"],
  },
];

export const ENV: Record<string, string> = {
  UD_HARNESS: "pi or claude: who runs the headless commands (default: pi)",
  UD_PR_TOKEN: "GitHub token that opens task-merged's PR, so its checks run (default: the ambient gh token)",
  UD_NOW_DIR: "the 🌀 Now folder (default: $DEV_VAULT/🌀 Now)",
  DEV_VAULT: "the Obsidian vault the Now folder is in",
  UD_SELF: "logins whose replies count (default: anyone with a stake in the repo)",
  UD_INTERPRETER_MODEL: "the model that reads replies to questions",
};

// The cast as a row of tarot cards, coloured night to dawn, each with its role's name below.
const CARDS: [role: string, numeral: string, glyph: string][] = [
  ["Self", "XXI", "◯"],
  ["Magician", "I", "∞"],
  ["Ruler", "IV", "♔"],
  ["Explorer", "0", "✧"],
  ["Creator", "III", "♀"],
  ["Shadow", "XVIII", "☾"],
  ["Trickster", "7", "†"],
  ["Persona", "II", "◐"],
];
const SHADES = [61, 98, 134, 140, 176, 175, 181, 223];
const CARD = 7;

const center = (s: string, w: number) => {
  const l = Math.floor((w - s.length) / 2);
  return " ".repeat(Math.max(0, l)) + s + " ".repeat(Math.max(0, w - l - s.length));
};

// Names are wider than a card, so they alternate between two lines, centred under their card.
function names(parity: number): string {
  let line = "",
    plain = 0;
  CARDS.forEach(([role], i) => {
    if (i % 2 !== parity) return;
    const start = 2 + i * CARD + Math.floor((CARD - role.length) / 2);
    line += " ".repeat(Math.max(0, start - plain)) + paint(`38;5;${SHADES[i]}`)(role);
    plain = Math.max(plain, start) + role.length;
  });
  return line;
}

export function banner(): string {
  const row = (f: (n: string, g: string) => string) =>
    "  " + CARDS.map(([, n, g], i) => paint(`38;5;${SHADES[i]}`)(f(n, g))).join("");
  return [
    row(() => "╭─────╮"),
    row((n) => `│${center(n, 5)}│`),
    row(() => "│     │"),
    row((_, g) => `│  ${g}  │`),
    row(() => "│     │"),
    row(() => "╰─────╯"),
    names(0),
    names(1),
    "",
    "  " + c.bold("u n c o n s c i o u s") + c.dim("   d e v e l o p m e n t"),
    "  " + c.dim("A cast of agents takes an issue from approved spec to reviewed diff."),
  ].join("\n");
}

const signature = (cmd: Command) => `${cmd.name}${cmd.args ? ` ${cmd.args}` : ""}`;

export function overview(): string {
  const width = Math.max(...COMMANDS.map((cmd) => signature(cmd).length)) + 2;
  const out = [banner(), "", `${c.head("Usage")}  unconscious ${c.cmd("<command>")} ${c.arg("[options]")}`];
  for (const g of GROUPS) {
    out.push("", c.head(g));
    for (const cmd of COMMANDS.filter((x) => x.group === g)) {
      const sig = signature(cmd);
      const [first, ...more] = wrap(cmd.summary, Math.max(30, columns() - width - 2));
      out.push(`  ${c.cmd(cmd.name)}${c.arg(pad(sig.slice(cmd.name.length), width - cmd.name.length))}${first}`);
      for (const l of more) out.push(" ".repeat(width + 2) + l);
    }
  }
  out.push(
    "",
    c.head("More"),
    `  unconscious help ${c.cmd("<command>")}${" ".repeat(Math.max(1, width - 26))}options and examples for one command`,
    `  ${pad("docs/Quickstart.md", width)}one change from issue to merged PR`,
    `  ${pad("docs/Glossary.md", width)}what each name means`,
  );
  return out.join("\n");
}

export function commandHelp(name: string): string | undefined {
  const cmd = commandFor(name);
  if (!cmd) return undefined;
  const out = [`${c.cmd(`unconscious ${cmd.name}`)}  ${cmd.summary}`, "", c.head("Usage")];
  out.push(`  unconscious ${cmd.name}${cmd.args ? ` ${c.arg(cmd.args)}` : ""}`);
  for (const u of cmd.usage ?? []) out.push(`  unconscious ${cmd.name} ${c.arg(u)}`);
  if (cmd.details)
    out.push(
      "",
      ...cmd.details
        .split("\n")
        .flatMap((p, i) => [...(i ? [""] : []), ...wrap(p, Math.min(columns(), 100) - 4).map((l) => `  ${l}`)]),
    );
  const table = (title: string, rows: [string, string][], color: (s: string) => string) => {
    const w = Math.max(...rows.map((r) => r[0].length)) + 2;
    out.push("", c.head(title), ...rows.map(([a, b]) => `  ${color(pad(a, w))}${b}`.trimEnd()));
  };
  if (cmd.options?.length) table("Options", cmd.options, c.arg);
  if (cmd.env?.length)
    table(
      "Environment",
      cmd.env.map((e) => [e, ENV[e] ?? ""]),
      c.arg,
    );
  if (cmd.examples?.length) {
    out.push("", c.head("Examples"));
    const w = Math.max(...cmd.examples.map((e) => e[0].length)) + 3;
    for (const [ex, what] of cmd.examples) out.push(`  ${c.dim("$")} ${what ? pad(ex, w) + c.dim(`# ${what}`) : ex}`);
  }
  return out.join("\n");
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

// The command with this name or old name.
export const commandFor = (name: string) => COMMANDS.find((x) => x.name === name || x.aliases?.includes(name));

// The closest command name, for a typo.
export function suggest(name: string): string | undefined {
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const best = COMMANDS.map((x) => ({ name: x.name, d: dist(name, x.name) })).sort((a, b) => a.d - b.d)[0];
  return best && best.d <= Math.max(2, Math.floor(name.length / 3)) ? best.name : undefined;
}

// `unconscious help [command]`, and what an unknown command prints. Returns the exit code.
export function help(args: string[]): number {
  const [name] = args;
  if (!name) {
    console.log(overview());
    return 0;
  }
  const text = commandHelp(name);
  if (text) {
    console.log(text);
    return 0;
  }
  const near = suggest(name);
  console.error(
    `unconscious: Unknown command: ${name}.${near ? ` Did you mean ${near}?` : ""} Run unconscious help to see them all.`,
  );
  return 2;
}
