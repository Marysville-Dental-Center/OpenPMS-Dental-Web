// SPDX-License-Identifier: AGPL-3.0-or-later
// The history of the patient's payor types, and the panel in which one is added or changed.
import { useCallback, useMemo, useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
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
import { checkPayorType, type PayorTypeDraft, type PayorTypeRow, payorTypeRows } from "./payor-types";

type PayorType = Schemas["PayorType"];

const columns: readonly Column<PayorTypeRow>[] = [
  {
    id: "description",
    head: "Description",
    width: 84,
    grow: 1,
    isWrapped: true,
    text: (row) => row.description || row.code,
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

/** One that is there, with the version that was read; or a new one. */
function Form({
  PatNum,
  lists,
  onScreen,
  others,
  now,
  etag,
  onClose,
}: Given & { others: readonly PayorType[]; now?: PayorType; etag?: string | null; onClose: () => void }) {
  const today = useToday();
  const ask = useAsk();
  const create = useSave("createPayorType");
  const update = useSave("updatePayorType");
  const remove = useSave("deletePayorType");
  const [before] = useState<PayorTypeDraft>(() => ({
    ...(now?.PayorTypeNum && { PayorTypeNum: now.PayorTypeNum }),
    start: shortDate(now ? now.DateStart : today),
    SopCode: now?.SopCode ?? "",
    Note: now?.Note ?? "",
  }));
  const [draft, setDraft] = useState(before);
  const [day, setDay] = useState<Day | null>(now ? (now.DateStart ?? null) : today);
  const [fault, setFault] = useState<string | null>(null);
  const change = (changes: Partial<PayorTypeDraft>) => {
    setFault(null);
    setDraft((one) => ({ ...one, ...changes }));
  };
  const list = listOf(PatNum);
  const options = { etag, screens: [onScreen.screen, list] as readonly Screen[] };
  const tellFault = (error: unknown) => {
    const { title, text } = troubleOf(error);
    setFault([title, text].filter(Boolean).join(". "));
  };
  const { PayorTypeNum } = before;
  const save = async () => {
    const checked = checkPayorType(draft, others, today);
    if ("fault" in checked) {
      setFault(checked.fault);
      return false;
    }
    const saved =
      PayorTypeNum === undefined
        ? await create.save({ Body: { PatNum, ...checked.body } }, options)
        : await update.save({ Path: { PayorTypeNum }, Body: checked.body }, options);
    if (saved.ok) onClose();
    else tellFault(saved.error);
    return saved.ok;
  };
  const deleteIt = async () => {
    if (PayorTypeNum === undefined) return;
    const question = { title: "Delete entry?", text: "The history then goes on without it.", yes: "Delete" };
    if (!(await ask({ ...question, isDanger: true }))) return;
    const gone = await remove.save({ Path: { PayorTypeNum } }, options);
    if (gone.ok) onClose();
    else tellFault(gone.error);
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
      isSaving={create.isSaving || update.isSaving || remove.isSaving}
      isUnsaved={JSON.stringify(draft) !== JSON.stringify(before)}
      message={fault && <Bar kind="danger">{fault}</Bar>}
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
          value={draft.SopCode}
          onChange={(SopCode) => change({ SopCode })}
          choices={sops}
          none={draft.SopCode}
          required
        />
        <DateField
          label="Start Date"
          value={day}
          onChange={(value, wrong) => {
            setDay(value);
            // What is no date yet is no empty one either.
            change({ start: wrong === null ? shortDate(value) : "?" });
          }}
          required
        />
        <NoteField label="Note" value={draft.Note} onChange={(Note) => change({ Note })} />
      </Fields>
    </Panel>
  );
}

/** Reads the one to be changed anew, for its newest version. */
function Edit(given: Given & { others: readonly PayorType[]; PayorTypeNum: number; onClose: () => void }) {
  const { PayorTypeNum, onClose } = given;
  const read = useApi("getPayorType", { Path: { PayorTypeNum } }, { old });
  if (read.data) return <Form key={read.data.etag ?? ""} {...given} now={read.data.data} etag={read.data.etag} />;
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

export function PayorTypes({ actions, ...given }: Given & { actions: CardActions }) {
  const { PatNum, lists } = given;
  const { open, close } = useSidePanel();
  const { name, inputs } = listOf(PatNum);
  const all = useApi(name, inputs, { old: { ...old, PatNum } });
  const others = all.data?.data.Items;
  const rows = useMemo(() => payorTypeRows(others ?? [], lists), [others, lists]);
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
  const add = () =>
    void open(<Form {...given} others={others ?? []} onClose={close} />, { name: `new payor type of ${PatNum}` });
  return (
    <Card
      title="Payor types"
      icon="insurance"
      actions={<Actions of={actions} doing={{ Add: add }} more="More for payor types" />}
    >
      {all.isError && !others ? (
        <p>{`The payor types cannot be shown now. ${troubleOf(all.error).title}.`}</p>
      ) : (
        <div className={styles.whole}>
          <Grid
            label="Payor types"
            rows={rows}
            columns={columns}
            rowKey={rowKey}
            onOpen={edit}
            note={noteOf}
            menu={([row]) => (row ? [{ text: "Edit", icon: "edit", onSelect: () => edit(row) }] : [])}
            empty={others ? "No payor types." : "Loading..."}
          />
        </div>
      )}
    </Card>
  );
}
