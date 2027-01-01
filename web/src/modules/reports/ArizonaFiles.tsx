// SPDX-License-Identifier: AGPL-3.0-or-later
// Eligibility File and Encounter File of Arizona's primary care program: the period, the file, and what was wrong or changed in its lines.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { keep } from "../../app/exports";
import { usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, Facts, PageHead } from "../../ui/Card";
import { addMonths, useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Loading } from "../../ui/States";
import { type ArizonaFile, files, type Made, makeFile, type Said } from "./arizona";
import { PeriodRow } from "./PeriodRow";
import { rangeIn } from "./period";
import styles from "./ReportView.module.css";
import { useFileRun } from "./useFileRun";

type Row = Said & { key: number };
/** So many the server names at a time. */
const most = 500;
const lines = (count: number): string => (count === 1 ? "1 line" : `${count.toLocaleString("en-US")} lines`);

function FileReport({ file }: { file: ArizonaFile }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const range = rangeIn(address) ?? {
    from: file.report === "EligibilityFile" ? addMonths(today, -1) : today,
    to: today,
  };
  const { missing } = useRights();
  const { run, stop, words, error } = useFileRun(file.report);
  const [made, setMade] = useState<(Made & { of: string }) | "setup" | null>(null);
  const days = `${range.from} ${range.to}`;
  // What is said belongs to the period it was made for.
  const shown = made === "setup" || made?.of === days ? made : null;

  const save = async () => {
    setMade(null);
    const answer = await run({ DateFrom: range.from, DateTo: range.to });
    if (!answer) return;
    if (answer.Notes.includes("SetupMissing")) return setMade("setup");
    const table = answer.Tables.find(({ Key }) => Key === file.table);
    if (!table) return;
    const next = makeFile(file, table);
    if (next.lines.length > 0)
      keep(file.name, next.lines.map((line) => `${line}\r\n`).join(""), "text/plain", { isBare: true });
    setMade({ ...next, of: days });
  };

  return (
    <div className={styles.page}>
      <PageHead title={file.title} />
      <div className={styles.row}>
        <PeriodRow range={range} onChange={({ from, to }) => setAddress({ from, to }, { replace: true })} />
      </div>
      <Card title="The file" icon="text">
        <p>{file.about} The file is made for the program, with fixed places. Nothing is sent anywhere.</p>
        <Facts facts={[{ name: "Name", value: file.name }]} />
        <Bar kind="warning">It holds patient information: keep it as securely as the patient chart.</Bar>
        {words ? (
          <div className={styles.going}>
            <Loading>{words}</Loading>
            <Button onPress={stop}>Cancel</Button>
          </div>
        ) : (
          <div>
            <Button kind="primary" {...missing("PatientDOBView")} onPress={() => void save()}>
              Save File
            </Button>
          </div>
        )}
      </Card>
      {error && <Bar kind="danger">{error}</Bar>}
      {shown === "setup" && (
        <Bar kind="warning">
          There must be exactly one payment type with the name NOAH before this report can be made, in Setup &gt;
          Definitions. It is used for the payments of the program's patients.
        </Bar>
      )}
      {shown && shown !== "setup" && <Result made={shown} name={file.name} />}
    </div>
  );
}

function Result({ made, name }: { made: Made; name: string }) {
  const rows = useMemo(() => made.said.map((one, key) => ({ ...one, key })), [made]);
  const people = useMemo(
    () =>
      [...new Set(rows.map(({ patNum }) => patNum))].slice(0, most).map((Num) => ({ Kind: "Patient" as const, Num })),
    [rows],
  );
  const found = useApi(
    "getRecordNames",
    { Body: { Records: people } },
    { isOn: people.length > 0, keepsLast: true, old: { types: ["patient.*"] } },
  ).data?.data.References;
  const { select } = usePatient();
  const { missing } = useRights();
  const router = useRouter();
  const columns = useMemo((): readonly Column<Row>[] => {
    const byNum = new Map(found?.map(({ Num, Name }) => [Num, Name]));
    return [
      { id: "patient", head: "Patient", width: 170, text: ({ patNum }) => byNum.get(patNum) ?? `#${patNum}` },
      { id: "number", head: "PatNum", width: 84, align: "right", text: ({ patNum }) => String(patNum) },
      { id: "what", head: "What", width: 320, grow: 1, isWrapped: true, text: ({ text }) => text },
      { id: "in", head: "The line", width: 110, text: ({ isLeftOut }) => (isLeftOut ? "Left out" : "In the file") },
    ];
  }, [found]);
  const open = async ({ patNum }: Row) => {
    await select(patNum);
    router.history.push(addressFor("family", "", patNum) ?? "/");
  };
  const { lines: done, leftOut, said } = made;
  return (
    <>
      <Bar kind={leftOut > 0 || done.length === 0 ? "warning" : "done"}>
        {[
          done.length > 0
            ? `${name} is on this computer now, with ${lines(done.length)}.`
            : "No file was saved: there is no line for it.",
          leftOut > 0 && `${lines(leftOut)} left out.`,
        ]
          .filter(Boolean)
          .join(" ")}
      </Bar>
      {said.length > 0 && (
        <div className={styles.tables}>
          <div className={styles.list}>
            <Grid
              label="What was wrong or changed"
              rows={rows}
              columns={columns}
              rowKey={({ key }) => key}
              selection="many"
              startsCompact
              onOpen={(row) => void open(row)}
              menu={([row]) =>
                row ? [{ text: "Go to Family", ...missing("FamilyModule"), onSelect: () => void open(row) }] : []
              }
              empty="Nothing was wrong."
            />
          </div>
        </div>
      )}
    </>
  );
}

export const EligibilityFile = () => <FileReport file={files["eligibility-file"]} />;
export const EncounterFile = () => <FileReport file={files["encounter-file"]} />;
