// SPDX-License-Identifier: AGPL-3.0-or-later
// HL7 Messages (FormHL7Msgs.cs, FormHL7MsgEdit.cs): what came and went, and the text of each with a note.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Link } from "../../../app/Link";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { nameOf, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { DateField } from "../../../ui/DateField";
import { type Day, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { useMoment } from "../advanced/times";
import { faultText, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { useWhole } from "../whole";
import own from "./Hl7.module.css";

type Message = Required<Schemas["HL7Msg"]>;
type State = Schemas["HL7MessageStatus"];
const states: Readonly<Record<State, { text: string; kind: "plain" | "good" | "attention" | "danger" }>> = {
  OutPending: { text: "Waits to go out", kind: "attention" },
  OutSent: { text: "Sent", kind: "good" },
  OutFailed: { text: "Not sent", kind: "danger" },
  InProcessed: { text: "Taken in", kind: "good" },
  InFailed: { text: "Not taken in", kind: "danger" },
};
const all = "All";

export function Messages() {
  const today = useToday();
  const [from, setFrom] = useState<Day | null>(today);
  const [to, setTo] = useState<Day | null>(today);
  const [state, setState] = useState<State | typeof all>(all);
  const [patient, setPatient] = useState<number | null>(null);
  const { missing } = useRights();
  const allowed = missing("Setup");
  const mayRead = !allowed.needs && !allowed.why;
  const query = {
    ...(from && { DateStart: from }),
    ...(to && { DateEnd: to }),
    ...(state !== all && { HL7Status: state }),
    ...(patient && { PatNum: patient }),
  };
  const isWrong = from !== null && to !== null && from > to;
  const { rows, error, refetch } = useWhole("listHL7Msgs", query, {
    isOn: mayRead && !isWrong,
    types: ["hl7msg.*"],
  });
  const patients = usePatients([...new Set((rows ?? []).flatMap(({ PatNum }) => (PatNum ? [PatNum] : [])))]);
  const personOf = (PatNum: number | null) => {
    const row = patients.rows?.find((one) => one.PatNum === PatNum);
    return row ? nameOf(row) : PatNum ? `#${PatNum}` : "";
  };
  const moment = useMoment();
  const { open, close } = useSidePanel();
  const said = useSaid();
  const show = async ({ HL7MsgNum }: Message) => {
    try {
      // Read anew for the note's version. The list may be older.
      const { data, etag } = await read("getHL7Msg", { Path: { HL7MsgNum } });
      const message = data as Message;
      const person = personOf(message.PatNum);
      void open(<MessagePanel key={HL7MsgNum} {...{ message, etag, person }} onSaved={refetch} onClose={close} />, {
        name: `HL7 message ${HL7MsgNum}`,
      });
    } catch (fault) {
      said(faultText(fault));
    }
  };
  if (!mayRead) return <Bar kind="info">{allowed.why ?? `The messages need the permission ${allowed.needs}.`}</Bar>;
  return (
    <ListPage
      title="HL7 Messages"
      where="Setup > Advanced Setup > HL7"
      about="Their texts are kept for four months."
      isReady
      error={null}
      onRetry={refetch}
    >
      <div className={styles.line}>
        <DateField
          label="From"
          value={from}
          onChange={() => {}}
          onDone={setFrom}
          fault={isWrong ? "It is after the other day." : null}
        />
        <DateField label="To" value={to} onChange={() => {}} onDone={setTo} />
        <ChoiceField<State | typeof all>
          label="Status"
          value={state}
          choices={[
            { value: all, text: "All" },
            ...(Object.keys(states) as State[]).map((value) => ({ value, text: states[value].text })),
          ]}
          onChange={setState}
        />
        <PatientField label="Patient" canBeNone none="All patients" value={patient} onChange={setPatient} />
      </div>
      {error ? (
        <Bar kind="danger">{faultText(error)}</Bar>
      ) : (
        <EditList<Message>
          label="HL7 messages"
          rows={rows ?? []}
          rowKey={({ HL7MsgNum }) => HL7MsgNum}
          nameOf={({ DateTStamp, PatNum }) => [moment(DateTStamp), personOf(PatNum)].filter(Boolean).join(", ")}
          onOpen={(row) => void show(row)}
          columns={[
            { id: "time", head: "Date and Time", kind: "show", show: ({ DateTStamp }) => moment(DateTStamp) },
            { id: "patient", head: "Patient", kind: "show", show: ({ PatNum }) => personOf(PatNum) },
            {
              id: "appointment",
              head: "Appointment",
              width: "8rem",
              kind: "show",
              isExtra: true,
              show: ({ AptNum }) => (AptNum ? <Link to={`/appointments/${AptNum}`}>{`#${AptNum}`}</Link> : ""),
            },
            {
              id: "status",
              head: "Status",
              width: "9rem",
              kind: "show",
              show: ({ HL7Status }) => <Mark kind={states[HL7Status].kind}>{states[HL7Status].text}</Mark>,
            },
            { id: "note", head: "Note", kind: "show", isExtra: true, show: ({ Note }) => Note },
          ]}
        />
      )}
      {rows?.length === 0 && <p className={styles.quiet}>No message in these days.</p>}
    </ListPage>
  );
}

function MessagePanel({
  message,
  etag,
  person,
  onSaved,
  onClose,
}: {
  message: Message;
  etag: string | null;
  person: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("setHL7MsgNote");
  const moment = useMoment();
  const facts = [
    ["Number", String(message.HL7MsgNum)],
    ["Date and Time", moment(message.DateTStamp)],
    ["Patient", person],
    ["Appointment", message.AptNum ? String(message.AptNum) : ""],
    ["Status", states[message.HL7Status].text],
  ].filter(([, value]) => value);
  return (
    <RecordPanel<{ Note: string }>
      title="HL7 Message"
      about={states[message.HL7Status].text}
      first={{ Note: message.Note }}
      isSaving={isSaving}
      fields={() => [{ kind: "note", name: "Note", label: "Note" }]}
      faultOf={() => null}
      onSave={async ({ Note }) => {
        // newest: read just before the panel opened, with the note that stands in it
        const saved = await save({ Path: { HL7MsgNum: message.HL7MsgNum }, Body: { Note } }, { etag });
        onSaved();
        return saved.ok ? null : faultText(saved.error);
      }}
      onClose={onClose}
    >
      <dl className={styles.facts}>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h3>Text</h3>
      {message.MsgText ? (
        // A line for each segment, as it is written.
        <pre className={own.text}>{message.MsgText.replaceAll(/\r\n?/g, "\n")}</pre>
      ) : (
        <p className={styles.quiet}>It isn't kept any more.</p>
      )}
    </RecordPanel>
  );
}
