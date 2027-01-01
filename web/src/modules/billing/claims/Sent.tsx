// SPDX-License-Identifier: AGPL-3.0-or-later
// The view "History": what was sent in some days, and what came back.
import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { type MarkKind, Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import { Days, Find, Foot, Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { useOlder } from "../useOlder";
import {
  ackText,
  allItems,
  firstQuestion,
  type Kind,
  kindsOf,
  kindText,
  opensEra,
  type Question,
  type Sent as Row,
  undoBlocked,
  undoQuestion,
  type Week,
  weekOf,
} from "./history";

const sentKey = ({ EtransNum }: Row) => EtransNum;
const ackKind = (code: string): MarkKind => (code === "R" ? "danger" : code === "A" ? "good" : "plain");

const columnsOf = (words: Words, isNarrow: boolean, isUpright: boolean): readonly Column<Row>[] => [
  { id: "patient", head: "Patient Name", width: 120, grow: 1, isFixed: true, text: ({ PatName }) => PatName },
  { id: "carrier", head: "Carrier Name", width: 130, grow: 1, text: ({ CarrierName }) => CarrierName },
  {
    id: "clearinghouse",
    head: "Clearinghouse",
    width: 146,
    ...(isNarrow && { isExtra: true }),
    text: ({ Clearinghouse }) => Clearinghouse,
  },
  {
    id: "date",
    head: "Date",
    width: 142,
    text: ({ DateTimeTrans }) => momentText(momentOf(DateTimeTrans)),
    sortBy: ({ DateTimeTrans }) => DateTimeTrans,
  },
  { id: "type", head: "Type", width: 110, text: ({ Etype }) => kindText(Etype) },
  {
    id: "ack",
    head: "AckCode",
    width: 84,
    text: ({ AckCode }) => ackText(AckCode),
    show: ({ AckCode }) => (ackText(AckCode) ? <Status kind={ackKind(AckCode.trim())}>{ackText(AckCode)}</Status> : ""),
  },
  {
    id: "user",
    head: "User",
    width: 80,
    ...(isUpright && { isExtra: true }),
    text: ({ UserNum }) => words.user(UserNum),
  },
  { id: "note", head: "Note", width: 150, grow: 2, text: ({ Note }) => Note },
];

export const WeekSums = ({ week: { sent, accepted, waiting, rejected } }: { week: Week }) => (
  <>
    <span>
      <strong>{sent}</strong> sent
    </span>
    <Status kind="good">{`${accepted} accepted`}</Status>
    <Status kind="attention">{`${waiting} no answer yet`}</Status>
    <Status kind="danger">{`${rejected} rejected`}</Status>
  </>
);

export function Sent({ words, isCanada }: { words: Words; isCanada: boolean }) {
  const today = useToday();
  const [question, setQuestion] = useState<Question>(() => firstQuestion(today, isCanada));
  const [patient, setPatient] = useState("");
  const answer = useApi("getClaimHistory", { Query: question }, { keepsLast: true });
  const older = useOlder("getClaimHistory", question, answer.data?.data);
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const columns = useMemo(() => columnsOf(words, isNarrow, isUpright), [words, isNarrow, isUpright]);
  const rows = useMemo(() => {
    const wanted = patient.trim().toLowerCase();
    return allItems(older.parts).filter(({ PatName }) => PatName.toLowerCase().includes(wanted));
  }, [older.parts, patient]);
  const { undo, wrong, setWrong } = useUndo();
  const { missing } = useRights();
  const go = useGo();
  const goToAccount = useGoToAccount();
  const open = (one: Row) =>
    go(opensEra(one) ? `/insurance/eras?era=${one.EtransNum}` : `/insurance/messages/${one.EtransNum}`);
  const menu = (items: readonly Row[]): MenuEntries => {
    const [one] = items;
    const why = undoBlocked(items);
    return [
      ...(one && items.length === 1
        ? [
            { text: "Open message", icon: "open" as const, keys: "Enter", onSelect: () => open(one) },
            {
              text: "Go to Account",
              icon: "account" as const,
              onSelect: () => goToAccount(one.PatNum),
              ...(one.PatNum ? missing("AccountModule") : { why: "Please select an item with a patient." }),
            },
            "line" as const,
          ]
        : []),
      { text: "Undo: back to Waiting to Send", icon: "undo", onSelect: () => void undo(items), ...(why && { why }) },
    ];
  };
  return (
    <>
      <div className={styles.filters}>
        <Days
          from={question.DateFrom}
          to={question.DateTo}
          onDays={(DateFrom, DateTo) => setQuestion({ ...question, DateFrom, DateTo })}
        />
        <Kinds
          all={kindsOf(isCanada)}
          chosen={question.Types ?? kindsOf(isCanada)}
          onChoose={(Types) => setQuestion({ ...question, Types: [...Types] })}
        />
        <Find label="Patient" value={patient} onChange={setPatient} />
      </div>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {answer.error && !answer.data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !answer.data ? (
        <Loading>Loading the history</Loading>
      ) : (
        <>
          <div className={styles.list} aria-busy={answer.isPlaceholderData}>
            <Grid
              label="Sent claims and answers"
              rows={rows}
              columns={columns}
              rowKey={sentKey}
              selection="many"
              hasChecks
              startsCompact
              startsAtEnd
              onOpen={open}
              menu={menu}
              actions={(items) => (
                <Button icon="undo" onPress={() => void undo(items)} why={undoBlocked(items)}>
                  Undo
                </Button>
              )}
              empty="Nothing was sent in these days."
            />
          </div>
          <Foot>
            <WeekSums week={weekOf(rows)} />
            {older.error !== null && <span role="alert">{wordsFor(older.error)}</span>}
            {older.hasOlder && (
              <Button busy={older.isReading} onPress={older.readOlder}>
                Show older
              </Button>
            )}
          </Foot>
        </>
      )}
    </>
  );
}

/** From "all" a click leaves that kind alone; after that each click adds one or takes it away. */
function Kinds({
  all,
  chosen,
  onChoose,
}: {
  all: readonly Kind[];
  chosen: readonly Kind[];
  onChoose: (kinds: readonly Kind[]) => void;
}) {
  const isAll = chosen.length === all.length;
  const toggle = (kind: Kind) => {
    const next = isAll ? [kind] : all.filter((one) => (one === kind ? !chosen.includes(one) : chosen.includes(one)));
    onChoose(next.length > 0 ? next : all);
  };
  const some = chosen.length === 1 ? kindText(chosen[0] ?? "") : `${chosen.length} kinds`;
  return (
    <MenuButton
      entries={[
        { text: "All types", isChecked: isAll, onSelect: () => onChoose(all) },
        "line",
        ...all.map((kind) => ({
          text: kindText(kind),
          isChecked: !isAll && chosen.includes(kind),
          onSelect: () => toggle(kind),
        })),
      ]}
    >
      {`Type: ${isAll ? "all" : some}`}
    </MenuButton>
  );
}

function useUndo() {
  const { save } = useSave("undoClaimSends");
  const ask = useAsk();
  const tell = useTell();
  const [wrong, setWrong] = useState<string | null>(null);
  const undo = async (items: readonly Row[]) => {
    if (undoBlocked(items)) return;
    setWrong(null);
    const isSure = await ask({ title: "Back to Waiting to Send?", text: undoQuestion, yes: "Undo" });
    if (!isSure) return;
    const saved = await save(
      { Body: { EtransNums: items.map(({ EtransNum }) => EtransNum) } },
      { screens: [{ name: "getClaimsToSend", inputs: {} }] },
    );
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    const count = saved.data.ClaimNums.length;
    tell({ kind: "done", text: `${count} ${count === 1 ? "claim waits" : "claims wait"} to be sent again.` });
  };
  return { undo, wrong, setWrong };
}
