// SPDX-License-Identifier: AGPL-3.0-or-later
// HL7 Defs (FormHL7Defs.cs): the definitions that are built in, the practice's own, and the name that the program's messages give as theirs.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import styles from "../Setup.module.css";
import { useDefinitions, useHl7 } from "./reading";
import { copyOf, type InternalType, isLab, modes, type Served, sendingFault, type Whole, wayOf } from "./rules";

const where = "Setup > Advanced Setup > HL7";

interface Row {
  at: number;
  one: Whole;
  /** Only while it is on. */
  stored: number | undefined;
}

export function Definitions() {
  const { stored, builtIn, error, refetch } = useDefinitions();
  const { served, isServed, allowed, error: unknown, refetch: again } = useHl7();
  const isReady = stored !== undefined && builtIn !== undefined && served !== undefined;
  const internal: Row[] = (builtIn?.Definitions ?? []).map((one, at) => {
    const now = stored?.find((row) => row.IsInternal && row.InternalType === one.InternalType);
    return { at, one: { ...one, IsInternal: true, ...now }, stored: now?.HL7DefNum };
  });
  const own: Row[] = (stored ?? [])
    .filter((row) => !row.IsInternal)
    .map((one) => ({ at: one.HL7DefNum, one, stored: one.HL7DefNum }));
  const shared = { isReady, error: error ?? unknown, served, allowed, refetch };
  return (
    <>
      {served && !isServed && (
        <Bar kind="info">
          This server doesn't exchange HL7 messages itself yet, so nothing can be changed here. Until then the HL7
          service of the Windows app does it, and the definitions are changed there.
        </Bar>
      )}
      <List
        {...shared}
        title="Built-in Definitions"
        about="For the programs that most practices exchange messages with. One is stored only while it is on."
        rows={internal}
        onRetry={() => {
          refetch();
          void again();
        }}
      />
      <List
        {...shared}
        title="Own Definitions"
        about="Copies, in which the messages can be changed too."
        rows={own}
        onRetry={refetch}
      />
      <SendingApplication allowed={allowed} />
    </>
  );
}

function List({
  title,
  about,
  rows,
  isReady,
  error,
  served,
  allowed,
  onRetry,
  refetch,
}: {
  title: string;
  about: string;
  rows: readonly Row[];
  isReady: boolean;
  error: unknown;
  served: Served | undefined;
  allowed: Blocked;
  onRetry: () => void;
  refetch: () => void;
}) {
  const [, setAddress] = useAddress();
  const { save, isSaving } = useSave("saveHL7Def", { record: "the definition" });
  const erase = useSave("deleteHL7Def");
  const ask = useAsk();
  const said = useSaid();
  const open = ({ one, stored }: Row) =>
    setAddress(
      stored
        ? { Definition: String(stored), BuiltIn: undefined }
        : { BuiltIn: one.InternalType, Definition: undefined },
    );
  const copy = async ({ one, stored }: Row) => {
    if (!served) return;
    try {
      // An own one is read with its messages. Those of a built-in one are here.
      const whole: Whole =
        stored && !one.IsInternal ? (await read("getHL7DefWhole", { Path: { HL7DefNum: stored } })).data : one;
      const saved = await save({ Body: copyOf(whole, served) });
      if (said(saved, "It is among your own definitions now, turned off.")) refetch();
    } catch (fault) {
      said(faultText(fault));
    }
  };
  const remove = async ({ one, stored = 0 }: Row) => {
    try {
      // What was asked about is what goes: the version that is read before the question.
      const { data, etag } = await read("getHL7DefWhole", { Path: { HL7DefNum: stored } });
      const text = `With its ${data.Messages?.length ?? 0} messages.${one.IsEnabled ? " It is on: no message is exchanged by it any more." : ""}`;
      const title = `Delete ${one.Description || "this definition"}?`;
      if (!(await ask({ title, text, yes: "Delete", isDanger: true }))) return;
      if (said(await erase.save({ Path: { HL7DefNum: stored } }, { etag }), "Deleted.")) refetch();
    } catch (fault) {
      said(faultText(fault));
    }
  };
  const busy: Blocked = isSaving || erase.isSaving ? { why: "One thing at a time." } : allowed;
  return (
    <ListPage title={title} where={where} about={about} isReady={isReady} error={error} onRetry={onRetry}>
      <EditList<Row>
        label={title}
        rows={rows}
        rowKey={({ at }) => at}
        nameOf={({ one }) => one.Description ?? ""}
        onOpen={open}
        isQuiet={({ one }) => !one.IsEnabled}
        columns={[
          { id: "name", head: "Description", kind: "show", show: ({ one }) => one.Description ?? "" },
          { id: "mode", head: "Mode", width: "6rem", kind: "show", show: ({ one }) => modes[one.ModeTx ?? "File"] },
          { id: "in", head: "In", kind: "show", isExtra: true, show: ({ one }) => wayOf(one).incoming },
          { id: "out", head: "Out", kind: "show", isExtra: true, show: ({ one }) => wayOf(one).outgoing },
          {
            id: "on",
            head: "Enabled",
            width: "6rem",
            kind: "show",
            show: ({ one }) => (one.IsEnabled ? <Mark kind="good">On</Mark> : "Off"),
          },
        ]}
        menu={(row) => [
          { text: "Open", onSelect: () => open(row) },
          { text: row.one.IsInternal ? "Copy" : "Duplicate", ...busy, onSelect: () => void copy(row) },
          ...(row.one.IsInternal
            ? []
            : [{ text: "Delete", isDanger: true, ...busy, onSelect: () => void remove(row) }]),
        ]}
      />
      {isReady && rows.length === 0 && <p className={styles.quiet}>None yet. Copy one of those that are built in.</p>}
    </ListPage>
  );
}

