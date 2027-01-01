// SPDX-License-Identifier: AGPL-3.0-or-later
// What one needs at the phone for the row that is chosen: whose plan it is, the carrier's number, and the notes.
import { type ReactNode, useState } from "react";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { phoneText } from "../../ui/phone";
import { type Check, lastVerified, patientOf, payerWords, type Row, subscriberOf } from "./rows";
import styles from "./Verification.module.css";

const isDay = (text: string) => /^\d{4}-\d\d-\d\d$/.test(text);
/** xxx-xx-1234 */
const dashed = (text: string) =>
  /^(\d{9}|x{5}\d{4}|x{9})$/.test(text) ? `${text.slice(0, 3)}-${text.slice(3, 5)}-${text.slice(5)}` : text;

/** As the API sends it. What it has masked can be seen on request, by whoever may, and the server notes that. */
function Private({
  PatNum,
  Field,
  text,
  name,
}: {
  PatNum: number;
  Field: "SSN" | "Birthdate";
  text: string;
  name: string;
}) {
  const { may } = useRights();
  const tell = useTell();
  const { save, isSaving } = useSave("showPatientField");
  const [seen, setSeen] = useState("");
  if (!text) return null;
  const isMasked = Field === "SSN" ? !/^\d+$/.test(text) : !isDay(text);
  const plain = (value: string) => (Field === "SSN" ? dashed(value) : isDay(value) ? shortDate(value) : value);
  const view = async () => {
    const shown = await save({ Path: { PatNum }, Body: { Field, Place: "InsVerificationList" } });
    if (shown.ok) setSeen((Field === "SSN" ? shown.data.SSN : shown.data.Birthdate) ?? "");
    else tell({ kind: "danger", text: troubleOf(shown.error).title });
  };
  return (
    <span className={styles.masked}>
      {plain(seen || text)}
      {isMasked && PatNum > 0 && may(Field === "SSN" ? "PatientSSNView" : "PatientDOBView") && (
        <Button kind="subtle" busy={isSaving} onPress={() => (seen ? setSeen("") : void view())}>
          {seen ? "Hide" : "View"}
          <span className="only-read">{` ${name}`}</span>
        </Button>
      )}
    </span>
  );
}

export function Beside({
  row,
  note,
  buttons,
  check,
  payerButton,
}: {
  row: Row;
  note: string;
  buttons: ReactNode;
  /** What the server read from the payer by itself. */
  check: Check | undefined;
  payerButton: ReactNode;
}) {
  return (
    <aside className={styles.beside} aria-label={`Insurance of ${patientOf(row)}`}>
      <div className={styles.buttons}>{buttons}</div>
      <Card title={patientOf(row)}>
        <Facts
          facts={[
            {
              name: "Birthdate",
              value: row.Birthdate && (
                <Private PatNum={row.PatNum} Field="Birthdate" text={row.Birthdate} name="birthdate" />
              ),
            },
            { name: "Last verified", value: shortDate(lastVerified(row)) || "Never" },
            { name: "Carrier", value: row.CarrierName },
            { name: "Phone", value: phoneText(row.CarrierPhone ?? "") },
            { name: "Subscriber", value: subscriberOf(row) },
            { name: "Subscriber ID", value: row.SubscriberID },
            {
              name: "Subscriber birthdate",
              value: row.SubscriberBirthdate && (
                <Private
                  PatNum={row.Subscriber ?? 0}
                  Field="Birthdate"
                  text={row.SubscriberBirthdate}
                  name="the subscriber's birthdate"
                />
              ),
            },
            {
              name: "Subscriber SSN",
              value: row.SubscriberSSN && (
                <Private
                  PatNum={row.Subscriber ?? 0}
                  Field="SSN"
                  text={row.SubscriberSSN}
                  name="the subscriber's SSN"
                />
              ),
            },
            { name: "Group Name", value: row.GroupName },
            { name: "Group Number", value: row.GroupNum },
            { name: "Employer", value: row.EmpName },
          ]}
        />
      </Card>
      {check && (
        <Card title="From the payer" actions={payerButton}>
          <p className={styles.note}>{payerWords(check)}</p>
          {check.Lines.length > 0 && (
            <ul className={styles.lines}>
              {check.Lines.map((line) => (
                <li key={line.ProcNum}>
                  <strong>
                    {[line.ProcCode, line.ToothNum && `#${line.ToothNum}`, line.Surf].filter(Boolean).join(" ")}
                  </strong>{" "}
                  {line.Reason ??
                    (line.How === "Check"
                      ? "Check by hand"
                      : line.Over
                        ? "Over the payer's limit"
                        : line.Limit
                          ? "Within the payer's limit"
                          : "No limit known")}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {note && (
        <Card title="Note">
          <p className={styles.note}>{note}</p>
        </Card>
      )}
      {row.PlanNote && (
        <Card title="Plan Note">
          <p className={styles.note}>{row.PlanNote}</p>
        </Card>
      )}
    </aside>
  );
}
