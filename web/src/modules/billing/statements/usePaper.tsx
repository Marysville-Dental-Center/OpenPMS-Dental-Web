// SPDX-License-Identifier: AGPL-3.0-or-later
// One statement on paper. One that was sent is shown as it was filed; one that waits is drawn now, and counts as sent once it is printed.
import { useCallback } from "react";
import { ask as askApi } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPaper } from "../../../app/paper";
import { useSave } from "../../../app/saving";
import { AskedPaper } from "../AskedPaper";
import { wordsFor } from "../parts";
import { paperOf } from "./paperOf";

export function useStatementPaper({
  onSent,
  onWrong,
}: {
  onSent: () => void;
  onWrong: (text: string) => void;
}): (StatementNum: number) => Promise<void> {
  const { open } = useSidePanel();
  const openPaper = useOpenPaper();
  const tell = useTell();
  const file = useSave("createStatementDocument").save;
  const unfile = useSave("deleteStatementDocument").save;
  const change = useSave("updateStatements").save;

  /** As the window does it: the paper as it is now is filed with the patient, and the statement counts as sent. */
  const send = useCallback(
    async (StatementNum: number): Promise<string | null> => {
      const Path = { StatementNum };
      try {
        // Read anew: a try before this one may have done a part of it.
        const { data: now } = await askApi("getStatement", { Path });
        if (!now.IsSent) {
          const isToFile = !now.DocNum || !now.IsInvoice;
          if (now.DocNum && isToFile) {
            const gone = await unfile({ Path });
            if (!gone.ok) throw gone.error;
          }
          if (isToFile) {
            const filed = await file({ Path, Body: {} });
            if (!filed.ok) throw filed.error;
          }
          const Changes = { IsSent: true, ...(now.Mode_ === "Email" && { Mode_: "InPerson" as const }) };
          const saved = await change({ Body: { StatementNums: [StatementNum], Changes } });
          if (!saved.ok) throw saved.error;
        }
        tell({ kind: "done", text: "The statement is filed and marked as sent." });
        onSent();
        return null;
      } catch (error) {
        return `The statement is printed, but it is not marked as sent. ${wordsFor(error)} Press Yes again: nothing is printed again.`;
      }
    },
    [change, file, unfile, onSent, tell],
  );

  return useCallback(
    async (StatementNum) => {
      try {
        const { data: statement } = await askApi("getStatement", { Path: { StatementNum } });
        const { paper, note } = paperOf(StatementNum, statement);
        const all = { paper, note, title: "Statement", log: [{ Kind: "Statement" as const, StatementNum }] };
        if (statement.IsSent) return openPaper(all);
        await open(
          <AskedPaper
            {...all}
            question="Did the statement print? Then it is filed in the patient's documents, and counts as sent."
            yes="Yes, mark as sent"
            onYes={() => send(StatementNum)}
          />,
          { name: `statement on paper ${StatementNum}`, comesBack: true, keepsPage: true },
        );
      } catch (error) {
        onWrong(wordsFor(error));
      }
    },
    [open, openPaper, onWrong, send],
  );
}
