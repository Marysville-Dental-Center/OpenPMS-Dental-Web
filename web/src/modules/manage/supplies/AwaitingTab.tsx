// SPDX-License-Identifier: AGPL-3.0-or-later
// Awaiting Materials: completed procedures for which nobody has said yet what was used (FormSupplyProcPendings).
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Failed, Loading } from "../../../ui/States";
import { whenText } from "../messages/messages";
import { MaterialsPanel } from "./MaterialsPanel";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import { numberingOf, supplyWords } from "./words";

type Pending = Schemas["SupplyProcPendingShown"];
const keyOf = (one: Pending) => one.ProcNum ?? 0;
const nobody: ReadonlySet<Key> = new Set();
const noRows: readonly Pending[] = [];

export function AwaitingTab({ practice }: { practice: Practice }) {
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const { open, close } = useSidePanel();
  const { lists } = useLists("Prefs");
  const answer = useApi("listSupplyProcPendingsShown", { Query: {} });
  const rows = answer.data?.data.Items ?? noRows;
  const [selected, setSelected] = useState(nobody);
  const { save: confirm, isSaving } = useSave("confirmSupplyMaterials");
  const numbering = numberingOf(lists?.Prefs);
  const { users } = practice;
  const columns = useMemo<readonly Column<Pending>[]>(
    () => [
      {
        id: "completed",
        head: "Completed",
        width: 140,
        text: (one) => whenText(one.DateTimeEntry, today),
        sortBy: (one) => one.DateTimeEntry ?? "",
      },
      {
        id: "patient",
        head: "Patient",
        width: 130,
        grow: 1,
        text: (one) => [one.LName, one.FName].filter(Boolean).join(", "),
      },
      {
        id: "day",
        head: "Proc Date",
        width: 88,
        text: (one) => shortDate(one.ProcDate),
        sortBy: (one) => one.ProcDate ?? "",
      },
      { id: "code", head: "Code", width: 72, text: (one) => one.ProcCode },
      {
        id: "tooth",
        head: "Tooth",
        width: 52,
        text: (one) => (one.ToothNum ? toothShown(one.ToothNum, numbering) : ""),
      },
      { id: "description", head: "Description", width: 140, grow: 2, text: (one) => one.Descript },
      {
        id: "user",
        head: "User",
        width: 96,
        text: (one) =>
          one.UserNum ? (users.find(({ UserNum }) => UserNum === one.UserNum)?.UserName ?? "") : "(no user)",
      },
    ],
    [today, numbering, users],
  );
  const marked = rows.filter((one) => selected.has(keyOf(one)));
  const noMark = marked.length === 0 ? { why: "Please select one or more procedures first." } : {};
  const materials = (of: readonly Pending[]) =>
    void open(
      <MaterialsPanel
        ProcNums={of.map(keyOf)}
        practice={practice}
        onDone={() => {
          setSelected(nobody);
          void answer.refetch();
        }}
        onClose={close}
      />,
      { name: `materials ${of.map(keyOf).join()}` },
    );
  const none = async () => {
    const isSure = await ask({
      title: "No Materials",
      text: "Confirm that the selected procedures used no materials? Nothing is deducted.",
      yes: "No materials were used",
    });
    if (!isSure) return;
    const saved = await confirm({ Body: { ProcNums: marked.map(keyOf), Lines: [] } });
    void answer.refetch();
    if (saved.ok) setSelected(nobody);
    else tell({ kind: "danger", text: supplyWords(saved.error) });
  };
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <div className={styles.main}>
      <div className={styles.filters}>
        <p className={styles.quiet}>
          Completed procedures whose materials were not confirmed: nothing was deducted for them yet.
        </p>
        <div className={styles.end}>
          <Button kind="primary" {...noMark} onPress={() => materials(marked)}>
            Materials
          </Button>
          <Button busy={isSaving} {...noMark} onPress={() => void none()}>
            No Materials
          </Button>
        </div>
      </div>
      {answer.data ? (
        <div className={styles.grid}>
          <Grid
            label="Awaiting Materials"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selection="many"
            hasChecks
            selected={selected}
            onSelect={setSelected}
            onOpen={(one) => materials([one])}
            menu={(of) => [{ text: "Materials", icon: "edit", onSelect: () => materials(of) }]}
            empty="No procedure awaits its materials."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
