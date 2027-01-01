// SPDX-License-Identifier: AGPL-3.0-or-later
// The selected exam on its paper, beside the list, to look at only: it is opened to change it.
import { useMemo } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { Loading } from "../../../ui/States";
import { draftOf, openedOf } from "../fill/draft";
import { paperOf } from "../fill/paper";
import { SheetPaper } from "../fill/SheetPaper";
import { momentText } from "../records";
import styles from "./ExamSheets.module.css";

const nothing = () => {};

export function Preview({ SheetNum, PatNum }: { SheetNum: number; PatNum: number }) {
  const { lists, error: listsError, refetch } = useLists("AutoNotes");
  const answer = useApi("getSheetWhole", { Path: { SheetNum } }, { old: { types: ["sheet.*"], PatNum } });
  const opened = useMemo(() => {
    if (!answer.data || !lists) return null;
    const notes = new Map(lists.AutoNotes.map((one) => [one.AutoNoteNum, one.MainText]));
    return openedOf(answer.data.data, answer.data.etag, notes);
  }, [answer.data, lists]);
  const error = answer.error ?? listsError;
  if (!opened)
    return error ? (
      <NotRead
        error={error}
        onRetry={() => {
          refetch();
          void answer.refetch();
        }}
      />
    ) : (
      <Loading>Reading the exam</Loading>
    );
  const { fields } = draftOf(opened);
  return (
    // Nothing on it can be pressed or typed into, and Tab passes it by.
    <div inert>
      <SheetPaper
        key={SheetNum}
        opened={opened}
        fields={fields}
        paper={paperOf(opened.sheet)}
        isLocked
        areTextsOpen={false}
        tool="type"
        prefix="shown"
        box={({ key, DateTimeSig }) => {
          const { IsSigned = false, Valid = null } = opened.signatures.get(key) ?? {};
          const words = Valid === false ? "Invalid signature" : `Signed ${momentText(DateTimeSig)}`;
          return <span className={styles.box}>{IsSigned ? words : ""}</span>;
        }}
        onChange={nothing}
        onText={nothing}
        onPrompt={nothing}
      />
    </div>
  );
}
