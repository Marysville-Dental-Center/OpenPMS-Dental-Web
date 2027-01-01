// SPDX-License-Identifier: AGPL-3.0-or-later
// Radiology Order List (docs/pages/radiology-orders.md): the radiology orders of all patients that wait for the provider who is signed in.
// Whose they are and who may approve them says the API.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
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

type Order = Schemas["RadiologyOrder"];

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
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());

  const orders = answer.data?.data.Items ?? none;
  // Marks stay with the orders when the list is read again. One that somebody else approved meanwhile is no longer among them.
  const chosen = orders.filter(({ ProcNum }) => marked.has(ProcNum));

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
      setMarked(new Set());
      tell({ kind: "done", text: `${counted(some.length)} approved.` });
      return;
    }
    const { title, text } = troubleOf(saved.error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    // Others may have been quicker.
    void answer.refetch();
  };
  const approveAll = async () => {
    const isSure = await ask({
      title: "Approve all radiology orders?",
      text: `${counted(orders.length)} will be approved. This can't be taken back.`,
      yes: "Approve All",
    });
    if (isSure) await approve(orders);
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
                onPress={() => void approveAll()}
              >
                Approve All
              </Button>
              <Button
                kind="primary"
                busy={isSaving}
                {...(chosen.length === 0 && { why: "Please select at least one radiology order to approve." })}
                {...may}
                onPress={() => void approve(chosen)}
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
                onSelect={(keys) => setMarked(new Set([...keys].map(Number)))}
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
