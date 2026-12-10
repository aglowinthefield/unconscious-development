# Unconscious Development

Unconscious Development (UD) takes a GitHub issue from an approved spec to a reviewed pull request, using a set of agent roles called the cast. You make two calls: you approve the spec, and you merge the result.

## How a change moves through it

1. You open an issue, then write its spec and plan with the Ruler on a `spec/<issue>` branch. Each open question in the spec becomes a PR comment thread, and your reply is written into the spec. The spec can't merge until you answer them all.
2. Merging the spec PR approves it. CI splits the plan into tasks named `gh-<issue>/t1`, `gh-<issue>/t2`, and so on.
3. For each task, a Creator makes the change in its own worktree. A Shadow checks the diff against the spec's acceptance criteria, and a Trickster runs the criteria that reading the code can't settle.
4. You review and merge each task PR. When the last one merges, CI marks the spec built and closes the issue.

A small change skips the spec: its criteria go in the issue body. [Development flow](docs/Development%20flow.md) draws the whole loop.

UD is files and scripts: Personas, specs, and the `bin/unconscious` command. It doesn't depend on any one agent harness, issue tracker, or task runner.

## Try it

You need Node 24, the GitHub CLI logged in, and pi or Claude Code.

To see the reviewer on a PR you already have, run this from that repo:

```sh
~/code/unconscious-development/bin/unconscious review 128
```

The Shadow prints a verdict for each acceptance criterion, with the line of code that settles it. Add `--comment` to post the verdicts on the PR.

To set up a repo and take one change from issue to merged PR, follow the [Quickstart](docs/Quickstart.md). The [Glossary](docs/Glossary.md) explains each name.

## Install the cast

Nothing loads by default. `bin/unconscious enable` installs the roles and skills into every harness on PATH (pi and Claude Code). Add `--harness pi` or `--harness claude` to pick one, and run `bin/unconscious disable` to remove them.

## Commands

Run them from your project's repo. `bin/unconscious help` lists every command, and `bin/unconscious help <command>` shows its options and examples.

| Command | What it does |
| --- | --- |
| `init` | Sets a repo up: `docs/specs/`, a draft Persona, and the CI workflows. Never overwrites a file. |
| `enable`, `disable` | Install or remove the cast in pi and Claude Code. |
| `doctor` | Shows what's installed and which background jobs are on. |
| `schedule tasks\|off` | On the Linux host that runs Topiary, runs `sync-tasks` as a systemd timer, or removes it. |
| `next` | Prints what's waiting on you, stuck, in flight and ready for the current repo. |
| `check-spec` | Checks the specs and plans in `docs/specs/`. With `--pr N`, explains a failure in a PR comment. |
| `spec-to-tasks N` | Turns issue N's plan into tasks, in Topiary if installed, otherwise printed. |
| `on-merge` | After a spec merges, marks its issue `ud:build` and creates its tasks. CI runs it. |
| `questions` | Posts each open question on a spec PR as a review comment, and writes your reply into the spec. The project workflow runs it when a spec PR opens or changes and when someone replies in a question thread; plain-words replies need the `ANTHROPIC_API_KEY` secret. |
| `sync-tasks` | On the host that runs Topiary, makes a card for every `ud:build` issue's tasks. `schedule tasks` runs it. |
| `task-merged` | After the last task PR of an issue merges, marks the spec built and closes the issue. CI runs it. |
| `review N` | The Shadow reviews PR N against its criteria. |
| `verdict` | The Shadow reviews a worktree against a contract Task and prints a contract Verdict, for a runner such as Topiary that takes an external reviewer. |
| `propose PROJECT\|all` | The Magician writes the Proposed next section of a project's Now page: which issues to spec next. It prints each stage the agent reaches. You run it by hand. |

## Skills

`enable` installs these. In pi, `/issue` and `/build` are also slash commands.

- `issue`: starts the spec flow from an issue id, as in `/issue 42`. It opens the `spec/<issue>` worktree and makes the session that domain's Ruler.
- `spec`: writes the acceptance criteria, as issue criteria for a small change or as a spec and plan.
- `build`: builds an approved spec's next task in this session, as in `/build 42`. It sends a Creator, a Shadow, and a Trickster, then opens the task's PR. Use it instead of Topiary cards.
- `persona`: drafts a domain's Persona from the code, and promotes the invariants that reviews propose.
- `propose`: the Magician. Proposes which issues to spec next, in the Proposed next section of a Now page.

## CI workflows

`init` copies both into the project repo's `.github/workflows/`.

- `workflows/unconscious.yml` runs `check-spec` on spec PRs and creates tasks when a spec merges.
- `workflows/unconscious-tasks.yml` closes out the issue when its last task PR merges. It runs on every push to the default branch, not only pushes that touch `docs/`, so it's a separate file.

## Comment templates

The comments UD posts come from `templates/comments/`. To change one, copy it to `~/.config/unconscious/comments/` (or `$UD_COMMENT_TEMPLATES`) and edit the copy. In a template, `{{card}}` is a tarot card image drawn at random for each comment, and `{{card_name}}` is its name.

## The cast

| Card | Archetype | Role |
| --- | --- | --- |
| <img src="assets/tarot/RWS_Tarot_21_World.jpg" width="80" alt="The World"> | Self | You. Approves specs and merges. |
| <img src="assets/tarot/RWS_Tarot_01_Magician.jpg" width="80" alt="The Magician"> | Magician | The `propose` skill. Reads a project's issues, Personas and specs, and proposes which issues to spec next. Runs only when you ask. |
| <img src="assets/tarot/RWS_Tarot_04_Emperor.jpg" width="80" alt="The Emperor"> | Ruler | `lead`. Holds one domain's Persona, dispatches, writes specs, makes small changes. |
| <img src="assets/tarot/RWS_Tarot_00_Fool.jpg" width="80" alt="The Fool"> | Explorer | `explorer`. Reads anything, returns paths and lines, answers questions. |
| <img src="assets/tarot/RWS_Tarot_03_Empress.jpg" width="80" alt="The Empress"> | Creator | `creator`. Changes files, runs tests, reports. |
| <img src="assets/tarot/RWS_Tarot_18_Moon.jpg" width="80" alt="The Moon"> | Shadow | `shadow`. Sees what the Creator did not want seen; returns per-criterion verdicts with evidence. |
| <img src="assets/tarot/RWS_Tarot_Swords_07.jpg" width="80" alt="Seven of Swords"> | Trickster | `trickster`. Runs the criteria the Shadow marked `needs-run` and tries to make them fail. |
| <img src="assets/tarot/RWS_Tarot_02_High_Priestess.jpg" width="80" alt="The High Priestess"> | Persona | `docs/personas/<domain>.md`. The file any archetype reads first to become a specialist in that domain. |

Card images: Rider-Waite deck, 1909, public domain, via Wikimedia Commons.

## Docs

- [Quickstart](docs/Quickstart.md): one change from issue to merged PR.
- [Glossary](docs/Glossary.md): what each name means.
- [Development flow](docs/Development%20flow.md): the full loop as a diagram.
- [Contract](docs/contract/README.md): the Task, TaskState and Verdict schemas UD and Topiary exchange.
- [Unconscious Development](docs/Unconscious%20Development.md): the design doc. Decisions leave it as they get their own file under `docs/`.

## Working on UD

Node 24, no runtime dependencies. Run `npm test` for the tests. Each command's help lives in `src/help.ts`, and a new command needs an entry there or the tests fail.
