import { execFileSync } from "node:child_process";
import type { Runner, TaskState } from "./runner.ts";

type Topiary = { cwd: string; board?: string; cli: string; triage?: boolean };

const topiaryJson = (opts: Topiary, args: string[]) =>
  JSON.parse(
    execFileSync(opts.cli, [...args, "--json", ...(opts.board ? ["--board", opts.board] : [])], {
      cwd: opts.cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 20_000,
      maxBuffer: 256 << 20, // a board's cards carry their full bodies
    }),
  );

// The board's task cards that aren't done yet, one `- key: status` line each, for `unconscious next`.
export function topiaryTaskLines(opts: Topiary): string[] {
  try {
    return topiaryJson(opts, ["cards"])
      .filter((c: any) => /^gh-\d+\/t\d+$/.test(c.idempotencyKey ?? "") && !["done", "archived"].includes(c.status))
      .map((c: any) => `- ${c.idempotencyKey}: ${c.status} (Topiary card ${String(c.id).slice(0, 8)})`);
  } catch {
    return ["- Topiary didn't answer, so its cards aren't shown."];
  }
}

// Every keyed card on the board, archived ones included: card id by key.
export function topiaryCardIds(opts: Topiary): Map<string, string> {
  return new Map(
    topiaryJson(opts, ["cards"])
      .filter((c: any) => c.idempotencyKey)
      .map((c: any) => [c.idempotencyKey, String(c.id)]),
  );
}

// Each board's id, by the path of its repository.
export function topiaryBoards(cli: string): Map<string, string> {
  return new Map(topiaryJson({ cwd: process.cwd(), cli }, ["boards"]).map((b: any) => [b.repo, String(b.id)]));
}

// Topiary: a card is a vessel. `create --key` is idempotent per board.
export function topiaryRunner(opts: Topiary): Runner {
  const cli = opts.cli;
  return {
    name: "topiary",
    createTask(task, idsByKey) {
      const after = task.after.map((k) => {
        const id = idsByKey.get(k);
        if (!id) throw new Error(`${task.key} waits on ${k}, which has no card yet`);
        return id;
      });
      const args = [
        "create",
        "--title",
        task.title,
        "--body",
        task.body,
        "--key",
        task.key,
        "--json",
        ...after.flatMap((id) => ["--after", id]),
        ...(opts.board ? ["--board", opts.board] : []),
        ...(opts.triage ? ["--triage"] : []),
      ];
      const out = execFileSync(cli, args, { cwd: opts.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      const card = JSON.parse(out);
      const id = String(card.id ?? card.card?.id);
      console.log(`${task.key}\ttopiary ${id}\t${task.title}`);
      return id;
    },
    // `show --key` prints the card's contract TaskState, or fails with Topiary's 404 when no card has the key.
    taskState(key) {
      let state: TaskState;
      try {
        state = topiaryJson(opts, ["show", "--key", key]);
      } catch (e: any) {
        if (/\bTopiary 404\b/.test(String(e.stderr))) return null;
        throw e;
      }
      if (state?.contract !== 1 || state.key !== key)
        throw new Error(`topiary show --key ${key} answered contract ${state?.contract} for ${state?.key}`);
      return state;
    },
  };
}
