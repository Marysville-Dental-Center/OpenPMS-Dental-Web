// SPDX-License-Identifier: AGPL-3.0-or-later
// Statement and its menu: the statement is made, those that count as sent are drawn and filed at once, and then it shows.
import { useEffect, useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Making } from "./make";
import { StatementPanel } from "./StatementPanel";
import { useStatementSaves } from "./saves";

const inDoubt = "The statement may be in the account all the same, as sent. Look there before you make it again.";
const leftOver = "The statement could not be deleted again, and stands in the account as sent. Delete it there.";

export function NewStatement({ making, onClose }: { making: Making; onClose: () => void }) {
  const tell = useTell();
  const saves = useStatementSaves();
  const [StatementNum, setStatementNum] = useState<number | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const isBegun = useRef(false);
  const isCanceled = useRef(false);
  const isSent = "IsSent" in making.body && making.body.IsSent === true;

  const make = async () => {
    const made = await saves.create(making);
    if (!made.ok) return setFault(isInDoubt(made.error) ? inDoubt : wordsOf(made.error));
    const number = made.data.StatementNum ?? 0;
    const takeBack = async () => {
      const gone = await saves.takeBack(number);
      const isGone = gone.ok && gone.data.NotDeleted.length === 0;
      if (!isGone) tell({ kind: "danger", text: leftOver });
      return isGone;
    };
    if (isCanceled.current) return void (await takeBack());
    if (isSent) {
      const drawn = await saves.draw(number);
      if (isCanceled.current) return void (await takeBack());
      if (!drawn.ok) {
        // Without its document nobody has got it: it doesn't stay as sent.
        await takeBack();
        return setFault(wordsOf(drawn.error));
      }
    }
    setStatementNum(number);
  };
  // Once, when the panel opens: making it twice would leave two statements.
  useEffect(() => {
    if (isBegun.current) return;
    isBegun.current = true;
    void make();
  });

  if (StatementNum)
    return (
      <StatementPanel
        StatementNum={StatementNum}
        // The ones that are drawn at once stay, as in the Windows app. An e-mail that isn't sent takes its statement along.
        isFresh={!isSent || making.kind === "email"}
        opensEmail={making.kind === "email"}
        onClose={onClose}
      />
    );
  const cancel = () => {
    isCanceled.current = true;
    onClose();
  };
  return (
    <Panel
      title="Statement"
      isWide
      onClose={cancel}
      buttons={<Button onPress={cancel}>{fault ? "Close" : "Cancel"}</Button>}
      message={fault && <Bar kind="danger">{fault}</Bar>}
    >
      {!fault && <Loading>Drawing the statement...</Loading>}
    </Panel>
  );
}
