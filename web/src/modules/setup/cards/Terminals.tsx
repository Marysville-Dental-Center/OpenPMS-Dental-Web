// SPDX-License-Identifier: AGPL-3.0-or-later
// The card terminals of a clinic (FormPayTerminalEdit.cs, and the grids of FormPayConnectSetup.cs and FormGlobalPaymentsV2Setup.cs).
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Mark } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { changed, type Table, useTable } from "../table";
import { useWhole } from "../whole";
import type { Processor } from "./processors";

type Terminal = Required<Schemas["PayTerminal"]>;
const table: Table<"PayTerminalNum"> = {
  lists: [],
  key: "PayTerminalNum",
  get: "getPayTerminal",
  create: "createPayTerminal",
  update: "updatePayTerminal",
  remove: "deletePayTerminal",
};
type Draft = Pick<Terminal, "Name" | "TerminalID">;

/** Those of the clinic. Rows of before have no word for their processor. */
export const shownTerminals = (all: readonly Terminal[], word: string, clinic: number): readonly Terminal[] =>
  all
    .filter(
      ({ CCIntegration, ClinicNum }) =>
        (CCIntegration === word || (CCIntegration === "" && word === "PayConnect")) && (ClinicNum ?? 0) === clinic,
    )
    .toSorted((one, other) => one.Name.localeCompare(other.Name, "en-US"));

export function Terminals({
  processor,
  clinic,
  clinicName,
}: {
  processor: Processor;
  clinic: number;
  clinicName: string;
}) {
  const word = processor.terminals ?? "";
  const { rows, error, refetch } = useWhole("listPayTerminals", {}, { types: ["payterminal.*"] });
  const { open, close } = useSidePanel();
  const { save, remove, isSaving } = useTable<"PayTerminalNum", Terminal>(table);
  const create = useSave("createPayTerminal");
  const importing = useSave("listCardTerminals");
  const check = useSave("checkCardTerminal");
  const ask = useAsk();
  const [said, setSaid] = useState<{ kind: "done" | "danger"; text: string } | null>(null);
  const [tried, setTried] = useState<Readonly<Record<number, { isGood: boolean; text: string }>>>({});
  const shown = shownTerminals(rows ?? [], word, clinic);
  const nameOf = ({ Name, TerminalID }: Terminal) => Name || TerminalID;
  const edit = (row?: Terminal) => {
    const first: Draft = { Name: row?.Name ?? "", TerminalID: row?.TerminalID ?? "" };
    void open(
      <RecordPanel<Draft>
        key={row?.PayTerminalNum ?? 0}
        title={row ? "Edit Payment Terminal" : "Add Payment Terminal"}
        about={clinicName || undefined}
        first={first}
        isSaving={isSaving}
        faultOf={({ TerminalID }) => (TerminalID.trim() ? null : "Terminal ID is required.")}
        onSave={async ({ Name, TerminalID }) => {
          const next = { Name, TerminalID: TerminalID.trim() };
          const fault = await save(
            row,
            row ? changed(next, first) : { ...next, ClinicNum: clinic || null, CCIntegration: word },
          );
          refetch();
          return fault;
        }}
        onClose={close}
        fields={() => [
          { kind: "text", name: "Name", label: "Name" },
          { kind: "text", name: "TerminalID", label: "Terminal ID", required: true },
        ]}
      />,
    );
  };
  const erase = async (row: Terminal) => {
    const text = "It will no longer be offered when taking payments.";
    if (!(await ask({ title: `Delete ${nameOf(row)}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    refetch();
    setSaid(fault ? { kind: "danger", text: fault } : null);
  };
  const tryIt = async (row: Terminal) => {
    const sent = await check.save({ Body: { ClinicNum: clinic, TerminalID: row.TerminalID } });
    const text = sent.ok
      ? `Answered${sent.data.Status ? `: ${sent.data.Status}` : ""}`
      : `The terminal check failed. ${faultText(sent.error)}`;
    setTried({ ...tried, [row.PayTerminalNum]: { isGood: sent.ok, text } });
  };
  const fetchAll = async () => {
    setSaid(null);
    const sent = await importing.save({ Body: { ClinicNum: clinic } });
    if (!sent.ok) return setSaid({ kind: "danger", text: `Could not get the terminals. ${faultText(sent.error)}` });
    const others = sent.data.Items.filter(({ TerminalID }) => !shown.some((one) => one.TerminalID === TerminalID));
    let added = 0;
    for (const { Name, TerminalID } of others) {
      const made = await create.save({
        Body: { Name: Name || TerminalID, TerminalID, ClinicNum: clinic || null, CCIntegration: word },
      });
      if (!made.ok) {
        setSaid({ kind: "danger", text: `${added} added, then it stopped. ${faultText(made.error)}` });
        return refetch();
      }
      added += 1;
    }
    setSaid({ kind: "done", text: `Terminals added: ${added}` });
    refetch();
  };
  return (
    <Card
      title="Terminals"
      actions={
        <>
          {processor.canImport && (
            <Button busy={importing.isSaving || create.isSaving} onPress={() => void fetchAll()}>
              Import Terminals
            </Button>
          )}
          <Button icon="add" onPress={() => edit()}>
            Add Terminal
          </Button>
        </>
      }
    >
      {clinicName && <p className={styles.quiet}>{`Of ${clinicName}`}</p>}
      {said && <Bar kind={said.kind}>{said.text}</Bar>}
      {rows ? (
        <EditList<Terminal>
          label="Terminals"
          rows={shown}
          rowKey={({ PayTerminalNum }) => PayTerminalNum}
          nameOf={nameOf}
          onOpen={edit}
          columns={[
            { id: "name", head: "Terminal Name", kind: "show", show: nameOf },
            { id: "id", head: "Terminal ID", kind: "show", show: ({ TerminalID }) => TerminalID },
            {
              id: "test",
              head: "Test",
              kind: "show",
              show: ({ PayTerminalNum }) => {
                const last = tried[PayTerminalNum];
                return last && <Mark kind={last.isGood ? "good" : "danger"}>{last.text}</Mark>;
              },
            },
          ]}
          menu={(row) => [
            { text: "Edit", onSelect: () => edit(row) },
            // Only this processor can be asked about a terminal.
            ...(word === "MeetInTheCloud" ? [{ text: "Test terminal", onSelect: () => void tryIt(row) }] : []),
            { text: "Delete", isDanger: true, onSelect: () => void erase(row) },
          ]}
        />
      ) : error ? (
        <p role="alert">{faultText(error)}</p>
      ) : (
        <Loading />
      )}
      {rows && shown.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </Card>
  );
}
