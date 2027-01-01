// SPDX-License-Identifier: AGPL-3.0-or-later
// Report in the recall list and in Confirmations: first the columns, then the rows, to print or to write into a file (FormRpRecall,
// FormRpConfirm).
import { useEffect, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { prefOf } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { CheckField } from "../../ui/Field";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { Empty, Failed, Loading, Locked } from "../../ui/States";
import styles from "./ChoicesPanel.module.css";
import list from "./ClaimsList.module.css";
import type { Definition } from "./choices";
import { isOffered } from "./conditions";
import { type Names, useNames } from "./names";
import { printed, usePrint, useWrite } from "./output";
import { patientsRaw } from "./own-lists";
import { NoReport, type Run, runReport } from "./run";
import { headOf } from "./words";

/** The server takes so many rows at once. */
const most = 1_000;

/** The rows of one run after those of another: each was asked for other records. */
export const together = (one: Run, other: Run): Run => ({
  ...one,
  Tables: one.Tables.map((table, at) => {
    const more = other.Tables[at];
    return more ? { ...table, Rows: [...table.Rows, ...more.Rows], Count: table.Count + more.Count } : table;
  }),
});

interface Given {
  report: "RecallsRaw" | "ConfirmationsRaw";
  title: string;
  option: "RecallNums" | "AptNums";
  numbers: readonly number[];
  onClose: () => void;
}
export function RawReport(given: Given) {
  const { title, report, onClose } = given;
  const { missing, isKnown } = useRights();
  const blocked = missing("UserQuery");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const definitions = useApi("listReportDefinitions", {}, { isOn: isKnown && !isBlocked });
  const { names, error, refetch } = useNames();
  const definition = definitions.data?.data.Items.find((one) => one.Report === report);
  const wrong = error ?? definitions.error;
  if (isKnown && !isBlocked && definition && names) return <Chosen {...given} definition={definition} names={names} />;
  const trouble = wrong ? troubleOf(wrong) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {isBlocked ? (
        <Locked {...blocked} />
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void definitions.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : definitions.data && names ? (
        <Empty title="The server doesn't have this report yet" />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Chosen({
  report,
  title,
  option,
  numbers,
  definition,
  names,
  onClose,
}: Given & { definition: Definition; names: Names }) {
  const { may } = useRights();
  const fields = definition.Options.find(({ Name }) => Name === "Fields");
  const offered = (fields?.Values ?? []).filter((one) => isOffered(report, one, may));
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    offered.filter((one) => (fields?.Default as readonly string[] | null)?.includes(one)),
  );
  const [refusal, setRefusal] = useState("");
  const [now, setNow] = useState<{ run?: Run; words?: string; error?: unknown }>({});
  const going = useRef<AbortController>(undefined);
  useEffect(() => () => going.current?.abort(), []);

  const start = async () => {
    if (chosen.length === 0) return setRefusal("At least one field must be selected.");
    setRefusal("");
    going.current?.abort();
    const control = new AbortController();
    going.current = control;
    setNow({ words: "Running the report" });
    try {
      let run: Run | undefined;
      for (let from = 0; from < numbers.length; from += most) {
        const Options = { [option]: numbers.slice(from, from + most), Fields: [...chosen] };
        const part = await runReport(report, { Options }, control.signal, (words) => setNow({ words }));
        run = run ? together(run, part) : part;
      }
      if (run && !control.signal.aborted) setNow({ run });
    } catch (error) {
      if (!control.signal.aborted) setNow({ error });
    }
  };
  const stop = () => {
    going.current?.abort();
    setNow({});
  };
  const { run, words, error } = now;
  const count = numbers.length === 1 ? "1 row" : `${numbers.length.toLocaleString("en-US")} rows`;
  if (run) return <Rows {...{ report, title, definition, names, run, onClose }} about={count} onBack={stop} />;
  const trouble = !error
    ? null
    : error instanceof NoReport
      ? { title: error.title, text: error.text, request: undefined }
      : troubleOf(error);
  return (
    <Panel
      title={title}
      about={count}
      onClose={onClose}
      buttons={
        words ? (
          <Button onPress={stop}>Cancel</Button>
        ) : (
          <>
            <Button kind="primary" onPress={() => void start()}>
              OK
            </Button>
            <Button onPress={onClose}>Cancel</Button>
          </>
        )
      }
    >
      {words ? (
        <Loading>{words}</Loading>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void start()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <fieldset className={styles.several}>
          <legend>Columns</legend>
          <span className={styles.both}>
            <Button onPress={() => setChosen(offered)}>All</Button>
            <Button onPress={() => setChosen([])}>None</Button>
          </span>
          {refusal && <p role="alert">{refusal}</p>}
          <div>
            {offered.map((one) => (
              <CheckField
                key={one}
                label={headOf("PatientsRaw", one)}
                checked={chosen.includes(one)}
                onChange={(is) => setChosen(offered.filter((other) => (other === one ? is : chosen.includes(other))))}
              />
            ))}
          </div>
        </fieldset>
      )}
    </Panel>
  );
}

const useSheets = patientsRaw.useSheets as NonNullable<typeof patientsRaw.useSheets>;
const idle = { words: undefined, error: null, again: () => {}, stop: () => {}, part: () => {} };

function Rows({
  report,
  title,
  about,
  definition,
  names,
  run,
  onBack,
  onClose,
}: {
  report: string;
  title: string;
  about: string;
  definition: Definition;
  names: Names;
  run: Run;
  onBack: () => void;
  onClose: () => void;
}) {
  const sheets = useSheets({ ...idle, run }, definition, names);
  const [sheet] = sheets;
  const { print, paper } = usePrint(printed(report), {
    title,
    lines: [prefOf(names.lists.Prefs, "PracticeTitle")].filter(Boolean),
    sheets,
  });
  const write = useWrite(title, sheets);
  return (
    <Panel
      title={title}
      about={about}
      isWide
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" icon="print" onPress={print}>
            Print
          </Button>
          <MenuButton
            entries={[
              { text: "For a spreadsheet (.csv)", onSelect: () => write("csv") },
              { text: "Text with tabs (.txt)", onSelect: () => write("txt") },
            ]}
          >
            Export
          </MenuButton>
          <Button onPress={onBack}>Columns</Button>
        </>
      }
    >
      <div className={list.tall}>
        {sheet && (
          <Grid
            label={title}
            rows={sheet.lines}
            columns={sheet.columns}
            rowKey={({ key }) => key}
            startsCompact
            empty="None of these rows is there any more."
          />
        )}
      </div>
      {paper}
    </Panel>
  );
}
