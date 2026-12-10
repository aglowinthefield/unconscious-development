---
status: accepted
proposed: 2026-11-16
---

UD runs two loops. In the planning loop, you decide what work exists, as issues on GitHub. If you keep Now pages, the Magician proposes which to spec next when you run `propose`. In the autonomous loop, the cast turns that work into PRs. You come back in only to review the PR.

## Where things live

GitHub and your repo are all you need. Obsidian and a runner are optional add-ons, drawn dashed. The numbered arrows are one piece of work.

```mermaid
flowchart LR
  Self(["You"])

  subgraph GH1["GitHub"]
    Issues["Issue<br/>(state label)"]
  end

  subgraph Repo["Your repo"]
    Specs["Spec, plan, Persona"]
  end

  subgraph Do["Who does the task"]
    direction TB
    Session["A session you start"]
    Topiary["Runner (optional):<br/>Topiary or a headless agent"]
  end

  subgraph GH2["GitHub"]
    PRs["PR, checks,<br/>question threads"]
  end

  subgraph Vault["Obsidian (optional)"]
    direction TB
    Notes["Planning notes and<br/>the Magician's proposals"]
  end

  Self -- "1 open an issue" --> Issues
  Issues -- "2 spec it<br/>with the Ruler" --> Specs
  Specs -- "3 merged:<br/>tasks handed out" --> Session
  Specs -.-> Topiary
  Session -- "4 PR names<br/>the task key" --> PRs
  Topiary -.-> PRs
  PRs -- "5 you merge; the last task closes the issue" --> Issues

  Notes -. "you turn a note into an issue,<br/>or pick a proposed one" .-> Issues

  classDef core fill:#eceff1,stroke:#546e7a,color:#263238
  classDef repo fill:#e8f5e9,stroke:#43a047,color:#1b5e20
  classDef opt fill:#fafafa,stroke:#9e9e9e,stroke-dasharray:5 4,color:#424242
  class Issues,PRs,Session core
  class Specs repo
  class Notes,Topiary opt
  style Vault stroke-dasharray:5 4
```

## One piece of work, start to finish

```mermaid
flowchart TD
  subgraph Plan["Planning loop: you"]
    D["You pick work<br/>from issues, specs, Personas,<br/>or the Magician's proposals"] --> I["Issue: ud:spec"]
    I --> T{"Tier?"}
    T -- "trivial" --> TC["The Ruler drafts criteria into the issue<br/>You add ud:build"]
    T -- "designed" --> SP["Spec PR on spec/&lt;issue&gt;<br/>you and the Ruler draft spec and plan"]
    SP --> Q["unconscious questions: open questions arrive as PR threads<br/>your replies are written into the spec"]
    Q --> C{"check-spec green?"}
    C -- "no: the PR comment says why" --> SP
    C -- "yes" --> M["You merge the spec PR<br/>(merging approves it)"]
  end

  subgraph Auto["Autonomous loop: the cast"]
    M --> R["Issue: ud:build<br/>spec-to-tasks makes gh-&lt;issue&gt;/t1…"]
    TC --> R
    R --> RN{"Runner, by autonomy"}
    RN -- "full" --> B["Topiary or a headless agent"]
    RN -- "assisted" --> S["Interactive session"]
    B --> V["Vessel: Creator builds,<br/>Shadow judges criteria and invariants,<br/>Trickster runs what needs a run"]
    S --> V
    V --> PR["Task PR, Refs #issue"]
  end

  PR --> RV{"You review and merge"}
  RV -- "changes" --> V
  RV -- "merged" --> L{"Last task of the plan?"}
  L -- "no" --> R
  L -- "yes" --> AD{"After-deploy criteria?"}
  AD -- "no" --> CL["task-merged: spec built,<br/>plan removed, issue closed"]
  AD -- "yes" --> VF["Issue: ud:verify<br/>Trickster checks after deploy"]
  VF --> CL

  classDef you fill:#ede7f6,stroke:#7e57c2,color:#311b92
  class D,RV,SP,M,TC you
```

The purple steps are yours. Everything else runs without you.

## Decided since

- A task is done when a merged PR names its key, its plan box is ticked, or the runner's TaskState for it has a merge commit, as a local Topiary board's does. `task-merged` finishes the issue from that.
