// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim as it was read last, for its page and for the panels beside it: these read it themselves, so they have what a save has changed.
import type { ReactNode } from "react";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { type Lists, useAccountLists } from "../lists";
import type { Data } from "./claim-rows";

export function useClaim(ClaimNum: number, isOn = true) {
  const lists = useAccountLists();
  const answer = useApi("getClaimEdit", { Path: { ClaimNum }, Query: { Parts: ["PaymentEntry"] } }, { isOn });
  return {
    lists: lists.lists,
    data: answer.data?.data,
    error: answer.data ? lists.error : (answer.error ?? lists.error),
    again: () => {
      lists.refetch();
      if (answer.error) void answer.refetch();
    },
  };
}

export interface Opened {
  ClaimNum: number;
  onClose: () => void;
}

/** A panel that shows its claim as soon as it is there. */
export function OfClaim({
  ClaimNum,
  title,
  onClose,
  children,
}: Opened & { title: string; children: (read: { data: Data; lists: Lists }) => ReactNode }) {
  const { data, lists, error, again } = useClaim(ClaimNum);
  if (data && lists) return children({ data, lists });
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={again}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