const key = "Hl7SendingApplication";
const usual = "Open PMS";

function SendingApplication({ allowed }: { allowed: Blocked }) {
  const { lists } = useLists("ForkSettings");
  const stored = lists?.ForkSettings.find(({ SettingKey }) => SettingKey === key)?.SettingValue ?? null;
  const [typed, setTyped] = useState<{ text: string; before: string | null } | null>(null);
  const { save, isSaving } = useSave("updateProgramSettings");
  const again = useListsAgain();
  const said = useSaid();
  const text = typed?.text ?? stored ?? usual;
  const isChanged = typed !== null && typed.text.trim() !== (typed.before ?? usual);
  useUnsaved(isChanged);
  const fault = sendingFault(text);
  const isReadOnly = Boolean(allowed.needs || allowed.why) || !lists;
  const store = async () => {
    if (!typed) return;
    // What stood there when one began to type: a colleague's change in between is refused by the server.
    const item = { SettingKey: key, SettingValue: typed.text.trim() || usual, ValueOld: typed.before };
    const saved = await save({ Body: { Items: [item] } });
    again("ForkSettings");
    if (said(saved, "The sending application is saved.")) setTyped(null);
  };
  return (
    <Card title="Sending Application" icon="settings">
      <p className={styles.quiet}>
        The name that the program's messages give as theirs (MSH-3). Some programs take only messages with a name that
        they know.
      </p>
      <div className={styles.line}>
        <TextField
          label="Name"
          letters={22}
          maxLength={40}
          value={text}
          fault={fault}
          hint={`Blank is “${usual}”.`}
          readOnly={isReadOnly}
          onChange={(next) => setTyped({ text: next, before: typed ? typed.before : stored })}
        />
        <Button
          {...allowed}
          {...(!isReadOnly && (!isChanged || fault) && { why: fault ?? "Nothing was changed." })}
          busy={isSaving}
          onPress={() => void store()}
        >
          Save
        </Button>
      </div>
    </Card>
  );
}

export const isKindServed = (served: Served | undefined, InternalType: InternalType | undefined): boolean =>
  Boolean(served && (isLab({ InternalType }) ? served.lab : served.ordinary));
