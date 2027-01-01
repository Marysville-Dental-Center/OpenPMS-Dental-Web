// SPDX-License-Identifier: AGPL-3.0-or-later
// Medical Lab Edit: one report as the laboratory sent it, to read, to give to a patient and to a provider. Nothing of what the laboratory
// wrote can be changed here.
import { type ReactNode, useState } from "react";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { PatientField } from "../../app/PatientField";
import { nameOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate, timeText } from "../../ui/dates";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Labs.module.css";
import { ResultTable } from "./ResultTable";
import { eachOnce, type Report, type ResultRow, reportFlags, reportResults, reportState, whoseWords } from "./results";
import { wordsFor } from "./words";

const title = "Medical Lab";

export function ReportPanel({ MedLabNum, onClose }: { MedLabNum: number; onClose: () => void }) {
  const answer = useApi("getMedLabReport", { Path: { MedLabNum } });
  const report = answer.data?.data;
  const status = (answer.error as { status?: number } | null)?.status;
  if (report && status !== 403 && status !== 404)
    return (
      <Shown
        MedLabNum={MedLabNum}
        report={report}
        readAgain={async () => {
          const { data, error } = await answer.refetch({ cancelRefetch: false });
          return error ? { error } : { report: data?.data };
        }}
        onClose={onClose}
      />
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed
          title={status === 404 ? "This report no longer exists." : trouble.title}
          request={trouble.request}
          onRetry={() => void answer.refetch()}
        />
      ) : (
        <Loading>Reading the report</Loading>
      )}
    </Panel>
  );
}

function useWhen() {
  const inPractice = useInPractice();
  return (time: string | null | undefined): string => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
}

