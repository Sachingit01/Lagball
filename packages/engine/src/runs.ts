// Repeated recordings and alternating baseline/candidate experiments, one after the other.
import { type CaptureConfig, LagballError, type RunGroup } from "@lagball/contracts";
import type { runGroupRepository, sessionRepository } from "@lagball/storage";
import type { Logger } from "pino";
import type { createRecorder, StartInput } from "./recorder.ts";

interface RunDeps {
  readonly recorder: ReturnType<typeof createRecorder>;
  readonly groups: ReturnType<typeof runGroupRepository>;
  readonly sessions: ReturnType<typeof sessionRepository>;
  readonly log: Logger;
}

interface RunState {
  readonly id: string;
  cancelled: boolean;
  current?: string;
  done: Promise<void>;
}

/** An experiment is only interpretable when exactly one setting differs. */
export function changedSetting(baseline: CaptureConfig, candidate: CaptureConfig): keyof CaptureConfig {
  const keys = [...new Set([...Object.keys(baseline), ...Object.keys(candidate)])] as (keyof CaptureConfig)[];
  const changed = keys.filter((key) => JSON.stringify(baseline[key]) !== JSON.stringify(candidate[key]));
  const [only] = changed;
  if (!only) throw new LagballError("invalid_input", "The candidate has the same settings as the baseline");
  if (changed.length > 1) {
    throw new LagballError("invalid_input", `Change one setting at a time. These differ: ${changed.join(", ")}`);
  }
  return only;
}

export function createRuns({ recorder, groups, sessions, log }: RunDeps) {
  let active: RunState | undefined;

  return {
    get activeId(): string | undefined {
      return active?.id;
    },
    start(name: string, input: StartInput, count: number, candidate: CaptureConfig | undefined): RunGroup {
      if (active) throw new LagballError("conflict", "Another run group is already running");
      const variable = candidate ? changedSetting(input.config, candidate) : null;
      const group = groups.create({
        projectId: input.projectId,
        name,
        kind: candidate ? "experiment" : "repeat",
        variable,
      });
      // The order flips every round, so slow drift of the machine does not favour one side.
      const plan = Array.from({ length: count }, (_, round) => {
        if (!candidate) return [{ config: input.config, variant: null }];
        const pair = [
          { config: input.config, variant: "baseline" as const },
          { config: candidate, variant: "candidate" as const },
        ];
        return round % 2 ? pair.reverse() : pair;
      }).flat();

      const state: RunState = { id: group.id, cancelled: false, done: Promise.resolve() };
      const record = ({ config, variant }: (typeof plan)[number], index: number) => {
        const label = `${name} ${index + 1}/${plan.length}${variant ? ` ${variant}` : ""}`;
        const { session, done } = recorder.start({ ...input, config, variant, label, groupId: group.id });
        state.current = session.id;
        return done;
      };
      active = state;
      let first: Promise<void>;
      try {
        // Started here so that a refused journey or setting is reported to the caller.
        first = record(plan[0] as (typeof plan)[number], 0);
      } catch (error) {
        active = undefined;
        throw error;
      }
      state.done = (async () => {
        await first;
        for (const [index, item] of plan.entries()) {
          if (index === 0) continue;
          // One cancelled recording means the user wants the series to end.
          if (state.cancelled || (state.current && sessions.get(state.current).state === "cancelled")) break;
          await record(item, index);
        }
      })()
        .catch((error) => log.error({ groupId: group.id, err: error }, "run group stopped early"))
        .finally(() => {
          active = undefined;
        });
      return group;
    },
    cancel(id: string): void {
      if (active?.id !== id) return void groups.get(id);
      active.cancelled = true;
      if (active.current) recorder.cancel(active.current);
    },
    async shutdown(): Promise<void> {
      if (active) active.cancelled = true;
      await recorder.shutdown();
      await active?.done;
    },
  };
}
