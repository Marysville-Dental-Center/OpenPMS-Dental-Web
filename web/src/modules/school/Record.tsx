// SPDX-License-Identifier: AGPL-3.0-or-later
// One record of the school in the panel beside its list: the form with its version, Save, and Delete after a question.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ApiError } from "../../api/client";
import { type AnySaved, type Faults, type Form, type Stored, useForm } from "../../app/form";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";

export function Record<Draft extends object>({
  title,
  about,
  isWide,
  num,
  stored,
  blocked,
  check,
  send,
  readAgain,
  erase,
  /** The reads that the lists are made of. */
  lists,
  done,
  before,
  onClose,
  children,
}: {
  title: string;
  about?: string | undefined;
  isWide?: boolean;
  /** Null for a new one. */
  num: number | null;
  stored: Stored<Draft>;
  /** Why it is only to read. */
  blocked: Blocked;
  check: (mine: Draft, before: Draft) => Faults<Draft>;
  /** `before`: as it was read last, for rows of which only what was changed goes. */
  send: (mine: Draft, changes: Partial<Draft>, etag: string | undefined, before: Draft) => Promise<AnySaved | null>;
  /** Throws when it can't be read. */
  readAgain: () => Promise<Stored<Draft>>;
  /** A text that has to be asked for is read first. When that fails nothing is deleted. */
  erase?: {
    title: string;
    text: string | (() => Promise<string>);
    send: (etag: string | undefined) => Promise<AnySaved>;
  };
  lists: readonly string[];
  done: string;
  /** A question before it is saved: false when somebody goes back. */
  before?: (mine: Draft, stored: Draft) => Promise<boolean>;
  onClose: () => void;
  children: (form: Form<Draft>, isReadOnly: boolean) => ReactNode;
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const isReadOnly = Boolean(blocked.needs || blocked.why);
  // As it was opened, and after a refusal as it was read for that: what a form without changes goes back to.
  const [latest, setLatest] = useState(stored);
  const form = useForm<Draft>({
    stored: latest,
    isNew: num === null,
    check,
    send: (mine, changes, etag) => send(mine, changes, etag, latest.fields),
    readAgain: async () => {
      if (num === null) return undefined;
      try {
        const now = await readAgain();
        setLatest(now);
        return now;
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const refresh = () => {
    for (const name of lists) void memory.invalidateQueries({ queryKey: name.split(" ") });
  };
  const save = async () => {
    if (before && form.isUnsaved && !(await before(form.mine, form.before))) return false;
    const isSaved = await form.save();
    refresh();
    if (isSaved) tell({ kind: "done", text: done });
    return isSaved;
  };
  const remove = async () => {
    if (!erase) return;
    let text = typeof erase.text === "string" ? erase.text : "";
    if (typeof erase.text === "function")
      try {
        text = await erase.text();
      } catch (error) {
        return form.say(troubleOf(error).title);
      }
    if (!(await ask({ title: erase.title, text, yes: "Delete", isDanger: true }))) return;
    const isGone = await form.sendWith((_, etag) => erase.send(etag), { isAnyway: true });
    refresh();
    if (isGone) onClose();
  };
  return (
    <Panel
      title={title}
      about={about}
      {...(isWide && { isWide })}
      message={
        form.trouble ? (
          <Bar kind="danger">{form.trouble}</Bar>
        ) : isReadOnly ? (
          <Bar kind="info">
            {`Only to read. ${blocked.why ?? `To change it you need the permission "${[blocked.needs].flat().join('" or "')}".`}`}
          </Bar>
        ) : undefined
      }
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      {...(!isReadOnly && { onSave: save })}
      buttons={
        erase && num !== null && !isReadOnly ? (
          <Button kind="danger" busy={form.isSaving} onPress={() => void remove()}>
            Delete
          </Button>
        ) : undefined
      }
      onClose={onClose}
    >
      {children(form, isReadOnly)}
    </Panel>
  );
}

/**
 * A record as it is when one opens it. It is read once: the version with which one began stays, and what others save since is told when one saves.
 */
export function Loaded<Draft extends object>({
  num,
  blank,
  read,
  title,
  onClose,
  children,
}: {
  num: number | null;
  blank: Draft;
  read: (num: number) => Promise<Stored<Draft>>;
  title: string;
  onClose: () => void;
  children: (stored: Stored<Draft>) => ReactNode;
}) {
  const [opening] = useState(() => crypto.randomUUID());
  const answer = useQuery({
    queryKey: ["school", title, num, opening],
    queryFn: () => read(num ?? 0),
    enabled: num !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  if (num === null) return children({ fields: blank, etag: undefined });
  if (answer.data) return children(answer.data);
  return (
    <Panel title={title} onClose={onClose}>
      {answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />}
    </Panel>
  );
}
