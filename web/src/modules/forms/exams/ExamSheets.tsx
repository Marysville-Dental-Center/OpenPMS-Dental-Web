// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's exam sheets (docs/pages/exam-sheets.md): the list with a preview, adding one and opening one. They are filled on the page of
// all forms.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { blockedOpening, useOpening } from "../../../app/opening";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, timeText } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { MenuButton } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Empty, Loading } from "../../../ui/States";
import { later } from "../later";
import { refusedText } from "../reading";
import styles from "./ExamSheets.module.css";
import { addressOf, type Exam, examLayouts, examsOf, newAddress, typeOf } from "./exams";
import { Preview } from "./Preview";

const title = "Exam Sheets";
/** The most that the API gives at a time: more exams than anybody has. */
const Limit = 1000;
const modules = ["ChartModule", "FamilyModule"] as const;
const keyOf = ({ SheetNum }: Exam) => SheetNum;
const none: readonly Exam[] = [];

export function ExamSheets({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </div>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const { history } = useRouter();
  const { missing } = useRights();
  const inPractice = useInPractice();
  const [address, setAddress] = useAddress();
  const opening = useOpening(PatNum, modules);
  const answer = useApi(
    "listSheets",
    { Query: { PatNum, SheetType: "ExamSheet", Limit } },
    { isOn: opening.isOpen, old: { types: ["sheet.*"], PatNum } },
  );
  const { lists, error: listsError, refetch: readLists } = useLists("SheetDefs");
  const layouts = useMemo(() => examLayouts(lists?.SheetDefs ?? []), [lists]);
  const type = layouts.find(({ SheetDefNum }) => String(SheetDefNum) === address.type)?.SheetDefNum ?? null;
  const all = answer.data?.data.Items;
  const shown = useMemo(() => (all ? examsOf(all, type) : none), [all, type]);
  // Until somebody chooses, the newest: also the one that was added just now.
  const [chosen, setChosen] = useState<number | null>(null);
  const selected = shown.find(({ SheetNum }) => SheetNum === chosen) ?? shown.at(-1);

  const columns = useMemo((): readonly Column<Exam>[] => {
    const when = ({ DateTimeSheet }: Exam) => (DateTimeSheet ? inPractice(DateTimeSheet) : null);
    const sortBy = ({ DateTimeSheet }: Exam) => (DateTimeSheet ? Date.parse(DateTimeSheet) : null);
    return [
      { id: "Date", head: "Date", width: 90, text: (row) => shortDate(when(row)?.day), sortBy },
      {
        id: "Time",
        head: "Time",
        width: 72,
        text: (row) => {
          const at = when(row);
          return at ? timeText(at.minutes) : "";
        },
        sortBy: (row) => when(row)?.minutes ?? null,
      },
      { id: "Description", head: "Description", width: 130, grow: 2, text: ({ Description }) => Description ?? "" },
      { id: "Type", head: "Type", width: 100, grow: 1, text: (row) => typeOf(row, layouts) },
    ];
  }, [layouts, inPractice]);

  const open = ({ SheetNum }: Exam) => history.push(addressOf(SheetNum, PatNum));
  const error = opening.error ?? answer.error ?? listsError;
  const retry = () => {
    if (!opening.isOpen) return opening.retry();
    readLists();
    void answer.refetch();
  };
  const refusal = opening.blocked ? blockedOpening(opening.blocked) : refusedText(error);
  const setup = {
    text: "Setup of sheets",
    why: later("forms-setup"),
    ...missing("Setup"),
    onSelect: () => history.push("/setup/forms"),
  };
  const whyNoAdd = !opening.isOpen
    ? "The patient isn't open yet."
    : lists && layouts.length === 0
      ? "The practice has no layout of an exam sheet yet. Setup of sheets makes one."
      : undefined;
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            {whyNoAdd ? (
              <Button kind="primary" icon="add" why={whyNoAdd}>
                Add
              </Button>
            ) : (
              <MenuButton
                kind="primary"
                icon="add"
                entries={layouts.map(({ SheetDefNum, Description }) => ({
                  text: Description,
                  why: later("form-fill"),
                  onSelect: () => history.push(newAddress(SheetDefNum, PatNum)),
                }))}
              >
                Add
              </MenuButton>
            )}
            <MenuButton icon="more" iconOnly iconAfter={undefined} entries={[setup]}>
              More
            </MenuButton>
          </>
        }
      >
        <span className={styles.type}>
          <PickField
            label="Exam type"
            labelHidden
            none="All types"
            canBeNone
            value={type}
            choices={layouts.map(({ SheetDefNum, Description }) => ({ value: SheetDefNum, text: Description }))}
            onChange={(next) => setAddress({ type: next === null ? undefined : String(next) })}
          />
        </span>
      </PageHead>
      {refusal ? (
        <Empty title={refusal.title}>
          <p>{refusal.text}</p>
        </Empty>
      ) : all && lists ? (
        <>
          {answer.data?.data.Next && <Bar kind="warning">{`These are ${Limit} of the exams, and not all.`}</Bar>}
          <div className={styles.both}>
            <div className={styles.list}>
              <Grid
                label="Exam sheets of the patient"
                rows={shown}
                columns={columns}
                rowKey={keyOf}
                selected={new Set(selected ? [selected.SheetNum] : [])}
                onSelect={(keys) => setChosen(Number([...keys][0] ?? 0) || null)}
                onOpen={open}
                menu={([row]) =>
                  row ? [{ text: "Open", icon: "open", keys: "Enter", onSelect: () => open(row) }] : []
                }
                startsAtEnd
                empty={all.length > 0 ? "No exam sheets of this type." : "This patient has no exam sheets yet."}
              />
            </div>
            {selected && (
              // biome-ignore lint/a11y/noNoninteractiveTabindex: so that the arrow keys scroll it
              <section className={styles.preview} aria-label="Preview of the selected exam" tabIndex={0}>
                <Preview SheetNum={selected.SheetNum} PatNum={PatNum} />
              </section>
            )}
          </div>
        </>
      ) : error ? (
        <NotRead error={error} onRetry={retry} />
      ) : (
        <Loading>Reading the exam sheets</Loading>
      )}
    </div>
  );
}
