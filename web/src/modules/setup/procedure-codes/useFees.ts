// SPDX-License-Identifier: AGPL-3.0-or-later
// All fees of a few schedules on one day, read in parts of a thousand, and saving one that was typed.
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import type { Blocked } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { faultText } from "../asking";
import {
  type Fee,
  type FeeIndex,
  type FeeSave,
  type FeeSched,
  feeOf,
  type Group,
  indexOf,
  type Place,
  readFee,
  savingOf,
  undoOf,
} from "./fees";

const part = 1000;

interface Read {
  /** As of when: that of the first part, so that nothing later is missed. */
  asOf: string | null;
  data: readonly Fee[];
}

const keyOf = (FeeSched: number, EffectiveOn: Day) => ["listFees", "all", FeeSched, EffectiveOn] as const;

/** Without `EffectiveOn` the fees of all days. */
export async function readAll(
  which: { FeeSched: number; EffectiveOn?: Day },
  signal: AbortSignal | undefined,
  background: boolean,
): Promise<Read> {
  const data: Fee[] = [];
  let asOf: string | null = null;
  for (;;) {
    const Query = { ...which, Limit: part, Offset: data.length };
    const answer = await ask("listFees", { Query }, { ...(signal && { signal }), background });
    if (data.length === 0) asOf = answer.asOf;
    data.push(...answer.data.Items);
    if (!answer.data.Next || answer.data.Items.length === 0) return { asOf, data };
  }
}

export interface Fees {
  index: FeeIndex;
  isReady: boolean;
  error: unknown;
  retry: () => void;
}

export function useFees(scheds: readonly number[], day: Day): Fees {
  const some = [...new Set(scheds)];
  const answers = useQueries({
    queries: some.map((FeeSched) => ({
      queryKey: keyOf(FeeSched, day),
      meta: { types: ["fee.*"] },
      queryFn: ({ signal }: { signal: AbortSignal }) => readAll({ FeeSched, EffectiveOn: day }, signal, true),
      structuralSharing: false,
    })),
  });
  const rows = answers.map(({ data }) => data);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the rows themselves are what it depends on
  const index = useMemo(
    () =>
      indexOf(
        rows.flatMap((one) => one?.data ?? []),
        day,
      ),
    [day, ...rows],
  );
  return {
    index,
    isReady: rows.every(Boolean),
    error: answers.find(({ error }) => error)?.error ?? null,
    retry: () => {
      for (const answer of answers) if (answer.error) void answer.refetch();
    },
  };
}

/** What a fee is typed into. */
export interface FeeColumn {
  sched: FeeSched;
  place: Place;
  /** The fees of a schedule group are typed for all of its clinics. */
  group?: Group | undefined;
}

/** Whether somebody may type fees of a clinic and provider (FeeL.CanEditFee). */
export function useMayEditFee(
  clinics: Schemas["AuthMe"]["Clinics"] | undefined,
): (column: Omit<FeeColumn, "group">) => Blocked {
  const { missing } = useRights();
  return useCallback(
    ({ sched, place }) => {
      const all = missing("FeeSchedEdit");
      if (all.needs || all.why) return all;
      const own = place.provider ? missing("ProviderFeeEdit") : {};
      if (own.needs || own.why) return own;
      if (!clinics?.Enabled || !clinics.IsRestricted || sched.IsGlobal || clinics.ClinicNums.includes(place.clinic))
        return {};
      return { why: `You see only some clinics, and ${sched.Description} is not global.` };
    },
    [missing, clinics],
  );
}

/**
 * `put(text, fee, column, code)`: saves what was typed, with the way back in the notice. The answer says whether the field keeps it.
 * `day` is null for today.
 */
export function useFeeSave(
  today: Day,
  day: Day | null,
  {
    groups,
    isGrouped,
    clinicName,
  }: { groups: readonly Group[]; isGrouped: boolean; clinicName: (key: number) => string },
) {
  const memory = useQueryClient();
  const { save } = useSave("saveFees");
  const tell = useTell();
  const readOn = day ?? today;

  /** The fees of one code in one schedule, as they are now. */
  const reread = useCallback(
    async (FeeSched: number, CodeNum: number): Promise<readonly Fee[]> => {
      const { data } = await ask("listFees", { Query: { FeeSched, CodeNum, EffectiveOn: readOn, Limit: part } }, {});
      memory.setQueryData<Read>(
        keyOf(FeeSched, readOn),
        (before) =>
          before && { ...before, data: [...before.data.filter((one) => one.CodeNum !== CodeNum), ...data.Items] },
      );
      return data.Items;
    },
    [memory, readOn],
  );
  const send = useCallback(
    async (one: FeeSave, sched: number, code: number) => {
      const saved = await save({ Body: { Fees: [one] } });
      const rows = await reread(sched, code).catch(() => []);
      void memory.invalidateQueries({ queryKey: ["listFees", { Query: { CodeNum: code } }] });
      if (!saved.ok) return { error: saved.error };
      return { row: rows.find(({ FeeNum }) => FeeNum === saved.data.FeeNums[0]) };
    },
    [save, reread, memory],
  );
  return useCallback(
    async (text: string, fee: Fee | undefined, { sched, place, group }: FeeColumn, code: Code): Promise<boolean> => {
      const { value, isWrong } = readFee(text);
      if (isWrong) {
        tell({ kind: "danger", text: `"${text}" is no amount. The fee is as it was.` });
        return false;
      }
      const one = savingOf(value, fee, { code: code.CodeNum, place, isGlobal: sched.IsGlobal, day });
      if (!one) return false;
      const shared =
        isGrouped && !group && place.provider === 0
          ? groups.find((other) => other.sched === sched.FeeSchedNum && other.clinics.includes(place.clinic))
          : undefined;
      if (shared) {
        const where = `${sched.Description} for ${clinicName(place.clinic)} is part of the fee schedule group ${shared.name}.`;
        tell({ kind: "danger", text: `${where} The fees must be edited at the group level.` });
        return false;
      }
      const { error, row } = await send(one, sched.FeeSchedNum, code.CodeNum);
      if (error) {
        tell({ kind: "danger", text: `The fee isn't saved. ${faultText(error)}` });
        return false;
      }
      const back = undoOf(fee, one, row);
      tell({
        kind: "done",
        text: `${code.ProcCode}, ${sched.Description}: ${text.trim() ? "the new fee is saved" : "the fee is deleted"}.`,
        ...(back && {
          undo: () =>
            void send(back, sched.FeeSchedNum, code.CodeNum).then((undone) => {
              if (undone.error) tell({ kind: "danger", text: faultText(undone.error) });
            }),
        }),
      });
      return true;
    },
    [day, groups, isGrouped, clinicName, send, tell],
  );
}

type Code = { CodeNum: number; ProcCode: string };

/** What counts for a code in a column. */
export const feeIn = (index: FeeIndex, code: number, { sched, place }: FeeColumn): Fee | undefined =>
  feeOf(index, code, place, sched.IsGlobal);

/** All fees of one code that are in effect today. */
export const useCodeFees = (CodeNum: number, EffectiveOn: Day) =>
  useApi("listFees", { Query: { CodeNum, EffectiveOn, Limit: part } }, { old: { types: ["fee.*"] } });
