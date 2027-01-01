// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of Inbox and of Sent (FormEmailInbox.FillGridInbox, FillGridSent). What a stranger wrote, and the names of their files, are text
// here and nothing else.
import type { Now } from "../../../app/clock";
import { nameOf } from "../../../app/patient";
import { shortDate, timeText } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Mark, Status } from "../../../ui/Mark";
import { stateOf } from "../email/message";
import styles from "./inbox.module.css";
import type { Box, Row } from "./question";
import { filesOf, isAutomated, isHidden, kindText, signatureText, sourceText } from "./rows";

const countOf = (files: readonly string[]) => (files.length === 1 ? "1 file" : `${files.length} files`);

function Subject({ row }: { row: Row }) {
  const files = filesOf(row);
  const signature = signatureText(row);
  const kind = kindText(row);
  return (
    <span className={styles.words}>
      <span>{row.Subject}</span>
      {signature && <Mark kind={row.Signature === "Trusted" ? "good" : "attention"}>{signature}</Mark>}
      {files.length > 0 && <Mark icon="attach">{countOf(files)}</Mark>}
      {kind && <Mark icon="lock">{kind}</Mark>}
      {isHidden(row) && <Mark>Hidden</Mark>}
    </span>
  );
}

export function columnsOf(
  box: Box,
  isFailedShown: boolean,
  inPractice: (at: number | string) => Now,
): readonly Column<Row>[] {
  const when = ({ MsgDateTime }: Row) => {
    if (!MsgDateTime) return "";
    const { day, minutes } = inPractice(MsgDateTime);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  const subject: Column<Row> = {
    id: "subject",
    head: "Subject",
    width: 220,
    grow: 3,
    text: (row) => row.Subject,
    show: (row) => <Subject row={row} />,
    hint: (row) =>
      [kindText(row), signatureText(row), filesOf(row).join(", ")].filter(Boolean).join(" · ") || undefined,
  };
  const date = (head: string): Column<Row> => ({
    id: "date",
    head,
    width: 146,
    text: when,
    sortBy: (row) => (row.MsgDateTime ? Date.parse(row.MsgDateTime) : null),
  });
  const patient: Column<Row> = {
    id: "patient",
    head: "Patient",
    width: 130,
    grow: 1,
    text: ({ PatientName }) => (PatientName ? nameOf(PatientName) : ""),
  };
  if (box === "Inbox")
    return [
      { id: "from", head: "From", width: 140, grow: 1, text: (row) => row.FromAddress },
      subject,
      date("Date Received"),
      patient,
    ];
  return [
    { id: "to", head: "Sent To", width: 140, grow: 1, text: (row) => row.ToAddress },
    subject,
    date("Date Sent"),
    {
      id: "state",
      head: "State",
      width: 120,
      text: (row) => stateOf(row).text,
      show: (row) => <Status kind={stateOf(row).kind}>{stateOf(row).text}</Status>,
    },
    patient,
    ...(isFailedShown
      ? [
          {
            id: "reason",
            head: "Reason",
            width: 150,
            grow: 1,
            text: (row: Row) => row.FailReason,
            hint: (row: Row) => row.FailReason || undefined,
          },
        ]
      : []),
    { id: "from", head: "Sent From", width: 170, isExtra: true, text: (row) => row.FromAddress },
    { id: "source", head: "Source", width: 110, isExtra: true, text: (row) => sourceText(row.MsgType) },
    { id: "automated", head: "Automated", width: 84, isExtra: true, text: (row) => (isAutomated(row) ? "Yes" : "") },
  ];
}
