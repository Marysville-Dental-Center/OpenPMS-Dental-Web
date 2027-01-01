// SPDX-License-Identifier: AGPL-3.0-or-later
// FQHC UDS+ Dental Services: the visits and patients of each line, all lines together below them, and beside them the file for the center's
// own tools, with the setup of the lines (FormRpUdsPlus).
import { useMemo } from "react";
import { keep } from "../../app/exports";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Loading } from "../../ui/States";
import styles from "./ClaimsList.module.css";
import { columnsOf, isSum, type Line, linesOf } from "./table";
import { UdsSetup } from "./UdsSetup";
import { fileName, readLines, recordsOf, visitsFile } from "./uds";
import { useFileRun } from "./useFileRun";
import type { ListProps, Work } from "./work";

const report = "UdsPlus";

function List({ title, sheet, running }: ListProps) {
  const { lists } = useLists("Prefs");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const tell = useTell();
  const file = useFileRun(report);
  const row = lists?.Prefs.find(({ PrefName }) => PrefName === "UdsPlusDentalLineCodes");
  const lines = readLines(row?.ValueString ?? "");
  const without = lines?.filter(({ codes }) => !codes).length ?? 0;
  const used = running.run?.Used;
  const { DateFrom, DateTo } = used ?? {};

  const setUp = () => void open(<UdsSetup stored={row?.ValueString ?? null} onSaved={running.again} onClose={close} />);
  const save = async () => {
    if (!used || !DateFrom || !DateTo) return;
    // The file is of what stands here: the same days, clinics and providers.
    const answer = await file.run({
      DateFrom,
      DateTo,
      ...(!used.IsAllClinics && used.ClinicNums && { ClinicNums: used.ClinicNums }),
      ...(!used.IsAllProviders && used.ProvNums && { ProvNums: used.ProvNums }),
      Options: { IncludeVisits: true },
    });
    if (!answer) return;
    const visits = answer.Tables.find(({ Key }) => Key === "Visits");
    if (!visits || visits.Rows.length === 0)
      return tell({ kind: "warning", text: "No visits in this date range count on any UDS line." });
    keep(fileName(DateFrom, DateTo), visitsFile(visits), "text/csv", { isBare: true });
    tell({
      kind: "done",
      text: "File saved. It holds patient information: keep it as securely as the patient chart.",
    });
  };
  const setup = !lists
    ? "Loading"
    : lines === null
      ? "The setup can't be read"
      : lines.length === 0
        ? "None set up yet"
        : `${lines.length} set up${without > 0 ? `, ${without} without codes` : ""}`;
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={({ key }) => key}
          isSum={isSum}
          rowLook={(line) => (isSum(line) ? { isBold: true, isLast: true } : undefined)}
          startsCompact
          empty="No line is set up."
        />
      </div>
      <aside className={styles.beside} aria-label="The file and the setup">
        <Card title="The file" icon="text">
          <p>One row for each patient, visit and line, for the center's own UDS+ tools. Nothing is sent anywhere.</p>
          <Facts
            facts={[
              { name: "Name", value: DateFrom && DateTo ? fileName(DateFrom, DateTo) : "" },
              { name: "UDS lines", value: setup },
            ]}
          />
          <Bar kind="warning">It holds patient information: keep it as securely as the patient chart.</Bar>
          {file.error && <Bar kind="danger">{file.error}</Bar>}
          {file.words && <Loading>{file.words}</Loading>}
          <div className={styles.buttons}>
            {file.words ? (
              <Button onPress={file.stop}>Cancel</Button>
            ) : (
              <Button
                kind="primary"
                {...missing("PatientDOBView")}
                {...(!lines?.length && { why: "Set up the UDS lines first." })}
                onPress={() => void save()}
              >
                Save File
              </Button>
            )}
            <Button {...missing("Setup")} {...(!lists && { why: "Loading" })} onPress={setUp}>
              Setup
            </Button>
          </div>
        </Card>
      </aside>
    </div>
  );
}

export const udsPlus: Work = {
  useSheets: ({ run }, _definition, names) =>
    useMemo(() => {
      const table = run?.Tables.find(({ Key }) => Key === "Lines");
      if (!table) return [];
      const total = run?.Tables.find(({ Key }) => Key === "Total");
      const of = (total && recordsOf(total)[0]) as Readonly<Record<string, number>> | undefined;
      const sums = of && { title: "Any line (each visit and patient once)", of };
      return [
        {
          title: "Visits and patients by UDS line",
          // The name of the sum stands below those of the services.
          columns: columnsOf(report, table, names).map((column): Column<Line> => {
            if (column.id === "Line")
              return { ...column, width: 70, grow: 0, text: (line) => (isSum(line) ? "" : column.text(line)) };
            if (column.id === "Service") return { ...column, text: (line) => line.sums?.title ?? column.text(line) };
            return column;
          }),
          lines: [...linesOf(table, names), ...(sums ? [{ key: "total", cells: [], sums }] : [])],
        },
      ];
    }, [run, names]),
  List,
};
