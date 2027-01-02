// SPDX-License-Identifier: AGPL-3.0-or-later
// The state's prescription monitoring service, where the practice has one switched on. Each question is one that the state keeps on record, so
// it is asked at a click and at no other time. What it answers stands here until one leaves the page.
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { blockedWords, openWindow, showThere } from "./otherWindow";
import styles from "./Prescriptions.module.css";
import type { RxPat } from "./rx";
import { useReadAgain } from "./useReadAgain";
import { wordsFor } from "./words";

type Report = Schemas["PdmpReport"];
export type Service = "PDMP" | "Bamboo";
export const services: readonly Service[] = ["PDMP", "Bamboo"];
const names: Record<Service, string> = { PDMP: "PDMP", Bamboo: "Bamboo Health" };
const notAddress = "The service gave no address that can be opened.";
const onItsSite = "Search on the state's own website.";

export function Monitoring({
  PatNum,
  ClinicNum,
  active,
  looks,
  nameOfUser,
  blocked,
}: {
  PatNum: number;
  ClinicNum: number;
  active: readonly Service[];
  /** The newest first. */
  looks: readonly RxPat[];
  nameOfUser: (UserNum: number | null | undefined) => string | undefined;
  blocked: Blocked;
}) {
  const asking = useSave("requestPdmpReport");
  const opening = useSave("openPdmpReport");
  const readAgain = useReadAgain();
  const inPractice = useInPractice();
  const [report, setReport] = useState<Report | null>(null);
  const [trouble, setTrouble] = useState("");
  const [last] = looks;
  const who = nameOfUser(last?.UserNum);

  /** Its address goes into the window at once, and isn't kept. */
  const take = (next: Report, opened: globalThis.Window | null) => {
    // That it was opened is a record of its own.
    if (next.RxNum) readAgain();
    if (next.Url && opened) {
      setReport({ ...next, Url: null, QueryID: null });
      if (!showThere(opened, next.Url)) setTrouble(notAddress);
      return;
    }
    opened?.close();
    setReport({ ...next, Url: null });
  };
  const lookUp = async (ProgName: Service) => {
    setTrouble("");
    setReport(null);
    // One of them answers with the report itself: its window is there before the question is, as a browser opens none afterwards.
    const opened = ProgName === "PDMP" ? openWindow() : null;
    if (ProgName === "PDMP" && !opened) return setTrouble(blockedWords);
    const answer = await asking.save({ Body: { PatNum, ProgName, ClinicNum } });
    if (answer.ok) return take(answer.data, opened);
    opened?.close();
    setTrouble(wordsFor(answer.error));
  };
  const openReport = async (QueryID: string) => {
    setTrouble("");
    const opened = openWindow();
    if (!opened) return setTrouble(blockedWords);
    const answer = await opening.save({ Body: { QueryID } });
    if (answer.ok) return take(answer.data, opened);
    opened.close();
    setReport(null);
    setTrouble(wordsFor(answer.error));
  };

  return (
    <Card
      title="Monitoring service"
      icon="insurance"
      actions={active.map((one) => (
        <Button key={one} {...blocked} busy={asking.isSaving} onPress={() => void lookUp(one)}>
          {[last ? "Look up again" : "Look up", active.length > 1 && `in ${names[one]}`].filter(Boolean).join(" ")}
        </Button>
      ))}
    >
      <div className={styles.service}>
        <p className={styles.quiet}>
          {last
            ? `Last looked up ${who ? `by ${who} ` : ""}on ${shortDate(last.RxDate)}.`
            : "Nobody has looked this patient up yet."}
        </p>
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        {report && (
          <div role="status" className={styles.report}>
            {report.Message && <p>{report.Message}</p>}
            {report.Details.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {report.Scores.length > 0 && (
              <Facts
                facts={report.Scores.map(({ ScoreType, ScoreValue }) => ({ name: ScoreType, value: ScoreValue }))}
              />
            )}
            {report.State === "NoReport" && <p>{`There is no report to open. ${onItsSite}`}</p>}
            {report.State === "Disallowed" && <p>{`The service may not show it to this provider. ${onItsSite}`}</p>}
            {report.State === "Refused" && !report.Message && <p>The service answered with an error.</p>}
            {report.RxNum && <p>The report is open in its own window.</p>}
            {report.CertificateNotAfter && (
              <p>{`The certificate for this service ends on ${shortDate(inPractice(report.CertificateNotAfter).day)}. Import a new one before then.`}</p>
            )}
            {report.QueryID && (
              <Button icon="open" busy={opening.isSaving} onPress={() => void openReport(report.QueryID ?? "")}>
                Open the Report
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
