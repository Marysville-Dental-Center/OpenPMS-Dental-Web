// SPDX-License-Identifier: AGPL-3.0-or-later
// A record that somebody edits: what it was, what is typed, and what becomes of a save. Nothing of a colleague's is written over unseen.
import { useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { isInDoubt, type Saved } from "../../app/saving";

export type AnySaved = Saved<keyof Operations>;
const keysOf = <F extends object>(fields: F) => Object.keys(fields) as (keyof F)[];

/** Only what is different from before; `null`: nothing is. */
export function changesOf<F extends object>(before: F, mine: F): Partial<F> | null {
  const changed = keysOf(mine).filter((field) => mine[field] !== before[field]);
  return changed.length > 0 ? (Object.fromEntries(changed.map((field) => [field, mine[field]])) as Partial<F>) : null;
}

/** Somebody else was faster. What they changed and I didn't is taken over; `clashes` is what both have changed, where mine stays. */
export function merged<F extends object>(before: F, mine: F, theirs: F): { mine: F; clashes: (keyof F)[] } {
  const own = changesOf(before, mine) ?? {};
  const isSame = (field: keyof F, other: F) => JSON.stringify(theirs[field]) === JSON.stringify(other[field]);
  const clashes = keysOf(mine).filter((field) => field in own && !isSame(field, before) && !isSame(field, mine));
  return { mine: { ...theirs, ...own }, clashes };
}

export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ").replace(/\.\. /, ". ");
}

export interface Stored<F> {
  fields: F;
  etag: string | undefined;
}
export type Faults<F> = { [Field in keyof F]?: string | null };

export interface Form<F> {
  mine: F;
  faults: Faults<F>;
  isUnsaved: boolean;
  isSaving: boolean;
  trouble: string;
  say: (trouble: string) => void;
  set: (change: Partial<F>) => void;
  /** As DateField and the others tell it: the value, and what is wrong with what is typed. */
  take: <Field extends keyof F>(field: Field) => (value: F[Field], fault?: string | null) => void;
  save: () => Promise<boolean>;
  /** Something else with the version that is known, as Delete. */
  sendWith: (send: (etag: string | undefined) => Promise<AnySaved>) => Promise<boolean>;
}

export function useForm<F extends object>({
  stored,
  isNew,
  check,
  send,
  readAgain,
}: {
  /** What is stored. It shows by itself as long as nothing of one's own waits. */
  stored: Stored<F>;
  isNew: boolean;
  /** Said at the fields when somebody saves. The API checks again. */
  check: (mine: F) => Faults<F>;
  send: (mine: F, changes: Partial<F>, etag: string | undefined) => Promise<AnySaved>;
  /** `null`: it is gone; nothing: it can't be read. */
  readAgain: () => Promise<Stored<F> | null | undefined>;
}): Form<F> {
  /** `was`: the version before a save, until what is stored since has come. It may have more than was sent, as the numbers of new rows. */
  const [{ fields: before, etag, was }, setKnown] = useState<Stored<F> & { was?: string | undefined }>(stored);
  const [mine, setMine] = useState(before);
  const [typed, setTyped] = useState<Faults<F>>({});
  const [told, setTold] = useState<Faults<F>>({});
  const [trouble, say] = useState("");
  const [isSaving, setSaving] = useState(false);
  const changes = changesOf(before, mine);
  const isUnsaved = changes !== null || Object.values(typed).some(Boolean);
  useUnsaved(isUnsaved);

  const isOld = !isNew && !isUnsaved && !isSaving && stored.etag !== undefined && stored.etag !== (was ?? etag);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version is what tells them apart
  useEffect(() => {
    if (!isOld) return;
    setKnown(stored);
    setMine(stored.fields);
  }, [isOld, stored.etag]);

  const settle = async (saved: AnySaved): Promise<boolean> => {
    if (saved.ok) {
      setKnown({ fields: mine, etag: saved.etag ?? etag, was: etag });
      return true;
    }
    const { error } = saved;
    if (!(error instanceof ApiError && (error.status === 412 || error.status === 404))) {
      say(wordsFor(error));
      if (isInDoubt(error)) void readAgain();
      return false;
    }
    const now = await readAgain();
    if (!now) {
      say(now === null ? "Someone else has deleted this meanwhile." : wordsFor(error));
      return false;
    }
    const next = merged(before, mine, now.fields);
    setKnown(now);
    setMine(next.mine);
    say(
      next.clashes.length > 0
        ? "Someone else changed the same thing just now. Yours still stands here; saving again puts it in place of theirs."
        : "Someone else changed this just now. What you typed still stands here beside it; save it again.",
    );
    return false;
  };
  const sending = async (run: () => Promise<AnySaved>) => {
    setSaving(true);
    say("");
    try {
      return await settle(await run());
    } finally {
      setSaving(false);
    }
  };
  return {
    mine,
    faults: told,
    isUnsaved,
    isSaving,
    trouble,
    say,
    set: (change) => {
      setMine((now) => ({ ...now, ...change }));
      setTold((now) => ({ ...now, ...Object.fromEntries(Object.keys(change).map((field) => [field, null])) }));
    },
    take: (field) => (value, fault) => {
      setMine((now) => ({ ...now, [field]: value }));
      setTyped((now) => ({ ...now, [field]: fault }));
      setTold((now) => ({ ...now, [field]: null }));
    },
    save: async () => {
      if (isSaving) return false;
      const wrong = Object.fromEntries(Object.entries(typed).filter(([, fault]) => fault));
      const found = { ...check(mine), ...wrong } as Faults<F>;
      setTold(found);
      if (Object.values(found).some(Boolean)) {
        say("Please fix data entry errors first.");
        return false;
      }
      if (!isNew && !changes) return true;
      return await sending(() => send(mine, changes ?? {}, etag));
    },
    sendWith: async (run) => (isSaving ? false : await sending(() => run(etag))),
  };
}
