// SPDX-License-Identifier: AGPL-3.0-or-later
// Attachments for the Claim beside the page: from Edit Procedure, and by itself after a completion.
import { useApi } from "../../../app/data";
import { NotRead } from "../../../app/NotRead";
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { ForClaim, title, useEntries } from "../attachments/ForClaim";
import { useChartLists } from "../lists";

export default function ProcedureAttachments({ inputs: { ProcNums }, onClose }: PanelProps<"procedure-attachments">) {
  const { data, error, refetch } = useEntries(ProcNums);
  const entries = data?.entries;
  const { lists, error: listsError, refetch: readLists } = useChartLists();
  const server = useApi("getCapabilities", {});
  const fault = error ?? listsError ?? server.error;
  if (entries && entries.length > 0 && lists && server.data)
    return (
      <ForClaim
        entries={entries}
        lists={lists}
        parts={server.data.data.Parts}
        onDone={onClose}
        frame={({ children, ...rest }) => (
          <Panel title={title} isWide onClose={onClose} hasCancel {...rest}>
            {children}
          </Panel>
        )}
      />
    );
  return (
    <Panel title={title} isWide onClose={onClose}>
      {entries?.length === 0 ? (
        <p>The payers need no pictures or narrative for these procedures.</p>
      ) : fault ? (
        <NotRead
          error={fault}
          onRetry={() => {
            void refetch();
            readLists();
            void server.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
