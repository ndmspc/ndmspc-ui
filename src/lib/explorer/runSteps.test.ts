/**
 * The loop both surfaces run over: which steps go, in what order, against which path — and what stops it.
 * A fake `invoke` records the calls and answers with the envelope a room sends back.
 */
import { describe, expect, it } from "vitest";

import type { RerunStep } from "./rerun";
import { runSteps } from "./runSteps";

/** A step of a branch, as the runner sees it. */
function step(depth: number, action: string, params: Record<string, unknown> = {}): RerunStep {
  return {
    depth,
    nodeId: `i${depth}`,
    action,
    short: action.slice(action.lastIndexOf("/") + 1),
    label: action,
    params,
    stale: false,
    onServer: true,
  };
}

/** A room that records what it was sent, and answers `answerOf`. */
function room(answerOf: (name: string, args: Record<string, unknown>) => unknown = () => ({})) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    invoke: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return answerOf(name, args);
    },
  };
}

const BRANCH = [
  step(0, "ngnt/open", { file: "a.root" }),
  step(1, "ngnt/reshape", { binningName: "x" }),
  step(2, "ngnt/map", { mappingPad: "pad1" }),
];

describe("runSteps", () => {
  it("runs only the checked steps, shallowest first, against the branch they hang on", async () => {
    const fake = room((_name, args) => ({
      combination: {
        path: [...((args["path"] as string[] | undefined) ?? []), `i${args["path"] ? 9 : 0}`],
      },
    }));

    const outcome = await runSteps({
      invoke: fake.invoke,
      steps: BRANCH,
      selected: new Set([1, 2]),
    });

    expect(fake.calls.map((one) => one.name)).toEqual(["ngnt_reshape", "ngnt_map"]);
    // The step above the first checked one seeds the trail: a rerun goes against what exists.
    expect(fake.calls[0]?.args).toEqual({ binningName: "x", path: ["i0"] });
    expect(outcome.ok).toBe(true);
  });

  it("sends no path at the first level, since there is nothing to hang it on", async () => {
    const fake = room();

    await runSteps({ invoke: fake.invoke, steps: BRANCH, selected: new Set([0]) });

    expect(fake.calls[0]?.args).toEqual({ file: "a.root" });
    expect("path" in (fake.calls[0]?.args ?? {})).toBe(false);
  });

  it("follows the path each reply resolves, rather than the one it assumed", async () => {
    const fake = room((_name, args) => {
      // The reshape's changed arguments make a sibling, and the map must land under *that*.
      if (args["binningName"] !== undefined) return { combination: { path: ["i0", "i7"] } };
      return { combination: { path: [...((args["path"] as string[] | undefined) ?? []), "i8"] } };
    });

    const outcome = await runSteps({
      invoke: fake.invoke,
      steps: BRANCH,
      selected: new Set([1, 2]),
    });

    expect(fake.calls[1]?.args).toEqual({ mappingPad: "pad1", path: ["i0", "i7"] });
    expect(outcome.ranTo).toEqual(["i0", "i7", "i8"]);
  });

  it("stops at the first refusal, naming the reason and no path", async () => {
    const fake = room((name) => (name === "ngnt_reshape" ? { error: "no such binning" } : {}));

    const outcome = await runSteps({
      invoke: fake.invoke,
      steps: BRANCH,
      selected: new Set([1, 2]),
    });

    expect(fake.calls).toHaveLength(1);
    expect(outcome.ok).toBe(false);
    expect(outcome.failure).toBe("no such binning");
    expect(outcome.ranTo).toEqual([]);
  });

  it("stops when the socket rejects, and hands the reason on as the step's reply", async () => {
    const replies: Array<[number, unknown]> = [];
    const outcome = await runSteps({
      invoke: () => Promise.reject(new Error("socket closed")),
      steps: BRANCH,
      selected: new Set([0]),
      onReply: (depth, reply) => replies.push([depth, reply]),
    });

    expect(outcome).toEqual({ ok: false, failure: "socket closed", ranTo: [] });
    expect(replies).toEqual([[0, "socket closed"]]);
  });

  it("sends the live values when it is given them, and the stored ones otherwise", async () => {
    const fake = room();

    await runSteps({
      invoke: fake.invoke,
      steps: BRANCH,
      selected: new Set([0, 1]),
      // The pane has edited `reshape`; `open` is untouched, so its stored arguments still go.
      argsOf: (one) => (one.depth === 1 ? { binningName: "y" } : undefined),
    });

    expect(fake.calls[0]?.args).toEqual({ file: "a.root" });
    expect(fake.calls[1]?.args).toEqual({ binningName: "y", path: ["i0"] });
  });

  it("is a no-op with nothing checked", async () => {
    const fake = room();

    const outcome = await runSteps({ invoke: fake.invoke, steps: BRANCH, selected: new Set() });

    expect(fake.calls).toHaveLength(0);
    expect(outcome).toEqual({ ok: true, failure: "", ranTo: [] });
  });

  it("hangs a step on its own branch even when a step between was not run", async () => {
    const fake = room();

    // The reshape has nothing to invoke, so only open and map are checked: map still hangs on the
    // reshape's node, read off the branch rather than off the run.
    await runSteps({ invoke: fake.invoke, steps: BRANCH, selected: new Set([0, 2]) });

    expect(fake.calls.map((one) => one.name)).toEqual(["ngnt_open", "ngnt_map"]);
    expect(fake.calls[1]?.args).toEqual({ mappingPad: "pad1", path: ["i0", "i1"] });
  });

  it("reports each step as it goes, so a caller can show where it is", async () => {
    const seen: number[] = [];

    await runSteps({
      invoke: room().invoke,
      steps: BRANCH,
      selected: new Set([0, 1, 2]),
      onStep: (depth) => seen.push(depth),
    });

    expect(seen).toEqual([0, 1, 2]);
  });
});
