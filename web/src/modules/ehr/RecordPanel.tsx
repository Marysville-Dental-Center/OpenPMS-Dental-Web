// SPDX-License-Identifier: AGPL-3.0-or-later
// A record of this page beside its list, with Save, Cancel and Delete.
import { type ReactNode, useRef } from "react";
import { ApiError } from "../../api/client";
import { type AnySaved, type Faults, type Form, useForm } from "../../app/form";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import styles from "./Ehr.module.css";
import { wordsFor } from "./words";

/** What `useApi` gives for the record. */
interface Read<T> {
  data: { data: T; etag?: string | null | undefined } | undefined;
  refetch: (how?: { cancelRefetch?: boolean }) => Promise<{ data: Read<T>["data"]; error: unknown }>;
}

interface RecordPanelProps<T, F extends object> {
  title: string;
  about?: string | undefined;
  isWide?: boolean;
  isNew: boolean;
  /** Not read for a new one. */
  answer: Read<T>;
  /** Its fields, or what a new one begins with. */
  fieldsOf: (one: T | undefined) => F;
  /** Changes beside the fields: `true`, they go within the same save; "apart", in one of their own (`then`), as a file does. */
  hasMore?: boolean | "apart";
  /** Why it can't be saved now, whatever stands in the fields. */
  notYet?: string | null;
  blocked?: Blocked;
  /** What is missing, in the words of the old window. */
  check: (mine: F) => Faults<F>;
  send: (mine: F, changes: Partial<F>, etag: string | undefined) => Promise<AnySaved>;
  /** After a save: what has to be done with it. The answer is what didn't work. */
  then?: (saved: AnySaved & { ok: true }) => Promise<string | null>;
  remove?: { text: string; send: (etag: string | undefined) => Promise<AnySaved>; blocked?: Blocked };
  /** The list reads itself again. */
  onChanged: () => void;
  onClose: () => void;
  children: (form: Form<F>, readOnly: boolean) => ReactNode;
}

export function RecordPanel<T, F extends object>({
  title,
  about,
  isWide = false,
  isNew,
  answer,
  fieldsOf,
  hasMore = false,
  notYet = null,
  blocked = {},
  check,
  send,
  then,
  remove,
  onChanged,
  onClose,
  children,
}: RecordPanelProps<T, F>) {
  const ask = useAsk();
  const tell = useTell();
  const saved = useRef<(AnySaved & { ok: true }) | null>(null);
  const storedIn = (data: Read<T>["data"]) => ({ fields: fieldsOf(data?.data), etag: data?.etag ?? undefined });
  const keep = async (sent: Promise<AnySaved>): Promise<AnySaved> => {
    const one = await sent;
    saved.current = one.ok ? one : null;
    return one;
  };
  const form = useForm<F>({
    stored: storedIn(answer.data),
    isNew,
    check,
    send: (mine, changes, etag) => keep(send(mine, changes, etag)),
    readAgain: async () => {
      onChanged();
      if (isNew) return undefined;
      const { data, error } = await answer.refetch();
      if (error instanceof ApiError && error.status === 404) return null;
      return error ? undefined : data && storedIn(data);
    },
    words: wordsFor,
  });
  useUnsaved(Boolean(hasMore));
  const why = blockedText(blocked);
  const readAgain = () => {
    onChanged();
    // The change is told before the answer: its read is joined, so that there is one.
    if (!isNew) void answer.refetch({ cancelRefetch: false });
  };
  const save = async (): Promise<boolean> => {
    if (notYet) {
      form.say(notYet);
      return false;
    }
    saved.current = null;
    if (hasMore === "apart" && !isNew && !form.isUnsaved && answer.data) {
      // The fields have nothing to save, so the form isn't told of a save: it would take what a colleague has changed just now for one's own.
      saved.current = { ok: true, data: answer.data.data as never, etag: answer.data.etag ?? null };
    } else {
      const isDone = hasMore
        ? await form.sendWith((changes, etag) => keep(send(form.mine, changes, etag)))
        : await form.save();
      if (!isDone) return false;
    }
    const trouble = saved.current && then ? await then(saved.current) : null;
    if (saved.current) readAgain();
    if (trouble) form.say(trouble);
    else if (saved.current) tell({ kind: "done", text: `${title}: saved.` });
    return !trouble;
  };
  const erase = async () => {
    if (!remove) return;
    if (!(await ask({ title: "Delete?", text: remove.text, yes: "Delete", isDanger: true }))) return;
    if (!(await form.sendWith((_, etag) => remove.send(etag), { isAnyway: true }))) return;
    onChanged();
    tell({ kind: "done", text: `${title}: deleted.` });
    onClose();
  };
  return (
    <Panel
      title={title}
      about={about}
      isWide={isWide}
      isUnsaved={form.isUnsaved || Boolean(hasMore)}
      isSaving={form.isSaving}
      message={
        (why || form.trouble) && (
          <>
            {why && <Bar kind="info">{why}</Bar>}
            {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
          </>
        )
      }
      buttons={
        remove &&
        !isNew && (
          <Button kind="danger" {...remove.blocked} onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      {...(!why && { onSave: save })}
      onClose={onClose}
    >
      <div className={styles.stack}>{children(form, why !== undefined)}</div>
    </Panel>
  );
}

/** Until the record has been read, and when it can't be. */
export function NotYet({
  title,
  error,
  onRetry,
  onClose,
}: {
  title: string;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}) {
  const trouble = error ? troubleOf(error) : null;
  const isGone = error instanceof ApiError && error.status === 404;
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed title={isGone ? "This no longer exists." : trouble.title} request={trouble.request} onRetry={onRetry} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
