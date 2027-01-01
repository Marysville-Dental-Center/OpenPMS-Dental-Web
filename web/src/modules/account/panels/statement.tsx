// SPDX-License-Identifier: AGPL-3.0-or-later
// One statement (docs/pages/statement.md). For a patient it is a new one with every option, as More Options makes it.
import { useMemo } from "react";
import type { PanelProps } from "../../../app/panels";
import { useToday } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { useAccountLists } from "../lists";
import { statementBody } from "../statements/make";
import { NewStatement } from "../statements/NewStatement";
import { StatementPanel } from "../statements/StatementPanel";

export default function Statement({ inputs, onClose }: PanelProps<"statement">) {
  if ("StatementNum" in inputs) return <StatementPanel StatementNum={inputs.StatementNum} onClose={onClose} />;
  return <OfPatient PatNum={inputs.PatNum} onClose={onClose} />;
}

function OfPatient({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { lists } = useAccountLists();
  const today = useToday();
  const making = useMemo(() => {
    if (!lists) return null;
    const about = { PatNum, guarantor: PatNum, today, balance: undefined, isByServiceDate: false };
    return { kind: "more-options" as const, body: statementBody("more-options", about, lists) };
  }, [lists, PatNum, today]);
  if (making) return <NewStatement making={making} onClose={onClose} />;
  return (
    <Panel title="Statement" isWide onClose={onClose}>
      <Loading />
    </Panel>
  );
}
