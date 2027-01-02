// SPDX-License-Identifier: AGPL-3.0-or-later
// The history of the patient's payor types: a card of Family, and a panel beside other pages. One is added or changed in a panel.
import { useCallback, useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { type Stored, useForm } from "../../app/form";
import { elsewhere } from "../../app/otherProgram";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { Actions } from "./Actions";
import type { CardActions } from "./card-actions";
import type { OnScreen } from "./data";
import styles from "./Family.module.css";
import type { Lists } from "./lists";
import { checkPayorType, type PayorTypeRow, payorTypeRows } from "./payor-types";

type PayorType = Schemas["PayorType"];

const columns: readonly Column<PayorTypeRow>[] = [
  {
    id: "description",
    head: "Description",
    width: 66,
    grow: 1,
    isWrapped: true,
    // Some practices have the code itself as its description.
    text: ({ code, description }) => [code, description !== code && description].filter(Boolean).join(" - "),
  },
  { id: "start", head: "Date Start", width: 73, text: (row) => row.start },
  { id: "end", head: "Date End", width: 73, text: (row) => row.end },
];
const rowKey = (row: PayorTypeRow) => row.PayorTypeNum;
const noteOf = (row: PayorTypeRow) => row.note || undefined;

const listOf = (PatNum: number) => ({ name: "listPayorTypes", inputs: { Query: { PatNum } } }) as const;
const old = { types: ["payortype.*"] };

interface Given {
  PatNum: number;
  lists: Lists;
  onScreen: OnScreen;
}

interface Kept {
  DateStart: Day | null;
  SopCode: string;
  Note: string;
}
const storedOf = ({ DateStart, SopCode, Note }: PayorType, etag: string | null | undefined): Stored<Kept> => ({
  fields: { DateStart: DateStart ?? null, SopCode: SopCode ?? "", Note: Note ?? "" },
  etag: etag ?? undefined,
});

/** One that is there, with the version that was read; or a new one. */
function Form({
  PatNum,
  lists,
  onScreen,
  others,
  PayorTypeNum,
  stored,
  readAgain,
  onClose,
}: Given & {
  others: readonly PayorType[];
  PayorTypeNum?: number;
  stored: Stored<Kept>;
  readAgain: () => Promise<Stored<Kept> | null | undefined>;
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const create = useSave("createPayorType", { record: "the payor type" });
  const update = useSave("updatePayorType");
  const remove = useSave("deletePayorType");
  /** What is no date yet is no empty one either. */
  const [isNoDate, setNoDate] = useState(false);
  const optionsOf = (etag: string | undefined) => ({
    etag,
    screens: [onScreen.screen, listOf(PatNum)] as readonly Screen[],
  });
  const { mine, trouble, say, isUnsaved, isSaving, ...form } = useForm<Kept>({
    stored,
    isNew: PayorTypeNum === undefined,
    check: () => ({}),
    send: async ({ DateStart, ...mine }, _, etag) => {
      if (!DateStart) return null;
      const Body = { ...mine, DateStart };
      return PayorTypeNum === undefined
        ? await create.save({ Body: { PatNum, ...Body } }, optionsOf(etag))
        : await update.save({ Path: { PayorTypeNum }, Body }, optionsOf(etag));
    },
    readAgain,
  });
  const save = async () => {
    const { DateStart, SopCode, Note } = mine;
    const draft = { start: isNoDate ? "?" : shortDate(DateStart), SopCode, Note };
    const checked = checkPayorType({ ...draft, ...(PayorTypeNum && { PayorTypeNum }) }, others, today);
    if ("fault" in checked) {
      say(checked.fault);
      return false;
    }
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  const deleteIt = async () => {
    if (PayorTypeNum === undefined) return;
    const question = { title: "Delete entry?", text: "The history then goes on without it.", yes: "Delete" };
    if (!(await ask({ ...question, isDanger: true }))) return;
    const remover = (_: Partial<Kept>, etag: string | undefined) =>
      remove.save({ Path: { PayorTypeNum } }, optionsOf(etag));
    if (await form.sendWith(remover, { isAnyway: true })) onClose();
  };
  const sops = lists.all("Sops").map(({ SopCode, Description }) => ({
    value: SopCode,
    text: [SopCode, Description].filter(Boolean).join(" - "),
  }));
  return (
    <Panel
      title={PayorTypeNum === undefined ? "Add payor type" : "Edit payor type"}
      onClose={onClose}
      onSave={save}
      isSaving={isSaving}
      isUnsaved={isUnsaved || isNoDate}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        PayorTypeNum !== undefined && (
          <Button kind="danger" icon="delete" onPress={() => void deleteIt()}>
            Delete
          </Button>
        )
      }
    >
      <Fields>
        <ChoiceField
          label="Payor Type"
          value={mine.SopCode}
          onChange={(SopCode) => form.set({ SopCode })}
          choices={sops}
          none={mine.SopCode}
          required
        />
        <DateField
          label="Start Date"
          value={mine.DateStart}
          onChange={(DateStart, wrong) => {
            form.set({ DateStart });
            setNoDate(wrong !== null);
          }}
          required
        />
        <NoteField label="Note" value={mine.Note} onChange={(Note) => form.set({ Note })} />
      </Fields>
    </Panel>
  );
}

/** It begins today. */
function Add(given: Given & { others: readonly PayorType[]; onClose: () => void }) {
  const stored = { fields: { DateStart: useToday(), SopCode: "", Note: "" }, etag: undefined };
  return <Form {...given} stored={stored} readAgain={async () => undefined} />;
}

/** Reads the one to be changed anew, for its newest version. */
function Edit(given: Given & { others: readonly PayorType[]; PayorTypeNum: number; onClose: () => void }) {
  const { PayorTypeNum, onClose } = given;
  const read = useApi("getPayorType", { Path: { PayorTypeNum } }, { old });
  const readAgain = async () => {
    const { data, error } = await read.refetch();
    if (error instanceof ApiError && error.status === 404) return null;
    return error || !data ? undefined : storedOf(data.data, data.etag);
  };
  if (read.data) return <Form {...given} stored={storedOf(read.data.data, read.data.etag)} readAgain={readAgain} />;
  return (
    <Panel title="Edit payor type" onClose={onClose}>
      {read.isError ? (
        <Failed title="The payor type cannot be shown now." onRetry={() => void read.refetch()}>
          <p>{troubleOf(read.error).title}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function useHistory({ PatNum, lists }: Given) {
  const { name, inputs } = listOf(PatNum);
  const all = useApi(name, inputs, { old: { ...old, PatNum } });
  const others = all.data?.data.Items;
  const rows = useMemo(() => payorTypeRows(others ?? [], lists), [others, lists]);
  return { rows, others, error: all.isError && !others ? all.error : null };
}

/** The list itself. `off`: why it is only shown. */
function History({
  rows,
  others,
  error,
  onOpen,
  off = {},
}: ReturnType<typeof useHistory> & { onOpen: (row: PayorTypeRow) => void; off?: Blocked }) {
  if (error) return <p>{`The payor types cannot be shown now. ${troubleOf(error).title}.`}</p>;
  return (
    <Grid
      label="Payor types"
      rows={rows}
      columns={columns}
      rowKey={rowKey}
      {...(!off.why && { onOpen })}
      note={noteOf}
      menu={([row]) => (row ? [{ text: "Edit", icon: "edit", onSelect: () => onOpen(row), ...off }] : [])}
      empty={others ? "No payor types." : "Loading..."}
    />
  );
}

/** From another page, as the Chart opens them in the Windows app. One that is added or changed takes the place of the list until it is closed. */
export function PayorTypesPanel({ onClose, ...given }: Given & { onClose: () => void }) {
  const history = useHistory(given);
  const [at, setAt] = useState<number | "new" | null>(null);
  const shared = { ...given, others: history.others ?? [], onClose: () => setAt(null) };
  if (at === "new") return <Add {...shared} />;
  if (at !== null) return <Edit {...shared} PayorTypeNum={at} />;
  return (
    <Panel
      title="Payor types"
      onClose={onClose}
      buttons={
        <Button icon="add" onPress={() => setAt("new")}>
          Add
        </Button>
      }
    >
      <History {...history} onOpen={({ PayorTypeNum }) => setAt(PayorTypeNum)} />
    </Panel>
  );
}

export function PayorTypes({ actions, ...given }: Given & { actions: CardActions }) {
  const { PatNum, lists } = given;
  const { open, close } = useSidePanel();
  const history = useHistory(given);
  const { others } = history;
  const edit = useCallback(
    ({ PayorTypeNum }: PayorTypeRow) =>
      void open(
        <Edit
          {...{ PatNum, lists, onScreen: given.onScreen }}
          others={others ?? []}
          PayorTypeNum={PayorTypeNum}
          onClose={close}
        />,
        { name: `payor type ${PayorTypeNum}` },
      ),
    [open, close, PatNum, lists, given.onScreen, others],
  );
  const off = lists.isFamilyElsewhere ? { why: elsewhere } : {};
  const add = () =>
    void open(<Add {...given} others={others ?? []} onClose={close} />, { name: `new payor type of ${PatNum}` });
  return (
    <Card
      title="Payor types"
      icon="insurance"
      actions={<Actions of={actions} doing={{ Add: add }} more="More for payor types" />}
    >
      <div className={styles.whole}>
        <History {...history} onOpen={edit} off={off} />
      </div>
    </Card>
  );
}
