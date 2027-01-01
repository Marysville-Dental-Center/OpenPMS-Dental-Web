// SPDX-License-Identifier: AGPL-3.0-or-later
// A PDF of the record, in the browser's viewer without the browser's own buttons: what leaves it leaves by a button that the audit trail
// hears of.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Operations } from "../../../api/types";
import { useFile } from "../../../app/files";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { Failed, Loading } from "../../../ui/States";

/** To print it: here it is shown as a paper, which the audit trail calls "previewed". */
export function PdfPaper({ docNum, title }: { docNum: number; title: string }) {
  const { close } = useSidePanel();
  return (
    <Panel title="Print" about={title} isWide onClose={close}>
      <StoredPdf docNum={docNum} title={title} isPaper />
    </Panel>
  );
}

interface Line {
  Action: Operations["logPrinting"]["Body"]["Action"];
  /** Each press of Print is a print of its own. */
  act: number;
}

export function StoredPdf({ docNum, title, isPaper = false }: { docNum: number; title: string; isPaper?: boolean }) {
  const { file, error, isReading, retry } = useFile("getDocumentFile", { Path: { DocNum: docNum } });
  const { save, isSaving } = useSave("logPrinting");
  const [left, setLeft] = useState<readonly Line[]>([]);
  const acts = useRef(0);
  const enter = useCallback(
    async (line: Line) => {
      const { Action, act } = line;
      const { ok } = await save({ Body: { Kind: "ImagePdf", DocNum: docNum, Action } }, { act });
      setLeft((lines) => [...lines.filter((one) => one.act !== act), ...(ok ? [] : [line])]);
    },
    [docNum, save],
  );
  const enterNew = useCallback(
    (Action: Line["Action"]) => {
      acts.current += 1;
      void enter({ Action, act: acts.current });
    },
    [enter],
  );
  const isNoted = useRef(false);
  useEffect(() => {
    if (!file || !isPaper || isNoted.current) return;
    isNoted.current = true;
    enterNew("Previewed");
  }, [file, isPaper, enterNew]);

  if (isReading) return <Loading />;
  if (!file) {
    const trouble = troubleOf(error);
    return (
      <Failed title="The file can't be shown" request={trouble.request} onRetry={retry}>
        <p>{[trouble.title, trouble.text].filter(Boolean).join(" ")}</p>
      </Failed>
    );
  }
  return (
    <>
      {left.length > 0 && (
        <Bar
          kind="warning"
          actions={
            <Button busy={isSaving} onPress={() => left.forEach((line) => void enter(line))}>
              Enter it
            </Button>
          }
        >
          {left.some(({ Action }) => Action === "Printed")
            ? "The audit trail doesn't have this print yet."
            : "The audit trail doesn't have yet that this was shown for printing."}
        </Bar>
      )}
      <PdfViewer title={title} file={file} print={{ onPrint: () => enterNew("Printed") }} />
    </>
  );
}
