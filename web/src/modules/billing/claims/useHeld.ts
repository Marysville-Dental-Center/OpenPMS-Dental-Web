// SPDX-License-Identifier: AGPL-3.0-or-later
// The claims held: what the page reads, as one list.
import { useMemo } from "react";
import { useApi } from "../../../app/data";
import type { Intervention, Mailing, Payer } from "./held";
import { claimNumsOf, type HeldRow, heldRows } from "./held-rows";

const nothing: readonly never[] = [];
const Limit = 1000;

export interface Held {
  rows: readonly HeldRow[];
  interventions: readonly Intervention[];
  payerOf: (PayerNum: number | null | undefined) => Payer | undefined;
  mailings: readonly Mailing[];
}

export function useHeld(): { held: Held | undefined; error: unknown; refetch: () => Promise<void> } {
  const held = useApi("listClearinghouseDeliveries", { Query: { State: "Held", Limit } });
  // Only the newest delivery of each claim: an older one that failed was sent again since.
  const failed = useApi("listClearinghouseDeliveries", { Query: { State: "Failed", Latest: true, Limit } });
  const mailings = useApi("listClearinghouseMailings", { Query: { Limit } });
  const holds = useApi("listClaimSeatHolds", {});
  const interventions = useApi("listClearinghouseInterventions", { Query: { State: "Open" } });
  const payers = useApi("listClearinghousePayers", { Query: { Limit } });
  const lists = useMemo(
    () =>
      held.data && failed.data && mailings.data && holds.data
        ? {
            held: held.data.data.Items,
            failed: failed.data.data.Items,
            mailings: mailings.data.data.Items,
            holds: holds.data.data.Items,
          }
        : undefined,
    [held.data, failed.data, mailings.data, holds.data],
  );
  const ClaimNums = useMemo(() => (lists && claimNumsOf(lists)[0]) ?? [], [lists]);
  const names = useApi("getClaimsToSend", { Query: { ClaimNums } }, { isOn: ClaimNums.length > 0, keepsLast: true });
  const all = [held, failed, mailings, holds];
  const claims = names.data?.data.Items ?? nothing;
  const areNamed = ClaimNums.length === 0 || names.data !== undefined || names.error !== null;
  const result = useMemo((): Held | undefined => {
    if (!lists || !areNamed) return undefined;
    const byNum = new Map((payers.data?.data.Items ?? nothing).map((payer) => [payer.PayerNum, payer]));
    return {
      rows: heldRows({ ...lists, claims }),
      interventions: interventions.data?.data.Items ?? nothing,
      payerOf: (PayerNum) => byNum.get(PayerNum ?? 0),
      mailings: lists.mailings,
    };
  }, [lists, areNamed, claims, payers.data, interventions.data]);
  return {
    held: result,
    error: result ? null : (all.find(({ error }) => error)?.error ?? null),
    refetch: async () => {
      await Promise.all([...all, interventions].map((one) => one.refetch()));
    },
  };
}