function Shown({
  MedLabNum,
  report,
  readAgain,
  onClose,
}: {
  MedLabNum: number;
  report: Report;
  readAgain: () => Promise<{ report?: typeof report | undefined; error?: unknown }>;
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const when = useWhen();
  const { lists } = useLists("Providers");
  const moving = useSave("moveMedLabsToPatient");
  const setting = useSave("setMedLabProvider");
  const deleting = useSave("deleteMedLabReport");
  const [trouble, setTrouble] = useState("");
  const [instead, setInstead] = useState<ReactNode>(null);
  const [changes, setChanges] = useState<"patient" | "provider" | null>(null);
  const [to, setTo] = useState<{ PatNum: number; name: string } | null>(null);
  if (instead) return instead;
  const back = () => setInstead(null);

  const { Reports, Facilities, Patient } = report;
  const [first] = Reports;
  const whose = whoseWords(report);
  const rows = reportResults(report);
  const comments = eachOnce([...Reports.map((one) => one.NotePat), ...Reports.map((one) => one.NoteLab)]);
  const info = eachOnce(Reports.map((one) => one.ClinicalInfo));
  const ordered = new Map(
    Reports.filter((one) => one.ActionCode !== "G").map((one) => [one.ObsTestID, one.ObsTestDescript || one.ObsTestID]),
  );
  const isPreliminary = [...Reports, ...report.Results].some((one) => one.ResultStatus === "P");
  const state = reportState({ IsPreliminary: isPreliminary, ResultStatus: first?.ResultStatus ?? null });
  const doctor = [first?.OrderingProvLName, first?.OrderingProvFName].filter(Boolean).join(", ");

  const move = async () => {
    if (!to) return setTrouble("Please attach to patient first.");
    setTrouble("");
    const saved = await moving.save({ Path: { MedLabNum }, Body: { PatNum: to.PatNum } });
    if (!saved.ok) return setTrouble(wordsFor(saved.error));
    const { FilesNotMoved } = saved.data;
    if (FilesNotMoved > 0)
      tell({
        kind: "danger",
        text: `The lab is attached to ${to.name}. Files not moved: ${FilesNotMoved}. Move them by hand in Imaging.`,
      });
    else tell({ kind: "done", text: `The lab is attached to ${to.name}.` });
    onClose();
  };
  const setProvider = async (ProvNum: number | null) => {
    if (!ProvNum || ProvNum === first?.ProvNum) return;
    const isYes = await ask({
      title: "Change the ordering provider?",
      text: "Update all lab tests and results for this specimen with the selected ordering provider?",
      yes: "Update all",
    });
    if (!isYes) return;
    setTrouble("");
    const saved = await setting.save({ Path: { MedLabNum }, Body: { ProvNum } });
    if (!saved.ok) return setTrouble(wordsFor(saved.error));
    setChanges(null);
    void readAgain();
  };
  const remove = async () => {
    const isYes = await ask({
      title: "Delete this MedLab?",
      text: "This will delete all orders, results, and specimens for this MedLab as well as any associated pdf files.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    // The operation knows no version, and results can come in at any time: what is deleted has to be what somebody was asked about.
    const now = await readAgain();
    if (now.error) return setTrouble(wordsFor(now.error));
    if (JSON.stringify(now.report) !== JSON.stringify(report))
      return setTrouble(
        "This report has changed just now, and nothing was deleted. Look at it, and then delete it again.",
      );
    const saved = await deleting.save({ Path: { MedLabNum } });
    if (!saved.ok) return setTrouble(wordsFor(saved.error));
    const { DocumentsLeft } = saved.data;
    tell(
      DocumentsLeft > 0
        ? {
            kind: "danger",
            text: `The lab is deleted. Files that are still there: ${DocumentsLeft}. Delete them in Imaging.`,
          }
        : { kind: "done", text: "The lab is deleted." },
    );
    onClose();
  };

  const files = new Map(Reports.filter((one) => one.FileName).map((one) => [one.FileName, one.MedLabNum ?? 0]));
  const more: MenuEntries = [
    ...(Patient
      ? [{ text: "Move to Another Patient", icon: "person", onSelect: () => setChanges("patient") } as const]
      : []),
    { text: "Change Provider", icon: "edit", onSelect: () => setChanges("provider") },
    {
      text: "Show HL7",
      icon: "letter",
      ...(files.size === 0 && { why: "There is no message for this lab." }),
      onSelect: () => setInstead(<Messages numbers={[...files.values()]} onBack={back} onClose={onClose} />),
    },
    { text: "Create PDF", icon: "print", why: "In the Windows app.", onSelect: () => {} },
    "line",
    { text: "Delete", icon: "delete", isDanger: true, onSelect: () => void remove() },
  ];
  const menu = (row: ResultRow) => [
    ...(row.DocNum
      ? [
          {
            text: "Open the File",
            icon: "open",
            onSelect: () => void window.open(`/images/${row.DocNum}`, "_blank", "noopener"),
          } as const,
        ]
      : []),
    {
      text: "Result History",
      icon: "history",
      onSelect: () => setInstead(<History row={row} report={report} onBack={back} onClose={onClose} />),
    } as const,
  ];
  return (
    <Panel
      title={title}
      about={Patient ? nameOf(Patient) : "Not attached to a patient"}
      isWide
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <MenuButton icon="more" iconOnly iconAfter={undefined} entries={more}>
          More for this lab
        </MenuButton>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        {whose && <Bar kind={whose.isAnother ? "danger" : "info"}>{whose.text}</Bar>}
        {(!Patient || changes === "patient") && (
          <div className={styles.attach}>
            <PatientField
              label="Patient"
              value={to?.PatNum ?? null}
              onChange={(PatNum, row) => setTo(PatNum && row ? { PatNum, name: nameOf(row) } : null)}
            />
            <Button kind="primary" busy={moving.isSaving} onPress={() => void move()}>
              {Patient ? "Move" : "Attach"}
            </Button>
          </div>
        )}
        {changes === "provider" && (
          <PickField
            label="Ordering Physician"
            value={first?.ProvNum || null}
            choices={(lists?.Providers ?? []).map((one) => ({
              value: one.ProvNum,
              short: one.Abbr,
              text: [one.FName, one.LName].filter(Boolean).join(" ") || one.Abbr,
              isHidden: one.IsHidden,
            }))}
            onChange={(ProvNum) => void setProvider(ProvNum)}
          />
        )}
        <Facts
          isWide
          facts={[
            { name: "Tests Ordered", value: [...ordered.values()].join(", ") },
            { name: "Status", value: state?.text },
            { name: "Collected", value: when(first?.DateTimeCollected) },
            { name: "Reported", value: when(first?.DateTimeReported) },
            { name: "Entered", value: when(first?.DateTimeEntered) },
            { name: "Specimen ID", value: first?.SpecimenID },
            { name: "Specimen Number", value: first?.PatIDLab },
            { name: "Fasting", value: first?.PatFasting === "Unknown" ? "" : first?.PatFasting },
            { name: "Total Volume", value: first?.TotalVolume },
            {
              name: "Ordering Physician",
              value: [doctor, first?.OrderingProvNPI && `NPI ${first.OrderingProvNPI}`].filter(Boolean).join(", "),
            },
          ]}
        />
        {rows.length > 0 ? (
          <ResultTable label="Results" rows={rows} menu={menu} />
        ) : (
          <Nothing>This report has no results.</Nothing>
        )}
        <Texts title="General Comments" texts={comments} />
        <Texts title="Additional Information" texts={info} />
        {Facilities.length > 0 && (
          <Section title="Laboratories">
            <ol className={styles.laboratories}>
              {Facilities.map((one) => {
                const director = [one.DirectorFName, one.DirectorLName].filter(Boolean).join(" ");
                return (
                  <li key={one.MedLabFacilityNum}>
                    <strong>{one.FacilityName}</strong>
                    <span>
                      {[
                        [one.Address, one.City, [one.State, one.Zip].filter(Boolean).join(" ")]
                          .filter(Boolean)
                          .join(", "),
                        one.Phone,
                        director && `Director: ${[director, one.DirectorTitle].filter(Boolean).join(", ")}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Section>
        )}
      </div>
    </Panel>
  );
}

const Texts = ({ title: head, texts }: { title: string; texts: readonly string[] }) =>
  texts.length > 0 && (
    <Section title={head}>
      {texts.map((text) => (
        <p key={text} className={styles.text}>
          {text}
        </p>
      ))}
    </Section>
  );

/** MedLab Result History: what the same test said in the specimen's other reports. */
function History({
  row,
  report,
  onBack,
  onClose,
}: {
  row: ResultRow;
  report: Report;
  onBack: () => void;
  onClose: () => void;
}) {
  const when = useWhen();
  const answer = useApi(
    "getMedLabResultHistory",
    { Path: { MedLabResultNum: row.key } },
    { old: { types: ["medlab.*"] } },
  );
  const items = answer.data?.data.Items;
  return (
    <Panel title="Result History" about={row.name} buttons={<Button onPress={onBack}>Back</Button>} onClose={onClose}>
      {items ? (
        <ul className={styles.choices} aria-label="Result history">
          {items.map((one) => {
            const flag = reportFlags[one.AbnormalFlag ?? "None"];
            const state = one.ResultStatus && reportState({ IsPreliminary: false, ResultStatus: one.ResultStatus });
            const reported = report.Reports.find((each) => each.MedLabNum === one.MedLabNum)?.DateTimeReported;
            return (
              <li key={one.MedLabResultNum}>
                <strong className={flag?.kind === "danger" ? styles.outside : undefined}>
                  {[one.ObsValue, one.ObsUnits].filter(Boolean).join(" ") || "No value"}
                </strong>
                <small>
                  {[
                    flag?.text,
                    state?.text,
                    reported && `Reported ${when(reported)}`,
                    one.DateTimeObs && `Observed ${when(one.DateTimeObs)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {one.Note && <small>{one.Note}</small>}
              </li>
            );
          })}
        </ul>
      ) : answer.error ? (
        <Failed title={troubleOf(answer.error).title} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

/** Show HL7: the messages that the report came in. */
function Messages({
  numbers,
  onBack,
  onClose,
}: {
  numbers: readonly number[];
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <Panel title="Show HL7" isWide buttons={<Button onPress={onBack}>Back</Button>} onClose={onClose}>
      <div className={styles.stack}>
        {numbers.map((number) => (
          <Message key={number} MedLabNum={number} />
        ))}
      </div>
    </Panel>
  );
}

function Message({ MedLabNum }: { MedLabNum: number }) {
  const when = useWhen();
  const answer = useApi("getMedLabMessage", { Path: { MedLabNum } });
  const message = answer.data?.data;
  if (answer.error) return <Bar kind="danger">{wordsFor(answer.error)}</Bar>;
  if (!message) return <Loading>Reading the message</Loading>;
  return (
    <Section title={message.ModifiedAt ? when(message.ModifiedAt) : "Message"}>
      {message.IsLeftOut ? (
        <p>This message can't be shown to you, as it has parts of the patient that you may not see.</p>
      ) : (
        <pre className={styles.message}>{message.Text.replace(/\r\n?/g, "\n")}</pre>
      )}
    </Section>
  );
}
