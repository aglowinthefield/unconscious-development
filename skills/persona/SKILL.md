---
name: persona
description: Draft or grow a domain's Persona (docs/personas/<domain>.md) from the code, so agents know a domain's scope and the rules it must never break. Use when setting a repo up for Unconscious Development, when a spec names a domain with no Persona, when the user says "draft the persona for X", or when promoting proposed invariants after a review.
---

# Persona

A Persona is what an agent reads first to work in one domain: what the domain covers, the rules it refuses to break, and how to run things there. You draft it from the code. The Self confirms it. It then grows from reviews.

## Draft one

1. Find the domain's code. If the Self named only a domain, search for its directories, modules and tests, and send Explorers when the repo is large. Write the paths you settle on under Scope and Key files.
2. Copy `templates/persona.md` from the spec skill's directory (`skills/spec/templates/persona.md`) to `docs/personas/<domain>.md`, unless `unconscious init` already did. Keep `status: draft`.
3. Find invariants: rules the code already enforces or depends on, where breaking one would be a bug, not a style choice. Look in validation and guards, database constraints, tests that assert a limit or an order, comments that say "must" or "never", ADRs, and incident fixes in the git log. Write three to eight. More is noise.

   Lifecycles hide the rules that break most often. Look for state spread across status fields, related booleans, retries, timers, subscriptions, locks, queues, and hand-offs between client, server, worker and database. For each one, write down its phases and the events that move it between them. Then ask what must never happen: two phases at once, an event accepted in a phase where it means nothing, a phase with no way out, a late result written over a newer one, a write without its side effect after a crash. A rule the code enforces is an invariant. A rule the code relies on but doesn't enforce goes under Proposed invariants, with the sequence of events that breaks it.
4. Write each as a table row: id (`I1`, `I2`, …), the rule in one sentence plus its why, and its sources. Link each source to the repo's remote when it has one (`https://github.com/<owner>/<repo>/blob/<default-branch>/<path>#L<n>`), else give the path. A rule you couldn't source isn't an invariant yet; put it under Proposed invariants with what you'd need to confirm it.

   A rule that says every, only, never or all, or gives a count, is a claim about paths you haven't read. Cite the list that proves it complete: a guard script's allowlist, a refused-paths constant, a contract test that scans for the pattern, a database constraint, or a type with no other case. If nothing in the repo holds that list, name the paths the rule covers ("`web.create` and `action.createWebAndConnect`") instead of writing "every", and add a Proposed invariant that the list needs a guard. A new writer then fails a check instead of making the Persona wrong.
5. Search for counterexamples. Reading the cited lines checks only the paths you already found, and the contradictions reviewers report are the paths you didn't cite.
   - For each invariant, `git grep` what it guards: the table it writes, the function it gates, the route, the environment variable or the constant. Open every hit outside tests and decide whether it follows the rule.
   - For each hit that doesn't, narrow the rule, cite the exception, or move the rule under Proposed invariants with the sequence that breaks it.
   - Check every number (expiry, cap, attempt limit) against the constant that defines it, and check that no two sections of the page contradict each other.
   - Send a fresh-context reviewer, on a different model family from the author, with these criteria and the diff but not your reasoning.

   The step is done when every hit for every invariant is cited or fixed.
6. If the repo tracks doc drift with a marker, put one under `## Invariants` that covers every file the table cites. Silk's `scripts/docs-freshness.ts` reads `<!-- freshness covers="<paths>" -->`. A later change to those files flags the section stale, so the next agent re-runs step 5 instead of trusting the table.
7. Fill How to run things here from the repo's scripts, README and CI. The Trickster sets up from that section, so name commands, not intentions.
8. Leave `status: draft`. A draft doesn't block plans: `check-spec` warns until the Self confirms it.

Reply with the path, each invariant in one line, the hits step 5 made you narrow or move, and anything you couldn't place.

## Grow one

Creators add rules a review turned up under `## Proposed invariants`, each with the PR and the code that relies on it. When the Self asks you to go through them, or when you open a domain's Persona for a spec and find some:

- For each, say whether the code really enforces or depends on it, with `path:line`. Run Draft step 5's search on it, and apply step 4's rule to every, only and never.
- When a drift check flags the Invariants section stale, re-run Draft step 5 on each row whose sources changed, fix what no longer holds, and record the re-check the way the marker expects (Silk: `verified="<sha>"` on the marker).
- Promote the ones the Self accepts to the Invariants table with the next free id. Ids are permanent; never reuse one.
- Delete the ones the Self rejects.
- When the Self confirms the table, set `status: confirmed`.
