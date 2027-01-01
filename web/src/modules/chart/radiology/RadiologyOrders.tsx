// SPDX-License-Identifier: AGPL-3.0-or-later
// Radiology Order List (docs/pages/radiology-orders.md): the radiology orders of all patients that wait for the provider who is signed in.
// Whose they are and who may approve them says the API.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { nameOf, usePatient } from "../../../app/patient";
import { addressFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { MenuEntries } from "../../../ui/Menu";
import { Empty, Loading } from "../../../ui/States";
import styles from "./RadiologyOrders.module.css";
import { linesOf, type Order, type Seen, since } from "./since";

const keyOf = (order: Order) => order.ProcNum;
const counted = (count: number) => (count === 1 ? "1 radiology order" : `${count} radiology orders`);
const none: readonly Order[] = [];
/** For a save without an answer. */
const approving = { record: "this", words: { done: "approved", again: "Approve again" } };

export function RadiologyOrders() {
  const router = useRouter();
  const inPractice = useInPractice();
  const { select } = usePatient();
  const { missing, missingAny } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const { lists, error: listsError, refetch: readLists } = useLists("ProcedureCodes", "Providers");
  const answer = useApi("listRadiologyOrders", {});
  const { save, isSaving } = useSave("setProceduresCpoe", approving);
  /** Each as it was when somebody marked it. */
  const [marked, setMarked] = useState<ReadonlyMap<number, Order>>(new Map());

  const orders = answer.data?.data.Items ?? none;
  // Marks stay with the orders when the list is read again. One that somebody else approved meanwhile is no longer among them.
  const chosen = orders.filter(({ ProcNum }) => marked.has(ProcNum));
  const ProvNum = answer.data?.data.ProvNum ?? null;
  /** As the list is at the moment, also for a question that stands open while it changes. */
  const now = useRef({ all: orders, chosen, ProvNum });
  now.current = { all: orders, chosen, ProvNum };

  const columns = useMemo<readonly Column<Order>[]>(() => {
    const codes = new Map(lists?.ProcedureCodes.map((code) => [code.CodeNum, code]));
    return [
      {
        id: "Date",
        head: "Date",
        width: 90,
        text: ({ AptDateTime }) => shortDate(inPractice(AptDateTime).day),
        sortBy: ({ AptDateTime }) => Date.parse(AptDateTime),
      },
      { id: "Name", head: "Name", width: 180, grow: 1, text: nameOf },
      { id: "Code", head: "Code", width: 70, text: ({ CodeNum }) => codes.get(CodeNum)?.ProcCode ?? "" },
      { id: "Abbr", head: "Abbr", width: 76, text: ({ CodeNum }) => codes.get(CodeNum)?.AbbrDesc ?? "" },
      {
        id: "Description",
        head: "Description",
        width: 130,
        grow: 1,
        isWrapped: true,
        text: ({ CodeNum }) => codes.get(CodeNum)?.Descript ?? "",
      },
    ];
  }, [lists, inPractice]);

  const approve = async (some: readonly Order[]) => {
    const saved = await save(
      { Body: { ProcNums: some.map(keyOf) } },
      { screens: [{ name: "listRadiologyOrders", inputs: {} }] },
    );
    if (saved.ok) {
      setMarked(new Map());
      tell({ kind: "done", text: `${counted(some.length)} approved.` });
      return;
    }
    const { title, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    // Others may have been quicker.
    void answer.refetch();
  };
  const wordsOf = (order: Order) =>
    [
      nameOf(order),
      lists?.ProcedureCodes.find(({ CodeNum }) => CodeNum === order.CodeNum)?.ProcCode,
      shortDate(inPractice(order.AptDateTime).day),
    ]
      .filter(Boolean)
      .join(", ");
  /**
   * A provider puts their name to these orders: what is sent is what they have seen. `seen`: what the marks were about; null asks first.
   * Whenever the list has other ones by then, it says which, and asks anew.
   */
  const approveSeen = async (which: "all" | "chosen", seen: Seen | null) => {
    const [title, yes] =
      which === "all"
        ? ["Approve all radiology orders?", "Approve All"]
        : ["Approve the selected radiology orders?", "Approve Selected"];
    for (let last = seen; ; ) {
      const is: Seen = { ProvNum: now.current.ProvNum, orders: now.current[which] };
      const found = last && since(last, is);
      if (last && !found) return approve(is.orders);
      if (is.orders.length === 0) {
        tell({ kind: "info", text: "Nothing was approved: these orders don't wait any more." });
        return;
      }
      const isSure = await ask({
        title,
        text: (
          <>
            {found && <p>The list has changed meanwhile, and nothing is approved yet.</p>}
            {found && linesOf(found, wordsOf).map((line) => <p key={line}>{line}</p>)}
            <p>{`${counted(is.orders.length)} will be approved. This can't be taken back.`}</p>
          </>
        ),
        yes,
      });
      if (!isSure) return;
      last = is;
    }
  };

  const goTo = async (place: "chart" | "family", { PatNum }: Order) => {
    await select(PatNum);
    router.history.push(addressFor(place, "", PatNum) ?? "/");
  };
  const toChart = missing("ChartModule");
  const menu = ([order, ...others]: readonly Order[]): MenuEntries =>
    order && others.length === 0
      ? [
          { text: "See Chart", keys: "Enter", ...toChart, onSelect: () => void goTo("chart", order) },
          { text: "See Family", ...missing("FamilyModule"), onSelect: () => void goTo("family", order) },
        ]
      : [];

  const may = missingAny(["ChartModule", "AppointmentsModule"]);
  const provider = lists?.Providers.find(({ ProvNum }) => ProvNum === answer.data?.data.ProvNum);
  const hasProvider = Boolean(answer.data?.data.ProvNum);
  const trouble = answer.error ?? listsError;
  const retry = () => {
    readLists();
    void answer.refetch();
  };
  return (
    <div className={styles.page}>
      <PageHead
        title="Radiology Order List"
        {...(provider && { about: provider.Abbr })}
        actions={
          hasProvider && (
            <>
              <Button
                busy={isSaving}
                {...(orders.length === 0 && { why: "No radiology orders wait for approval." })}
                {...may}
                onPress={() => void approveSeen("all", null)}
              >
                Approve All
              </Button>
              <Button
                kind="primary"
                busy={isSaving}
                {...(chosen.length === 0 && { why: "Please select at least one radiology order to approve." })}
                {...may}
                onPress={() =>
                  void approveSeen("chosen", {
                    ProvNum,
                    orders: chosen.map((one) => marked.get(one.ProcNum) ?? one),
                  })
                }
              >
                Approve Selected
              </Button>
            </>
          )
        }
      />
      {answer.data && answer.error && (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${troubleOf(answer.error).title}. What you see may have changed since.`}
        </Bar>
      )}
      {answer.data && lists ? (
        hasProvider ? (
          <>
            <p className={styles.about}>
              Radiology orders on scheduled appointments that need to be approved by the provider who is signed in.
            </p>
            <div className={styles.list}>
              <Grid
                label="Non-CPOE Radiology Orders"
                rows={orders}
                columns={columns}
                rowKey={keyOf}
                selection="many"
                hasChecks
                selected={new Set(chosen.map(keyOf))}
                onSelect={(keys) =>
                  // One that was marked before stays as it was seen then.
                  setMarked((before) => {
                    const marks = orders.filter(({ ProcNum }) => keys.has(ProcNum));
                    return new Map(marks.map((one) => [one.ProcNum, before.get(one.ProcNum) ?? one]));
                  })
                }
                onOpen={(order) => {
                  if (!toChart.needs && !toChart.why) void goTo("chart", order);
                }}
                menu={menu}
                empty="No radiology orders wait for approval."
              />
            </div>
          </>
        ) : (
          <Empty title="No radiology orders">
            <p>They wait for the provider who ordered them. The user who is signed in is no provider.</p>
          </Empty>
        )
      ) : trouble ? (
        <NotRead error={trouble} onRetry={retry} />
      ) : (
        <Loading>Reading the radiology orders</Loading>
      )}
    </div>
  );
}
