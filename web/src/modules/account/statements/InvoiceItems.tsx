// SPDX-License-Identifier: AGPL-3.0-or-later
// An invoice of the super family, made with nothing selected in the account: one chooses what stands on it (FormInvoiceItemSelect).
import { useEffect, useMemo, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import { amount, date, type Named, nameLF } from "../words";
import type { Making } from "./make";
import styles from "./Statements.module.css";

type Item = Schemas["InvoiceChoice"];
const most = 1_000;
const keyOf = ({ Type, ProcNum, AdjNum, PayPlanChargeNum }: Item): string =>
  `${Type} ${ProcNum ?? AdjNum ?? PayPlanChargeNum}`;

/** What is made of the chosen ones. The server puts it on the head's account. */
export const superInvoice = (
  chosen: readonly Item[],
  { PatNum, SuperFamily, isByServiceDate }: { PatNum: number; SuperFamily: number; isByServiceDate: boolean },
): Extract<Making, { kind: "invoice" }> => ({
  kind: "invoice",
  body: {
    PatNum,
    SuperFamily,
    ProcNums: chosen.flatMap(({ ProcNum }) => ProcNum ?? []),
    AdjNums: chosen.flatMap(({ AdjNum }) => AdjNum ?? []),
    PayPlanChargeNums: chosen.flatMap(({ PayPlanChargeNum }) => PayPlanChargeNum ?? []),
    ...(isByServiceDate && { IsServiceDateView: true }),
  },
});

function columnsOf(lists: Lists, people: ReadonlyMap<number, Named>): readonly Column<Item>[] {
  const code = ({ Type, CodeNum }: Item) =>
    Type === "Adjustment" ? "Adjust" : Type === "PayPlanCharge" ? "Pay Plan" : (lists.code(CodeNum)?.ProcCode ?? "");
  const words = ({ Type, CodeNum, AdjType }: Item) =>
    Type === "Adjustment"
      ? lists.defName(AdjType)
      : Type === "PayPlanCharge"
        ? "Charge Due"
        : (lists.code(CodeNum)?.Descript ?? "");
  const tooth = ({ ToothNum }: Item) => toothShown(ToothNum ?? "", lists.numbering);
  return [
    { id: "date", head: "Date", width: 92, text: (one) => date(one.Date), sortBy: (one) => one.Date ?? "" },
    { id: "patient", head: "PatName", width: 140, grow: 1, text: ({ PatNum }) => nameLF(people.get(PatNum)) },
    { id: "provider", head: "Prov", width: 70, text: ({ ProvNum }) => lists.provider(ProvNum) },
    { id: "code", head: "Code", width: 80, text: code },
    { id: "tooth", head: "Tooth", width: 64, text: tooth },
    { id: "description", head: "Description", width: 160, grow: 2, text: words },
    {
      id: "fee",
      head: "Fee",
      width: 84,
      align: "right",
      text: (one) => amount(one.Amount),
      sortBy: (one) => one.Amount,
    },
  ];
}

export function InvoiceItems({
  PatNum,
  SuperFamily,
  isByServiceDate,
  lists,
  onChoose,
  onClose,
}: {
  PatNum: number;
  /** The head of it. */
  SuperFamily: number;
  isByServiceDate: boolean;
  lists: Lists;
  onChoose: (making: Making) => void;
  onClose: () => void;
}) {
  const [read, setRead] = useState<{ items: readonly Item[]; people: ReadonlyMap<number, Named> } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [excludesZero, setExcludesZero] = useState(true);
  const [ticked, setTicked] = useState<ReadonlySet<Key>>(new Set());
  const [refusal, setRefusal] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt reads the same again
  useEffect(() => {
    let isHere = true;
    (async () => {
      const items: Item[] = [];
      const people = new Map<number, Named>();
      for (;;) {
        const { data } = await ask("listInvoiceChoices", { Query: { SuperFamily, Offset: items.length, Limit: most } });
        if (!isHere) return;
        items.push(...data.Items);
        for (const one of data.Patients) people.set(one.PatNum ?? 0, one);
        if (data.Items.length === 0 || items.length >= data.TotalCount) break;
      }
      setRead({ items, people });
    })().catch((error: unknown) => isHere && setError(error));
    return () => {
      isHere = false;
    };
  }, [SuperFamily, attempt]);

  const rows = useMemo(
    () => (read?.items ?? []).filter((one) => !excludesZero || one.Amount !== 0),
    [read, excludesZero],
  );
  const columns = useMemo(() => (read ? columnsOf(lists, read.people) : []), [read, lists]);
  const chosen = rows.filter((one) => ticked.has(keyOf(one)));
  const choose = (items: readonly Item[]) => {
    if (items.length === 0) return setRefusal("Please select an item first.");
    onChoose(superInvoice(items, { PatNum, SuperFamily, isByServiceDate }));
  };
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel
      title="Select Invoice Items"
      isWide
      onClose={onClose}
      message={refusal && <Bar kind="danger">{refusal}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            why={read ? undefined : "The entries are still on their way."}
            onPress={() => choose(chosen)}
          >
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <span className={styles.quiet} role="status">{`${chosen.length} selected`}</span>
        </>
      }
    >
      <p className={styles.quiet}>
        Adjustments, completed procedures and payment plan charges of the super family that are on no invoice yet.
      </p>
      <div className={styles.choices}>
        <CheckField label="Exclude $0 Fee" checked={excludesZero} onChange={setExcludesZero} />
        <span className={styles.space} />
        <Button onPress={() => setTicked(new Set(rows.map(keyOf)))}>All</Button>
        <Button onPress={() => setTicked(new Set())}>None</Button>
      </div>
      {trouble ? (
        <Failed
          title="The entries cannot be shown now."
          request={trouble.request}
          onRetry={() => {
            setError(null);
            setAttempt((before) => before + 1);
          }}
        >
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : !read ? (
        <Loading />
      ) : (
        <div className={styles.list}>
          <Grid
            label="Invoice items"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selection="many"
            hasChecks
            selected={new Set(chosen.map(keyOf))}
            onSelect={(next) => {
              setRefusal("");
              setTicked(next);
            }}
            onOpen={(one) => choose([one])}
            startsCompact
            empty="There is nothing to put on an invoice."
          />
        </div>
      )}
    </Panel>
  );
}
