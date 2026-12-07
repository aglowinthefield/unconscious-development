---
status: proposed
decided: 2026-11-10
revised: 2026-11-12
scope: cross-project (Silk, impression, alice)
supersedes:
  - "[[Agent team design]]"
  - "[[Agent team compositions]]"
  - "[[Agent team compositions (archetypes)]]"
---

%%Work that happens below your attention, surfaced to you only at approval points. I hate this line. Let's not add sales pitches in this doc.%%
%% @agent 2026-11-11: removed the line; the doc opens with the interview sentence %%
Settled by interview on 2026-11-10 ([[Interview 2026-11-10|transcript]]; footnotes point at the question), reframed around a cast of Jungian archetypes on 2026-11-11. Nothing below is built. Read it, annotate what is wrong (`<leader>ya`), and the build order at the end starts after that.

> **Out of date in places.** [[Who owns what]] is current where the two differ. State labels are now `ud:spec`, `ud:build`, `ud:human`, and `ud:verify`. The questions bot and `draft` are gone. The Magician, Now pages, vault mirror, and timers are parked.

Written for you, not for agents. Agents get smaller documents derived from this one: role prompts, skills, Personas, PROJECT.md files.

## The shape

%%We have the interview archived somewhere right? Do we need these Qn markers everywhere? Could we put the transcript in a different doc and link to it via footnote links?%%
%% @agent 2026-11-11: transcript exported from the pi session to archive/Interview 2026-11-10.md; every Qn is now a footnote linking to that question's heading %%
An agent is three layers[^Q1]. Any one alone collapses the other two.

1. a skill: the method, portable, in this repo
2. a role: a subagent definition that loads the skill, in this repo
3. a place it runs: a vessel, an agent session in any terminal, or a scheduled headless run

None of the three is tied to one harness. Skills follow the Agent Skills spec, roles are subagent definitions in whatever form the harness reads, the run place is a session or a vessel. Pi is the harness today; the design must survive swapping it. `herdr` is one way to open and watch sessions, not a requirement.

%%We don't want strict reliance on GitHub for this flow. I'm also nervous about unbounded growth of the docs/specs folder. We've had thousands of pull requests the past few months and most of those specs are going to be useless almost immediately (e.g. typos, changing constant values, net additions). %%
%% @agent 2026-11-11: tracker is now an interface (issue, domain, state) with GitHub as today's implementation; specs are tiered, so trivial work carries its criteria in the issue and never gets a file; merged specs are pruned %%
Work starts only from approved acceptance criteria. Where they live depends on the work. A trivial change (typo, constant, copy, a net addition with no design) carries its criteria in the issue, and its task is made from the issue. Work that needs design creates or edits the spec for the behaviour it changes, in `docs/specs/`, merged by PR; the merge sets the issue's state, and a script generates the tasks from it. You are the single approver. Once a spec is approved its tasks dispatch themselves; nothing dispatches without one[^Q5] (revised 2026-11-12).

The tracker is an interface, not a tool: an issue has a domain, a state, and acceptance criteria, and the scripts read and write those through one thin adapter. GitHub Issues is today's implementation, the same way Pi is today's harness.

A vessel is where one task is worked, after the alchemists' sealed *vas* that Jung read as the container of the work: one agent session, in one fresh worktree, sealed from the others, its result taken out for review. The runner that provides vessels is an interface too, with four verbs: start a task in a fresh worktree, make one task depend on another, report a finished task for review, retry a task in the same session. A plain agent session started by hand is a runner; Alice is today's. Vessel is the name on paper. Scripts, prompts and the runner adapter say task.


## The cast

Jung named the Self, Shadow, Persona, Trickster, and a few others. The Explorer, Sage, Ruler, Creator, and Magician come from Pearson and Mark's later twelve-archetype wheel. Both are used, labelled.

| Archetype | Source  | On the wire        | May                                                                                      | Must not                                        |
| --------- | ------- | ------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Self      | Jung    | you                | approve specs and merges                                                                 | be delegated                                    |
| Magician  | Pearson | `chief`            | read every `PROJECT.md` and `🌀 Now/` page, propose which issues to spec next | write specs or code, start vessels              |
| Ruler     | Pearson | `ruler`            | hold one domain's Persona, dispatch, write specs, make small changes[^Q34]               | push, open PRs, hand-write ready tasks          |
| Explorer  | Pearson | `explorer`         | read anything, return paths and lines, answer questions                                  | write                                           |
| Sage      | Pearson | `sage`             | propose steps and order, with a reason                                                   | choose and then pretend to compare              |
| Creator   | Pearson | `creator`          | change files, run tests, report                                                          | review its own work                             |
| Shadow    | Jung    | `shadow`           | see what the Creator did not want seen; return per-criterion verdicts with evidence      | see the Creator's reasoning. Fresh context only |
| Trickster | Jung    | `trickster`        | run the criteria the Shadow marked `needs-run` and try to make them fail                 | judge code it has not run                       |
| Persona   | Jung    | `docs/personas/<domain>.md` | hold one domain's context: what it refuses, what it costs, where its files are, how to run it | be dispatched. A file, read first by whoever works in the domain                 |

