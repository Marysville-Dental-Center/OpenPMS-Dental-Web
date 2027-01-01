// SPDX-License-Identifier: AGPL-3.0-or-later
// One commlog beside whatever page one is on (docs/pages/commlog.md): a new one for a patient, or one that is stored.

import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import type { PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Locked } from "../../../ui/States";
import { CommlogForm } from "../CommlogForm";

type Props = PanelProps<"commlog">;

export default function CommlogPanel({ inputs, onClose }: Props) {
  return "CommlogNum" in inputs ? (
    <Existing CommlogNum={inputs.CommlogNum} onClose={onClose} />
  ) : (
    <New PatNum={inputs.PatNum} onClose={onClose} />
  );
}

const useNeeded = () => useLists("Defs", "Prefs", "Userods");

function New({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { lists, error, refetch } = useNeeded();
  const { missing, isKnown } = useRights();
  const blocked = missing("CommlogCreate");
  if (blocked.needs || blocked.why)
    return (
      <Panel title="Commlog" onClose={onClose}>
        <Locked {...blocked} />
      </Panel>
    );
  if (!lists || !isKnown) return <Waiting error={lists ? null : error} retry={refetch} onClose={onClose} />;
  return <CommlogForm of={{ PatNum }} lists={lists} onClose={onClose} />;
}

function Existing({ CommlogNum, onClose }: { CommlogNum: number; onClose: () => void }) {
  const { lists, error, refetch } = useNeeded();
  const { isKnown } = useRights();
  const answer = useApi("getCommlog", { Path: { CommlogNum } }, { old: { types: ["commlog.*"] } });
  if (answer.error instanceof ApiError && answer.error.status === 404)
    return (
      <Panel title="Commlog" onClose={onClose}>
        <p>This commlog has been deleted by another user.</p>
      </Panel>
    );
  if (!lists || !answer.data || !isKnown)
    return (
      <Waiting
        error={answer.error ?? error}
        retry={() => {
          refetch();
          if (answer.error) void answer.refetch();
        }}
        onClose={onClose}
      />
    );
  const { data: commlog, etag } = answer.data;
  return <CommlogForm of={{ commlog, etag }} lists={lists} onClose={onClose} />;
}

function Waiting({ error, retry, onClose }: { error: unknown; retry: () => void; onClose: () => void }) {
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="Commlog" onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
