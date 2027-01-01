// SPDX-License-Identifier: AGPL-3.0-or-later
// What the insurance will pay with what is typed and not saved yet, and the practice's fee for another code. Both are worked out by the API.
import { useEffect, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { forEstimate, type Values } from "./editing";
import { isWithBox } from "./estimates";

type Estimate = Schemas["ClaimProc"];
type Request = Schemas["ClaimEstimatePreviewRequest"];

const requestOf = (PatNum: number, ProcNum: number | null, Procedure: Values, isOtherCode: boolean): Request => ({
  PatNum,
  Procedures: [{ ProcNum, Procedure, ...(isOtherCode && { IsInitialEntry: true }) }],
});

/** The fee that the practice charges for it; null where the API says none. */
export async function scheduledFee(PatNum: number, ProcNum: number | null, values: Values): Promise<number | null> {
  const Body = requestOf(PatNum, ProcNum, forEstimate(values), true);
  const { data } = await read("previewClaimEstimates", { Body });
  return data.Items[0]?.ScheduledFee ?? null;
}

/** So long after the last key, in milliseconds. */
const pause = 400;

/** The same a moment after it has come to rest. */
function useRested<T>(value: T): T {
  const text = JSON.stringify(value);
  const [rested, setRested] = useState({ text, value });
  useEffect(() => {
    if (rested.text === text) return;
    const timer = setTimeout(() => setRested({ text, value }), pause);
    return () => clearTimeout(timer);
  });
  return rested.value;
}

export function useEstimates(
  PatNum: number,
  ProcNum: number | null,
  {
    changes,
    noBill,
    stored,
  }: { changes: Values /** Null: not clicked. */; noBill: boolean | null; stored: readonly Estimate[] },
): {
  rows: readonly Estimate[] /** They are for what is typed. */;
  isPreview: boolean;
  isWaiting: boolean;
  /** The fee that the practice charges for it. */
  fee: number | null;
  error: unknown;
} {
  const own = { ...forEstimate(changes), ...(noBill !== null && { NoBillIns: noBill }) };
  const now = { own, rows: noBill === null ? [] : stored };
  const rested = useRested(now);
  const isWanted = Object.keys(own).length > 0;
  const Body: Request = {
    ...requestOf(PatNum, ProcNum, rested.own, ProcNum === null || "CodeNum" in rested.own),
    ...(rested.rows.length > 0 &&
      // With another code the old estimates go.
      !("CodeNum" in rested.own) && {
        ClaimProcs: rested.rows.map((one) => ({
          ClaimProcNum: one.ClaimProcNum ?? null,
          ProcIndex: 0,
          PlanNum: one.PlanNum ?? 0,
          InsSubNum: one.InsSubNum ?? 0,
          NoBillIns: isWithBox(one) ? (noBill ?? one.NoBillIns ?? false) : (one.NoBillIns ?? false),
        })),
      }),
  };
  const { data, error, isFetching } = useApi(
    "previewClaimEstimates",
    { Body },
    {
      isOn: isWanted && Object.keys(rested.own).length > 0,
      keepsLast: true,
      old: { types: ["claimproc.*", "patplan.*", "insplan.*", "benefit.*"], PatNum },
    },
  );
  if (!isWanted) return { rows: stored, isPreview: false, isWaiting: false, fee: null, error: null };
  const isResting = JSON.stringify(rested) === JSON.stringify(now);
  const rows = data?.data.Items[0]?.ClaimProcs;
  return {
    rows: rows ?? stored,
    isPreview: rows !== undefined,
    isWaiting: !isResting || isFetching,
    fee: data?.data.Items[0]?.ScheduledFee ?? null,
    error,
  };
}
