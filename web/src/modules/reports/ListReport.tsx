// SPDX-License-Identifier: AGPL-3.0-or-later
// A report that isn't run but read, as a list of its own: it looks as the others do, with its choices above, print and files.
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { prefOf } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { MenuButton } from "../../ui/Menu";
import { Failed, Loading } from "../../ui/States";
import type { Sheet } from "./file";
import type { Names } from "./names";
import { usePrint, useWrite } from "./output";
import type { Range } from "./period";
import styles from "./ReportView.module.css";
import type { Line } from "./table";

/** Rows of any kind as a sheet, which the grid, the paper and the files have in common. */
export function sheetOf<Row>(
  title: string,
  rows: readonly Row[],
  keyOf: (row: Row) => string | number,
  columns: readonly Column<Row>[],
): Sheet {
  const row = ({ cells }: Line) => cells[0] as Row;
  return {
    title,
    lines: rows.map((one) => ({ key: String(keyOf(one)), cells: [one] })),
    columns: columns.map(
      ({ text, show, sortBy, look, hint, ...column }): Column<Line> => ({
        ...column,
        text: (line) => text(row(line)),
        ...(show && { show: (line: Line) => show(row(line)) }),
        ...(sortBy && { sortBy: (line: Line) => sortBy(row(line)) }),
        ...(look && { look: (line: Line) => look(row(line)) }),
        ...(hint && { hint: (line: Line) => hint(row(line)) }),
      }),
    ),
  };
}

/**
 * Enters in the audit trail that somebody opened the report, once, before anything of it is read: the other reports do that when they run.
 * `first` is the read that says so, where the server knows it.
 */
export function useOpened(first: () => Promise<unknown>) {
  const capabilities = useApi("getCapabilities", {});
  const [state, setState] = useState<{ isOpened: boolean; error: unknown }>({ isOpened: false, error: null });
  const isSent = useRef(false);
  const known = capabilities.data?.data;
  const last = useRef(first);
  last.current = first;
  const enter = useCallback(async () => {
    if (!known || isSent.current) return;
    isSent.current = true;
    try {
      const resources = (known.Parts ?? []).flatMap(({ Resources }) => Resources);
      if (resources.some(({ Path, Features }) => Path === "/procedurelogs" && Features?.includes("OpenedReports")))
        await last.current();
      setState({ isOpened: true, error: null });
    } catch (error) {
      isSent.current = false;
      setState({ isOpened: false, error });
    }
  }, [known]);
  useEffect(() => void enter(), [enter]);
  return {
    isOpened: state.isOpened,
    error: state.error ?? capabilities.error,
    again: () => void (known ? enter() : capabilities.refetch()),
  };
}

export function ListReport({
  title,
  kind,
  range,
  said,
  names,
  sheet,
  isOld,
  error,
  refetch,
  filters,
  children,
}: {
  title: string;
  /** What the audit trail says of a print. Left out: it isn't printed. */
  kind?: Parameters<typeof usePrint>[0];
  range: Range;
  /** What was chosen, for the paper. */
  said: readonly string[];
  names: Names;
  sheet: Sheet | undefined;
  isOld: boolean;
  error: unknown;
  refetch: () => void;
  filters: ReactNode;
  children: ReactNode;
}) {
  const days = `${shortDate(range.from)} - ${shortDate(range.to)}`;
  const sheets = sheet ? [sheet] : [];
  const { print, paper } = usePrint(kind ?? { Kind: "Report" }, {
    title,
    lines: [prefOf(names.lists.Prefs, "PracticeTitle"), days, ...said].filter(Boolean),
    sheets,
  });
  const write = useWrite(`${title} ${days}`, sheets);
  const notYet = sheet && !isOld ? undefined : "The report isn't there yet.";
  const trouble = error && !sheet ? troubleOf(error) : undefined;
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            <MenuButton
              why={notYet}
              entries={[
                { text: "For a spreadsheet (.csv)", onSelect: () => write("csv") },
                { text: "Text with tabs (.txt)", onSelect: () => write("txt") },
              ]}
            >
              Export
            </MenuButton>
            {kind && (
              <Button kind="primary" icon="print" why={notYet} onPress={print}>
                Print
              </Button>
            )}
          </>
        }
      />
      <div className={styles.row}>
        {filters}
        <span className={styles.end}>
          <Button onPress={refetch}>Refresh</Button>
        </span>
      </div>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !sheet ? (
        <Loading>Loading the report</Loading>
      ) : (
        <div className={styles.tables} aria-busy={isOld}>
          {children}
        </div>
      )}
      {paper}
    </div>
  );
}