%%We should be more clear about what a charter is, and maybe decide if there are alternative names that are more Jungian for it to match. Even I'm not totally clear where a charter lives or what it does.%%
%% @agent 2026-11-11: charter is gone; the Persona is the file, docs/personas/<domain>.md, and this paragraph now says what it holds, who reads it, who writes it %%
Archetypes are generic; a Persona makes them specialists[^Q2][^Q15]. The Persona is the one cast member that is a file rather than a role: `docs/personas/<domain>.md`, one per domain, in the repo it describes. Whoever works in that domain reads it first, so the mobile Ruler and the mobile Creator are the plain Ruler and Creator wearing `docs/personas/mobile.md`. Flexibility comes from the Persona, not from more roles[^Q6][^Q24]: a thin Persona behaves like a Sage, a rich one like a specialist.

A Persona holds: owner; scope (which agent-map areas); invariants (what this domain refuses, each with an id such as `orders/I3`); standing questions; cost model; key files; recent decisions (ADR links); how to run things here (which db-tests, which device, which dashboard; the Trickster's setup source). An Explorer drafts it from the repo's existing docs; you and a Ruler edit the invariants and standing questions; it changes by PR like any other file.

%%No need for this.%%
%% @agent 2026-11-11: removed the oracle paragraph %%

Archetype names are the wire names too (decision 5): `shadow`, `creator` and the rest are what you dispatch, so a transcript shows which role ran. The role files live in [[Roles]], and `bin/unconscious enable|disable` switches the cast on and off.

### Boundaries

A boundary earns its place only when one of these differs across it. Domain, repo, and task size never qualify; the Persona carries those.

| Criterion         | Splits                                                                          |
| ----------------- | ------------------------------------------------------------------------------- |
| Write permission  | Creator from Explorer, Sage, Shadow                                             |
| Output contract   | Shadow (verdicts) from Explorer (paths) from Trickster (pass or fail)           |
| Context isolation | Shadow from Creator. Sage from Explorer, when sequenced                         |
| Authorization     | Self from everyone. Ruler and Magician stop at proposing                        |
| Model tier        | Ruler and Magician on the strongest model; Creator and Explorer on `auto`[^Q29] |

Explorer and Sage differ only on output contract when dispatched alone. They earn separate existence when sequenced: the Sage plans on the Explorer's facts rather than on facts it chose to look for. Ruler and Sage both propose; the Sage proposes a plan for one task, the Ruler proposes within a domain's law with the Self in the room. Shadow and Trickster are the only two roles whose isolation is enforced by something other than a prompt: a fresh delegate context, a separate vessel.

### Three global rules

No tool is a dependency except files and scripts. The contract is Markdown (Personas, `PROJECT.md`, specs, `🌀 Now/` pages, `AGENTS.md`), skills, and scripts (`check-spec`, `spec-to-tasks`, the label workflow). Everything runs from a plain agent session or a vessel on any runner. herdr may add a tab or shortcut on top; Pi is the harness today; neither may be named in a charter, spec, or skill. Role prompts are the one place a harness's delegation tool appears, and the file to rewrite if the harness changes.

The cast owns the subagent namespace. Any harness or extension that ships its own subagent presets competes for the same names and delegation surface. Those presets get disabled or overridden so only the cast is reachable.

No bare ids. The first time any output a person reads names a criterion or task (`AC13`, `t5`), it says what that is in a few words, and where Markdown renders it links the id to its line in the spec on GitHub. The reader shouldn't have to open the spec to follow a reply, a page, or a PR body.


### Dispatch and interrupts

Approving the spec is the last thing you do before something is ready. Merging a spec and plan flips the issue to `ready-for-agent`, and the same merge job runs `spec-to-tasks`; the runner starts the vessels, and each Creator, Shadow and Trickster runs without you. Nothing dispatches itself without an approved spec, and nothing else needs your yes.

The loop interrupts you for two things only:

- Ready: every task of a spec has passed its Shadow, and its Trickster where one was needed. One notice per spec, not per task, with the diffs, verdict arrays and verify results.
- Stuck: a vessel cannot continue without you. A criterion or invariant still `unmet` after one retry, an after-deploy criterion that fails or can't run, the plan's `budget_usd` spent, or a gap the spec does not cover. The vessel stops and asks rather than guessing; a gap in the spec comes back as a `[NEEDS CLARIFICATION]` on a spec PR.

No proposals, digests or progress pings reach you unasked. How the notice travels (the tracker, a chat message, the runner's own notification) is a setting in `PROJECT.md`.

To see how things are going, you look. The status page, `🌀 Now/<project>.md`, is regenerated by a script on every stage change: each approved spec, its tasks, where each one is (making, Shadow, Trickster, ready, stuck), and spend against budget. It is built from the tracker and the runner, needs no agent, and is the same every time for the same state. The runner's own board shows the vessels in more detail.

The Magician has one job left: proposing which issues to spec next, the one point before work where your attention is needed anyway. Its proposals go in a section of the status page and never interrupt you.

## A feature ticket, walked

Ticket: silk-remix #412, "Bulk archive from the orders list", labelled `domain:orders`, `needs-spec`.

```
 Magician ──proposes──▶ Self ──yes──▶ Ruler session (spec/412)
                                       │  Explorer ──facts──▶ Sage ──shape──▶ Ruler + Self write spec
                                       ▼
                              PR, check-spec, Self merges (approval 1)
                                       │  merge job: label flips, spec-to-tasks
                                       ▼
                              Creator vessel ──▶ Shadow (fresh) ──▶ Trickster vessel (needs-run only)
                                       │
                                       ▼
                              ready notice ──▶ Self merges (approval 2)
                                       │  merge job: spec built; issue closed, or verifying
                                       ▼
                              deploy + window ──▶ Trickster vessel (after-deploy only) ──▶ issue closed
```

%%Not sure what headless, morning really is. There should be a general trigger for these. Needs to be more abstract but also defined. %%
%% @agent 2026-11-11: replaced with "on a trigger" and added a Triggers paragraph after the two global rules; three kinds, no infrastructure %%
1. Noticing. Magician. It reads `PROJECT.md`, open issues and the status page, and adds a proposal to the page: #412 is small, the orders Persona exists, spec it next.
2. Choosing. Self. When you next look at the page you pick #412 and open a spec session. Not an authorization; nothing runs yet.
3. Spec. Self and Ruler, together. Interactive session on `spec/412`. The Ruler wears `docs/personas/orders.md`. It sends an Explorer for the facts (where the list query lives, how single archive works, whether a soft-delete flag exists). It sends a Sage for the shape (client loop, one mutation, or background job; recommends one, with a reason). You argue with the Ruler, pick the mutation, and no spec for bulk archive exists yet, so the Ruler writes `docs/specs/orders/bulk-archive.md` with acceptance criteria and a setup note, and beside it `bulk-archive.plan.md` with the chosen mutation, the Sage's reason, and the tasks. A later issue that changes bulk archive edits the spec and gets a new plan. PR opened, `check-spec` passes, you merge. First authorization point. The merge job flips the label to `ready-for-agent`.
4. Tasks. The merge job. `spec-to-tasks` turns the plan into tasks and the runner starts them. One task, one Creator vessel; the task body names the Persona path and the criteria.
5. Making. Creator with Shadow. The runner starts a session in a fresh worktree. The Creator reads the Persona, implements, runs tests. Before reporting it summons a Shadow with the criteria copied from the task body. The Shadow returns a [Verdict](contract/README.md#verdict) with one entry per criterion: the 500-id limit `met`, the audit-log entry `met`, "list shows 20 after archiving 30" `needs-run`. The Creator reports with the Verdict attached. The vessel reaches Review.
6. Verifying. Trickster. Because one criterion is `needs-run`, a dependent vessel gets that criterion and the setup note: seed 50 orders, archive 30, assert the list shows 20. Pass or fail, nothing else. Had every criterion been `met`, this step would not exist.
7. Approval. Self. The ready notice is the first you hear since the merge: one diff, a verdict array, a verify result. Approve, merge. Second and last authorization point.
8. Closing. The merge job. This was the spec's last task, so the job sets the spec to `built`. No criterion is after-deploy, so it closes #412 with the verdict arrays and PR links. Had one been, #412 would move to `verifying` and close when a Trickster settled it against production.

What the walk shows: the Ruler appears once, at spec time, where you are present, and never inside a one-task vessel. Explorer and Sage appear only in the spec session. The Magician proposes once, what to spec; the plan says how to split it; you approve twice, and hear nothing in between or after unless something is stuck. Merging the last task is the end of your part: nothing waits for you to close the issue.


## Verification scope

The spec says what must be true. Who checks each claim is a property of the claim, decided when the diff exists, not a mode the spec picks. The Shadow returns a [Verdict](contract/README.md#verdict), which gives each criterion one of the states the contract lists, with evidence[^Q13][^Q37] (revised). The contract also holds the rules that tie those states to approve, request changes or needs a person.

The Verdict covers the Persona's invariants too, keyed by invariant id, so a plan that claims an invariant holds while the diff breaks it comes back `unmet`.

`met` and `unmet` need evidence from the diff. `needs-run` means the claim cannot be known by reading, and the evidence field says what would have to run. Any `needs-run` produces a Trickster vessel with exactly those criteria and the spec's setup note. None means the Shadow's verdict is the whole verification. A package bump comes out as all `met` with no Trickster, without anyone labelling it trivial.

Tests and lint are not verification. The Creator runs them before it reports; CI runs them before merge. Neither reviews the change.

Advice to spec authors, not a rule: write a criterion as a statement about the code ("the mutation rejects more than 500 ids") when reading can settle it, and as given/when/then ("given 50 orders, when 30 are archived, the list shows 20") when only running can. The second shape is what the Trickster will get.

Some claims can only be settled in production after the deploy: a rate over 24 h, a count in Sentry. The spec author marks these `(after deploy)` after the criterion id, and the setup note names the window and the query that settle them. The Shadow returns `after-deploy` for them without judging. They don't hold the ready notice or the merge. After the deploy and the window, a Trickster runs them against production telemetry, read-only, and its result closes the issue or makes it stuck.

Control: a lazy Shadow marks everything `needs-run`. The evidence requirement and your eye on the ratio over the first vessels are the check.


## Compositions inside a vessel

What any runner must guarantee: one vessel is one agent session in one worktree; a finished run reaches Review only; retry continues the same session; a dependency cuts the next worktree from a `main` holding the earlier task; a vessel sees only the repo's `AGENTS.md` and the global one, so the Persona must be named in the task body.

|                              | A Creator + Shadow                      | B Ruler's court                                        | C journey of vessels                          | D Magician + Self                    |
| ---------------------------- | --------------------------------------- | ------------------------------------------------------ | --------------------------------------------- | ------------------------------------ |
| Shape                        | Creator summons Shadow before reporting | Ruler in the vessel dispatches Explorer, Creator, Shadow | Explorer vessel → Creator vessel → Trickster vessel | Magician outside; A inside each vessel |
| Sessions per task            | 1                                       | 1                                                      | 3                                             | 1                                    |
| Strong-model layers          | 1                                       | 2                                                      | 1                                             | 1 (+Magician)                        |
| Trickster                    | only via `needs-run`                    | only via `needs-run`                                   | always a vessel                               | via `needs-run`                      |
| Review stops                 | 1                                       | 1                                                      | 3                                             | 1                                    |
| Persona loaded by            | task body                               | Ruler                                                  | each task body                                | task body                            |
| Needs an interactive session | no                                      | no                                                     | no                                            | for approval only                    |
| Build-order step             | 2                                       | 1 and 2                                                | 3                                             | 4                                    |

A is the default and needs nothing new. The Shadow must read criteria from the task body, never from the Creator's message; a Shadow briefed by the Creator is a mirror. B is for a domain whose specs keep coming back thin; its risk is a Ruler whose context fills with the Creator's transcript and starts judging, so the Shadow stays a separate delegate. C needs a runner that records cost per vessel (Alice does) and gives each stage its own diff and cost line; its cost is three Review stops unless unattended review passes the read-only vessels. D is the end state and composes with A or B inside the vessel. The walked ticket is D with A inside.


## Decisions

### Structure

**A Ruler may implement small changes itself.**[^Q34] At most 3 files, no schema or migration, no `.tsx` or mobile UI, no new dependency, no paid-API path. It still writes a short spec and still gets a Shadow. Skip the dispatch, not the record.

**The Shadow is never weaker than the Creator.** It runs on the same model or a stronger one, at a higher thinking level. To cut cost, inline the diff in the task instead of downgrading the model: on the first trial (silk-remix #6746) that cut one review from $6.41 to $1.30 on the same model. The inlined run saw the deploy blocker but marked its criterion `met`, so the prompt must say that anything stopping a criterion from holding in production makes it `unmet`, not a risk.

**Two new roles only.**[^Q14] Ruler and Magician. Specifying and proposing are skills those roles load.

**The Magician is cross-domain and cross-project.**[^Q25][^Q36] It reads `PROJECT.md` in each repo (tracker, runner, CI, vault page) and proposes which issues to spec next, with domain, order and rough spend, on the status page. It no longer runs `spec-to-tasks`; the merge job does.

**UD holds the generic parts; each project repo holds the specific parts.**[^Q8] (revised) Every generic piece lives here, versioned and reviewed by PR, so the whole method can be audited in one place: the cast's role definitions, the skills (`spec`, `propose`), the scripts, adapters and templates. An install step links the skills and roles into wherever the harness reads them; dotfiles at most call that step and never hold a copy. Personas, `PROJECT.md`, specs: in each project repo.

### Tracker and spec

**Drop Linear. GitHub Issues as the first tracker adapter.**[^Q9][^Q19] The scripts (`check-spec`, `spec-to-tasks`, the state flip) call a `tracker` adapter with four verbs: get issue, set state, add label, create issue. `gh` is the first implementation. Migrate only Linear Todo and In Progress, about 50 issues: title, body, `domain:*` labels, an `imported-from: SIL-nnn` line, one-shot script kept in the repo. Repo tooling that changes: `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, the PR-body Linear link rule, `linear-nuke`, task keys.

**Issues carry domain and state.**[^Q20] One `domain:<name>` per issue. State: `needs-spec`, `ready-for-agent`, `ready-for-human`, `verifying`. On GitHub these are labels.

**Specs are tiered.**[^Q3][^Q10] The Ruler decides at spec time.

- Trivial: criteria in the issue body under an `## Acceptance criteria` heading. No file, no spec PR. `spec-to-tasks` reads the issue. Typos, constants, copy, config flags, net additions with no design choice.
- Designed: the issue's spec PR creates or edits `docs/specs/<domain>/<behaviour>.md`. The issue links to it. The task body is generated from it.

`check-spec` validates both shapes. A trivial issue with more than one task, a schema change, or a new dependency is refused and sent to the designed tier.

**Specs are living, one per behaviour.** (revised 2026-11-12, after comparing with Spec Driven Development) A spec describes a capability, such as bulk archive, not a change to it. Every later change to that behaviour edits the same file, so the spec is always the current truth and the next Ruler reads it instead of reconstructing intent from code. Acceptance criteria keep their ids across edits; a removed criterion is deleted, not struck through, because git holds the history. Growth tracks the number of behaviours, not the number of PRs: trivial work never gets a file, and a hundred changes to bulk archive are still one file. Nothing is pruned.

**Required spec sections (revised).**[^Q11] Goal; Non-goals; Acceptance criteria (each with an id); Setup note (data, device, environment a `needs-run` criterion would need; may say `none`); Surfaces touched; Cost and scale (may say `none`). The former Verification section is gone; scope is decided per criterion by the Shadow.

**Spec format.**[^Q31] Frontmatter `domain`, `status`, `issues` (every issue that shaped it), `surfaces`; fixed headings. A spec says what and why, never how. `check-spec` validates `docs/specs/**` in CI and refuses a spec without acceptance criteria.

**Open questions are marked, and block merge.** (added 2026-11-12, from Spec Driven Development) Wherever the Ruler cannot decide alone it writes `[NEEDS CLARIFICATION: <question>]` in the spec or plan instead of guessing. You answer in the spec session or in PR review, and the answer replaces the marker. (2026-11-16) On the PR, each marker arrives as a review comment on its line; a reply in that thread replaces the marker as written and is committed to the branch, so the Ruler writes each marker where its answer's words belong. `unconscious questions` does this every 2 minutes, as you, so no project repo needs a workflow for it. A question that turns out not to matter becomes a Non-goal. `check-spec` fails while any marker remains, so no spec or plan merges with an open question, and no Creator inherits a guess.

**The how goes in a plan, one per change.** (added 2026-11-12, from Spec Driven Development) The designed tier's spec PR also adds `docs/specs/<domain>/<behaviour>.plan.md`: the approach and why (the Sage's recommendation and the options it beat), data model and contracts, frontmatter `issue` and `budget_usd`, and the tasks as a checklist where an item may carry `after: <task-id>`. You review spec and plan in the same PR. `spec-to-tasks` reads tasks from the plan. A plan describes one change, so it is deleted when the change's last task merges; git and the PR keep it. The trivial tier has no plan.

**Every plan is gated on its Persona's invariants.** (added 2026-11-12, after Spec Kit's constitution check) The plan has an `## Invariants` section listing every invariant id from its domain's Persona, each marked `holds` or `exception: <reason>`. `check-spec` fails if any id is missing. An exception is yours to approve in the PR, never the Ruler's. The Shadow then judges each invariant against the diff, so the gate covers both what was planned and what was built. The trivial tier is checked by the Shadow only.

**You and the Ruler draft together.**[^Q12][^Q21] Interactive agent session, `spec/<issue>` branch, same worktree, you edit the file directly. Lands by PR, Codiff for the walkthrough. Merging is the approval.

**Merge flips the state.**[^Q32] A CI job on merge to `main` that touches a spec with `status: approved` moves the issue the PR names from `needs-spec` to `ready-for-agent` through the tracker adapter and comments the spec path. The same job then runs `spec-to-tasks`. For trivial issues you flip the state by hand after reading the criteria, and the flip triggers `spec-to-tasks` the same way. `spec-to-tasks` refuses anything not `ready-for-agent`.

**The last task's merge closes the issue.** (added 2026-11-15, after #6571 stayed open with its fix merged) Task PRs say `Refs #<issue>`, never `Closes`, because a spec can have more tasks. A CI job on merge of a task PR checks whether every task of the plan has merged: a task counts when a merged PR names its key (`gh-42/t2`) or its box is ticked, so no runner needs to answer. (Built 2026-11-16 as `task-merged`.) When the last one has, the job sets the spec's `status: built` on `main`. If the repo's rules refuse a bot push, it opens a one-line PR instead, titled as a conventional commit; with `UD_PR_TOKEN` set, that PR is opened by a token whose PRs run checks, so it can merge like any other. (Changed 2026-11-22: Silk's main only accepts its merge queue, and a PR opened with Actions' own token never started its checks.) Then, if no criterion is after-deploy, it closes the issue with the verdict arrays and PR links. Otherwise it moves the issue to `verifying` and comments the after-deploy criteria.

**After-deploy criteria run on a schedule.** (added 2026-11-15) A scheduled job looks at each `verifying` issue. When the merge commit is in production and the setup note's window has passed since that deploy, it starts a Trickster vessel with only the after-deploy criteria. How to tell a commit is in production is a `PROJECT.md` setting, discovered from the deploy workflow by default. All pass: the job closes the issue with the Trickster's numbers. Any fail or blocked: a stuck notice, and the issue stays `verifying` until you decide.

**One vessel per task.**[^Q22][^Q23] `spec-to-tasks <issue>` creates tasks keyed `gh-<issue>/<task>` with dependency edges, through the runner adapter. One task is the default; a plan splits only where a part ships alone, waits on its own decision, or would outgrow a vessel. Never one task per surface.

**Out-of-scope findings become issues.**[^Q33] Created through the tracker adapter with `needs-spec` and the domain, linked from the PR body.

### Memory and switching

**One vault page per project.**[^Q4][^Q17][^Q35] `🌀 Now/<project>.md` plus `🌀 Now/index.md`. The status page described under Dispatch and interrupts. Sections: Stuck; Ready; In flight (each approved spec, its tasks and stages, spend against budget); Proposed next (the Magician's section); Last updated. Issues and PRs appear as bare GitHub URLs; the Obsidian plugin GitHub Link (`github-link`, with a token for private repos) draws each as a badge with title, state and checks, so the page carries only what the badge does not. Suggested, not required; the page reads fine as plain links.

**The status page is a script; proposing is a skill.**[^Q7][^Q27] (revised 2026-11-12) `status` rebuilds the page from the tracker adapter (open PRs, CI state, issues by state) and the runner (tasks, runs, cost) on every stage change, with no agent in it. The Magician's `propose` skill writes only the Proposed next section, from the same inputs plus `PROJECT.md`. Grafana and Sentry join later. Both work headless; neither relies on a terminal UI.

**The Magician is a resumed agent session.**[^Q26][^Q42] Its contract is its inputs and the `🌀 Now/` page it writes. Where it runs is a choice per day: a resumed session in a terminal, a herdr tab, a headless cron on mochi, later an Alice room. A Ruler you collaborate with is the same kind of session. Rulers inside a vessel are ephemeral delegates.

**Alice is the first runner.**[^Q41] An Alice card is a vessel. `alice` covers the four verbs (`create --key`, idempotent; `depend`; Review; retry in the same session) and adds a cost line per run (`runs`) and a spend cap (`pickup --budget`). For these projects, hosted Alice on mochi, `http://mochi:4317`, is canonical, set in each `PROJECT.md`. Local boards are scratch and the Magician ignores them.

### Tooling home

**UD ships its own tooling.**[^Q43] (revised) `check-spec`, `spec-to-tasks`, the `tracker` and `runner` adapters, the spec, Persona and `PROJECT.md` templates, and the state-flip workflow live in this repo. No tracker or runner owns any of it. It is meant for public release, so nothing in it assumes this machine, these projects or these tools.

**Discovered first, configured second.** Every setting has a default found from the repo, and `PROJECT.md` frontmatter overrides it. Tracker: from the git remote (a GitHub remote means `gh`). Runner: Alice when `alice` is on the path and a board is configured, else a plain agent session. Personas: `docs/personas/*.md`. Specs: `docs/specs/`. Domains: the Persona filenames. The vault page: a `now_dir` setting, with no default, so nothing writes outside the repo until asked. Runner settings, such as an Alice server URL, belong to the adapter's own block in `PROJECT.md`. An adapter is a module implementing its four verbs, chosen by name, so a new tracker or runner is added without touching the scripts.

**Layout.** (added 2026-11-13) `docs/roles/` holds the cast, one Markdown file per role, frontmatter for the harness and body for the prompt; they sit under `docs/` so they read as notes in the vault. `skills/<name>/SKILL.md` holds the skills, each with its templates beside it (`skills/spec/templates/`). `bin/unconscious` is the one CLI: today `enable`, `disable` and `status` install the cast into the harness; `check-spec`, `spec-to-tasks` and `status-page` join as subcommands, in TypeScript on Node once they need real parsing, under `src/` with the adapters. The first harness target is Pi with the pi-subagents package.

**Names.**[^Q40] Files: `docs/personas/<domain>.md`, `PROJECT.md`. Roles: the archetype, lowercase ([[shadow]], in `docs/roles/`).


## What gets built

This repo, the cast: role definitions for all of it, with the Shadow's verdict contract in its prompt; `spec` skill (the spec format[^Q11]); `propose` skill (the Magician's inputs[^Q27]), replacing `~/.agents/skills/briefing`; the `status` script; the merge job that runs `spec-to-tasks`; the task merge job that sets `built` and closes or moves the issue to `verifying`; the scheduled after-deploy job; the ready and stuck notices; an install step that links them into the harness.

This repo: `check-spec` (both spec tiers); the `tracker` adapter with a `gh` implementation; `spec-to-tasks` and the `runner` adapter with an Alice implementation; spec, Persona, `PROJECT.md` templates; state-flip workflow.

Alice, as a runner: take the [Task](contract/README.md#task) with its `criteria`, and keep a copy of the [contract](contract/README.md) with a check that it still matches; start a Trickster vessel when any verdict is `needs-run`.

silk-remix: six Personas under `docs/personas/` (ingestion-search, mobile, web, api-contracts-shared, infra-ci-release, billing-insights-console), drafted by an Explorer from `docs/agent-map/`, `CODEBASE_OVERVIEW.md`, ADRs, `notes/03 Landscape/`; you edit invariants and standing questions[^Q28]. `PROJECT.md`. Linear migration script.

impression, alice: `PROJECT.md`, `docs/specs/`, a mochi board for impression.

Vault: `🌀 Now/index.md`, `🌀 Now/silk.md`, `🌀 Now/impression.md`, `🌀 Now/alice.md`.


## Build order

From the interview.[^Q30]

1. Ruler role, `spec` skill, ingestion-search Persona.
2. silk-remix #6571 (SSE connections cut at about 125 s; was SIL-258) through the loop by hand, composition A: spec PR, one vessel by hand (a plain session will do), Creator, Shadow with criteria. Measure reconnects per hour before and after, and how often the Shadow's `unmet` and `needs-run` are right.
3. `check-spec`, label-flip workflow, `spec-to-tasks`. Redo step 2's task creation through the script. Built 2026-11-15 under `src/`; redone for #6571 as a dry run, it gives one task, `gh-6571/t1`, covering AC1 to AC5. Installed in silk-remix by PR #6831.
4. `status` script, ready and stuck notices, the merge job running `spec-to-tasks`, the task merge job, the after-deploy job. Magician role and `propose` skill, Silk `PROJECT.md`, its status page. Use it for one week. The status page came first, 2026-11-15, as `status-page` on a 15-minute launchd schedule rather than on every stage change; the page's frontmatter stands in for `PROJECT.md` until that exists, and runner tasks aren't read yet.
5. Migrate Linear, add labels, retire `linear-nuke`.
6. The other five Silk Personas.
7. `PROJECT.md`, `docs/specs/`, mochi board for impression and alice[^Q38].
8. Alice stores criteria; Trickster vessel on first `needs-run`; later, block Done on `unmet`.


## Decide

1. Which composition for step 2. Proposed: A.
2. Whether a spec author may pre-mark a criterion `needs-run` for known device or data needs, or only the Shadow may. After-deploy criteria are settled: the author marks them, since no reading or pre-merge run can.
3. Whether the Trickster is a role or only a vessel.
4. ~~Whether Ruler is a role or a skill a Creator loads.~~ Decided 2026-11-13: a role, `docs/roles/ruler.md`, loading the `spec` skill. pi-subagents takes custom roles with their own prompt and tools; `bin/unconscious enable` hides its builtins and billion-context's `acp_delegate`, whose five roles are hard-coded.
5. ~~Whether archetype names replace the wire names.~~ Decided 2026-11-12: archetype names on the wire, so you can see which role ran and check it behaves as set up.


## Open, not decided

- How a vessel loads the Ruler when its task needs domain context.
Probably the task body names the Persona path.
- Whether silk-remix's `ops-alert` issues get a `domain:*` label or stay
outside the taxonomy.

[^Q1]: [[Interview 2026-11-10#Q1|Q1]]
[^Q2]: [[Interview 2026-11-10#Q2|Q2]]
[^Q3]: [[Interview 2026-11-10#Q3|Q3]]
[^Q4]: [[Interview 2026-11-10#Q4|Q4]]
[^Q5]: [[Interview 2026-11-10#Q5|Q5]]
[^Q6]: [[Interview 2026-11-10#Q6|Q6]]
[^Q7]: [[Interview 2026-11-10#Q7|Q7]]
[^Q8]: [[Interview 2026-11-10#Q8|Q8]]
[^Q9]: [[Interview 2026-11-10#Q9|Q9]]
[^Q10]: [[Interview 2026-11-10#Q10|Q10]]
[^Q11]: [[Interview 2026-11-10#Q11|Q11]]
[^Q12]: [[Interview 2026-11-10#Q12|Q12]]
[^Q13]: [[Interview 2026-11-10#Q13|Q13]]
[^Q14]: [[Interview 2026-11-10#Q14|Q14]]
[^Q15]: [[Interview 2026-11-10#Q15|Q15]]
[^Q17]: [[Interview 2026-11-10#Q17|Q17]]
[^Q19]: [[Interview 2026-11-10#Q19|Q19]]
[^Q20]: [[Interview 2026-11-10#Q20|Q20]]
[^Q21]: [[Interview 2026-11-10#Q21|Q21]]
[^Q22]: [[Interview 2026-11-10#Q22|Q22]]
[^Q23]: [[Interview 2026-11-10#Q23|Q23]]
[^Q24]: [[Interview 2026-11-10#Q24|Q24]]
[^Q25]: [[Interview 2026-11-10#Q25|Q25]]
[^Q26]: [[Interview 2026-11-10#Q26|Q26]]
[^Q27]: [[Interview 2026-11-10#Q27|Q27]]
[^Q28]: [[Interview 2026-11-10#Q28|Q28]]
[^Q29]: [[Interview 2026-11-10#Q29|Q29]]
[^Q30]: [[Interview 2026-11-10#Q30|Q30]]
[^Q31]: [[Interview 2026-11-10#Q31|Q31]]
[^Q32]: [[Interview 2026-11-10#Q32|Q32]]
[^Q33]: [[Interview 2026-11-10#Q33|Q33]]
[^Q34]: [[Interview 2026-11-10#Q34|Q34]]
[^Q35]: [[Interview 2026-11-10#Q35|Q35]]
[^Q36]: [[Interview 2026-11-10#Q36|Q36]]
[^Q37]: [[Interview 2026-11-10#Q37|Q37]]
[^Q38]: [[Interview 2026-11-10#Q38|Q38]]
[^Q40]: [[Interview 2026-11-10#Q40|Q40]]
[^Q41]: [[Interview 2026-11-10#Q41|Q41]]
[^Q42]: [[Interview 2026-11-10#Q42|Q42]]
[^Q43]: [[Interview 2026-11-10#Q43|Q43]]
