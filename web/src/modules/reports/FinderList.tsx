// SPDX-License-Identifier: AGPL-3.0-or-later
// Treatment Finder: marked patients get a letter or a label, and the menu leads to their chart, family and account (FormRpTreatmentFinder).
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useLettersForMany } from "../../app/letters/useLettersForMany";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { PostPanel } from "../../app/post/PostPanel";
import { labelSheets } from "../../app/post/post";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { Grid } from "../../ui/grid/Grid";
import { MarkedBar } from "../../ui/MarkedBar";
import styles from "./ClaimsList.module.css";
import { piecesOf } from "./mail";
import type { Line } from "./table";
import { recordsOf, textAt } from "./uds";
import { useSingleLabels } from "./useSingleLabels";
import type { ListProps, Work } from "./work";

/** The labels of this report begin a little higher on the sheet than others. */
const top = 63;
const keyOf = ({ key }: Line) => key;
const pages = [
  ["chart", "Chart", "ChartModule"],
  ["family", "Family", "FamilyModule"],
  ["account", "Account", "AccountModule"],
] as const;

function List({ title, sheet, running }: ListProps) {
  const [table] = running.run?.Tables ?? [];
  // By the patient, so that the marks stay when the report runs again.
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { select } = usePatient();
  const router = useRouter();
  const writeLetters = useLettersForMany();
  const single = useSingleLabels();
  if (!table) return null;
  const at = table.Columns.findIndex(({ Key }) => Key === "PatNum");
  const numberOf = (line: Line) => Number(line.cells[at]);
  const chosen = sheet.lines.filter((line) => marked.has(numberOf(line)));
  const go = async (line: Line, page: (typeof pages)[number][0]) => {
    await select(numberOf(line));
    router.history.push(addressFor(page, "", numberOf(line)) ?? "/");
  };
  // Somebody with two plans has two rows, and gets one letter and one label.
  const once = () => {
    const rows = new Map(chosen.toReversed().map((line) => [numberOf(line), line.cells]));
    return { ...table, Rows: [...rows.values()].toReversed() as typeof table.Rows };
  };
  const letters = () =>
    writeLetters({
      kind: "PatientLetter",
      people: recordsOf(once()).map((row) => ({
        PatNum: Number(row.PatNum),
        name: [textAt(row, "LName"), textAt(row, "FName")].filter(Boolean).join(", "),
      })),
    });
  const labels = () => {
    const { pieces, left } = piecesOf(once());
    void open(
      <PostPanel
        kind="labels"
        pieces={pieces}
        left={left}
        log="TreatmentFinderLabels"
        sheetsFor={(free) => labelSheets(pieces, free, top)}
        onClose={close}
      />,
    );
  };
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={keyOf}
          selection="many"
          hasChecks
          selected={new Set(chosen.map(keyOf))}
          onSelect={(keys) =>
            setMarked(new Set(sheet.lines.filter(({ key }) => keys.has(key)).map((line) => numberOf(line))))
          }
          onOpen={(line) => void go(line, "chart")}
          menu={([line, ...others]) =>
            line && others.length === 0
              ? pages.map(([page, name, needs]) => ({
                  text: `Go to ${name}`,
                  ...missing(needs),
                  onSelect: () => void go(line, page),
                }))
              : []
          }
          startsCompact
          empty="Nothing in this report with these choices."
        />
        {chosen.length > 0 && (
          <MarkedBar count={chosen.length} onClear={() => setMarked(new Set())}>
            <Button kind="primary" onPress={labels}>
              Labels
            </Button>
            <Button busy={single.isBusy} onPress={() => void single.print([...new Set(chosen.map(numberOf))])}>
              Single Labels
            </Button>
            <Button onPress={letters}>Letters</Button>
          </MarkedBar>
        )}
        {single.paper}
      </div>
    </div>
  );
}

export const treatmentFinder: Work = { List };
