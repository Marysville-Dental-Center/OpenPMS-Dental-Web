// SPDX-License-Identifier: AGPL-3.0-or-later
// A text to a patient beside whatever page one is on. What was sent closes it, as the Windows window does.
import { useState } from "react";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import type { PanelProps } from "../../../app/panels";
import { nameOf, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { useToday } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import styles from "../Communication.module.css";
import { chartReaders } from "../reading";
import { SendText } from "../SendText";

export default function TextPanel({ inputs: { PatNum }, onClose }: PanelProps<"text-message">) {
  const rights = useRights();
  const today = useToday();
  const timeAt = useTimeAt();
  const [chosen, setChosen] = useState<number | null>(null);
  const row = usePatients([PatNum]).rows?.[0];
  const patient = useApi(
    "getPatient",
    { Path: { PatNum } },
    { isOn: rights.isKnown && !rights.missingAny(chartReaders).needs, old: { types: ["patient.*"], PatNum } },
  );
  const mayContacts = rights.may("CommContacts");
  const linked = useApi(
    "listCommContacts",
    { Query: { PatNum } },
    { isOn: rights.isKnown && mayContacts, old: { types: ["comm.contact.*"] } },
  );
  const unsure = useApi(
    "listCommTexts",
    { Query: { PatNum, Direction: "Outbound", State: "Unknown", From: timeAt(today, 0), Limit: 1 } },
    { isOn: rights.may("TextMessageView"), old: { types: ["comm.text.*"] } },
  );
  const contacts = linked.data?.data.Items ?? [];
  const contact = contacts.find(({ ContactNum }) => ContactNum === chosen) ?? contacts[0];
  const chart = patient.data?.data;
  const name = row ? nameOf(row) : "";
  const isTextOk = chart?.TxtMsgOk === "Unknown" ? "not said" : chart?.TxtMsgOk;
  const isUnsure = (unsure.data?.data.Items.length ?? 0) > 0;
  return (
    <SendText
      PatNum={PatNum}
      patient={{
        name: chart ? [chart.FName, chart.LName].filter(Boolean).join(" ") : name,
        phone: chart?.WirelessPhone ?? "",
        isTextOk,
      }}
      isReady={rights.isKnown && (!mayContacts || linked.data !== undefined || linked.isError)}
      contacts={contacts}
      contact={contact}
      onContact={setChosen}
      onSent={({ State }) => State !== "Failed" && State !== "Unknown" && onClose()}
      shell={({ fields, buttons, isUnsaved }) => (
        <Panel
          title="Text"
          about={name}
          isUnsaved={isUnsaved}
          onClose={onClose}
          message={
            isUnsure && (
              <Bar kind="warning">
                A text that was sent to them today may have arrived or not: no answer came. Look before you write it
                again.
              </Bar>
            )
          }
          buttons={buttons}
          hasCancel
        >
          <div className={styles.fields}>{fields}</div>
        </Panel>
      )}
    />
  );
}
