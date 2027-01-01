// SPDX-License-Identifier: AGPL-3.0-or-later
// A list of the practice's addresses and the like: found by a word, opened in a panel, added, deleted. What one of them is, its page says.
import { Fragment, type ReactNode, useState } from "react";
import { useSidePanel } from "../../../app/panel";
import type { Blocked } from "../../../ui/Button";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import type { MenuEntries } from "../../../ui/Menu";
import { Nothing } from "../../../ui/States";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import styles from "./Lists.module.css";
import { countText, has } from "./rules";

/** More rows than this aren't drawn before one asks. */
const many = 300;

/** What is in the panel of one. */
export interface Form<Row, Draft> {
  /** Without a row: of a new one. */
  first: (row: Row | undefined) => Draft;
  fields: (row: Row | undefined) => (draft: Draft) => readonly FieldOf<Draft>[];
  faultOf: (draft: Draft, row: Row | undefined) => string | null;
  /** Nothing when it is saved, otherwise what is wrong. */
  save: (row: Row | undefined, draft: Draft) => Promise<string | null>;
  isSaving?: boolean;
}

export interface RowsProps<Row, Draft extends object> {
  title: string;
  /** In which menu: "Lists" without it. */
  where?: string;
  /** "contact" */
  one: string;
  about?: string | undefined;
  rows: readonly Row[] | undefined;
  error: unknown;
  onRetry: () => void;
  /** What is missing to add one, and to change something. */
  allowed?: Blocked;
  /** Where deleting needs something else. */
  allowedDelete?: Blocked;
  columns: readonly EditColumn<Row>[];
  rowKey: (row: Row) => number;
  nameOf: (row: Row) => string;
  /** The words in which one searches. */
  wordsOf?: (row: Row) => readonly string[];
  /** Instead of `wordsOf`: the server finds, by fields that stand in `sieve`. How many there are. */
  count?: number | undefined;
  form?: Form<Row, Draft>;
  /** Instead of `form`, where a panel of its own is needed. `remove` asks, and says what is wrong. */
  panelOf?: (row: Row | undefined, remove: () => Promise<string | null | undefined>) => ReactNode;
  /** Names are changed in the list itself; the panel is only for a new one. */
  isInPlace?: boolean;
  /** Before Delete, in the menu of a row. */
  menuOf?: (row: Row) => MenuEntries;
  /** Nothing when it is gone, otherwise why it isn't. Left out where one is only hidden. */
  remove?: (row: Row, version: string | null) => Promise<string | null>;
  /** Where more hangs on a row than the list shows: its version, read before the question, so that all of it is still as it was then. */
  versionOf?: (row: Row) => Promise<{ etag: string | null; fault: string | null }>;
  /** The keys in their new order, where the list has one of its own. Only while all rows are in view. */
  onOrder?: ((keys: readonly number[]) => void) | undefined;
  /** What one should know before it is deleted. */
  removeText?: string;
  /** Beside the search. */
  sieve?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  headOf?: ((row: Row) => string) | undefined;
  isQuiet?: (row: Row) => boolean;
  nameAt?: number;
}

export function Rows<Row, Draft extends object>(props: RowsProps<Row, Draft>) {
  const { title, one, about, rows, error, onRetry, allowed = {}, columns, rowKey, nameOf, form } = props;
  const { allowedDelete = allowed, wordsOf, count } = props;
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const [typed, setTyped] = useState("");
  const [isWhole, setWhole] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const readOnly = Boolean(allowed.needs || allowed.why);
  const found = (rows ?? []).filter((row) => !wordsOf || has(wordsOf(row), typed));
  const shown = isWhole ? found : found.slice(0, many);
  const remove = async (row: Row): Promise<string | null | undefined> => {
    const question = { title: `Delete this ${one}?`, text: [nameOf(row), props.removeText].filter(Boolean).join(". ") };
    const version = await props.versionOf?.(row);
    if (version?.fault) return version.fault;
    const isSure = await ask({ ...question, yes: "Delete", isDanger: true });
    return isSure ? props.remove?.(row, version?.etag ?? null) : undefined;
  };
  const edit = (row?: Row) => {
    const erase = async () => (row ? remove(row) : undefined);
    const own = props.panelOf?.(row, erase);
    const key = row ? rowKey(row) : 0;
    if (own) void open(<Fragment key={key}>{own}</Fragment>);
    else if (form)
      void open(
        <RowPanel key={key} {...{ one, row, form, readOnly }} remove={row && props.remove && erase} onClose={close} />,
      );
  };
  return (
    <ListPage
      {...{ title, about, error, onRetry, allowed }}
      where={props.where ?? "Lists"}
      isReady={rows !== undefined}
      onAdd={() => edit()}
      actions={props.actions}
    >
      <div className={styles.sieve}>
        {wordsOf && <TextField label="Find" type="search" letters={22} value={typed} onChange={setTyped} />}
        {props.sieve}
        <span role="status" className={styles.count}>
          {countText(count ?? found.length, one)}
        </span>
      </div>
      {fault && <p role="alert">{fault}</p>}
      {found.length === 0 ? (
        <Nothing>{typed || !wordsOf ? "Nothing was found." : "Nothing here yet."}</Nothing>
      ) : (
        <EditList
          label={title}
          rows={shown}
          {...{ columns, rowKey, nameOf }}
          headOf={props.headOf}
          nameAt={props.nameAt ?? 0}
          {...(props.isQuiet && { isQuiet: props.isQuiet })}
          {...(!props.isInPlace && { onOpen: edit })}
          onOrder={
            found.length === rows?.length && shown.length === found.length && !readOnly ? props.onOrder : undefined
          }
          {...((props.remove || props.menuOf) && {
            menu: (row: Row) => [
              ...(props.menuOf?.(row) ?? []),
              ...(props.remove
                ? [
                    {
                      text: "Delete",
                      isDanger: true,
                      ...allowedDelete,
                      onSelect: () => void remove(row).then((wrong) => wrong !== undefined && setFault(wrong)),
                    },
                  ]
                : []),
            ],
          })}
        />
      )}
      {shown.length < found.length && (
        <p>
          <Button kind="link" onPress={() => setWhole(true)}>
            {`Show all ${found.length}`}
          </Button>
        </p>
      )}
      {props.children}
    </ListPage>
  );
}

function RowPanel<Row, Draft extends object>({
  one,
  row,
  form,
  readOnly,
  remove,
  onClose,
}: {
  one: string;
  row: Row | undefined;
  form: Form<Row, Draft>;
  readOnly: boolean;
  remove: (() => Promise<string | null | undefined>) | undefined;
  onClose: () => void;
}) {
  const [fault, setFault] = useState<string | null>(null);
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  return (
    <RecordPanel<Draft>
      title={`${row ? "Edit" : "Add"} ${one.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())}`}
      first={form.first(row)}
      fields={form.fields(row)}
      faultOf={(draft) => form.faultOf(draft, row)}
      onSave={(draft) => form.save(row, draft)}
      isSaving={form.isSaving ?? false}
      readOnly={readOnly}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}
