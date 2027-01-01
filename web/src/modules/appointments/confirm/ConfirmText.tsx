// SPDX-License-Identifier: AGPL-3.0-or-later
// "Send Confirmation Text" of one appointment: what the Confirmation List does with a row, with the same care, and the status with it.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useSidePanel } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import type { Row, Who } from "./rows";
import { type ReachLists, useReach } from "./useReach";

const title = "Send Confirmation Text";

export function ConfirmText({ AptNum }: { AptNum: number }) {
  const { close } = useSidePanel();
  const { lists, error: wrong, refetch } = useLists("Prefs", "Defs", "Clinics", "Providers", "EmailAddresses");
  const answer = useApi("listConfirmations", { Query: { AptNums: [AptNum] } });
  const row = answer.data?.data.Items[0];
  if (lists && row) return <One key={AptNum} row={row} people={answer.data?.data.Patients ?? []} lists={lists} />;
  const error = wrong ?? (answer.data ? null : answer.error);
  return (
    <Panel title={title} onClose={close}>
      {error ? (
        <NotRead
          error={error}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : answer.data ? (
        <Bar kind="warning">This appointment has been deleted by another user.</Bar>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function One({ row, people, lists }: { row: Row; people: readonly Who[]; lists: ReachLists }) {
  const { close } = useSidePanel();
  const whoOf = (PatNum: number) => people.find((one) => one.PatNum === PatNum);
  const { panelFor, whyNot } = useReach(lists, whoOf, false, "ScheduleMessage");
  const why = whyNot("text");
  // As it was when it opened: what is read again meanwhile begins nothing anew.
  const [panel] = useState(() => (why ? null : panelFor("text", [row])));
  return (
    panel ?? (
      <Panel title={title} onClose={close}>
        <Bar kind="warning">{why}</Bar>
      </Panel>
    )
  );
}
