// SPDX-License-Identifier: AGPL-3.0-or-later
// A record that somebody edits: what it was, what is typed, and what becomes of a save. Nothing of a colleague's is written over unseen.
import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { Operations } from "../api/types";
import { fixFirst, useWrongFields } from "../ui/wrong";
import { useTell } from "./notice";
import { hadArrived, isMaybeOwn, maybeOwnText } from "./ownSave";
import { useUnsaved } from "./panel";
import { wordsFor } from "./problems";
import { isInDoubt, type Saved } from "./saving";

export { wordsFor };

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

export interface Stored<F> {
  fields: F;
  etag: string | undefined;
}
export type Faults<F> = { [Field in keyof F]?: string | null };

export interface Form<F> {
  /** As it is stored. */
  before: F;
  mine: F;
  /** What stands at the fields, once somebody has tried to save. */
  faults: Faults<F>;
  isUnsaved: boolean;
  isSaving: boolean;
  trouble: string;
  say: (trouble: string) => void;
  set: (change: Partial<F>) => void;
  /** As DateField and the others tell it: the value, and what is wrong with what is typed. */
  take: <Field extends keyof F>(field: Field) => (value: F[Field], fault?: string | null) => void;
  /** Whether it is saved, or nothing was to be saved. */
  save: () => Promise<boolean>;
  /** Anything else that is sent with what the form knows. */
  sendWith: (
    send: (changes: Partial<F>, etag: string | undefined) => Promise<AnySaved | null>,
    /** Whatever stands in the fields, as when the record is deleted. */
    how?: { isAnyway?: boolean },
  ) => Promise<boolean>;
}

/**
 * `const form = useForm({ stored, isNew, check, send, readAgain })`, then `value={form.mine.Note}`, `onChange={form.take("Note")}`,
 * `fault={form.faults.Note}`, and `form.trouble` above the fields.
 */
export function useForm<F extends object>({
  stored,
  isNew,
  check,
  send,
  readAgain,
  words = wordsFor,
  within,
}: {
  /** What is stored. What comes later shows by itself as long as nothing of one's own waits. */
  stored: Stored<F>;
  isNew: boolean;
  /** Said at the fields when somebody saves. The API checks again. */
  check: (mine: F, before: F) => Faults<F>;
  /** `null`: somebody went back to the form without saving, as after a question. */
  send: (mine: F, changes: Partial<F>, etag: string | undefined) => Promise<AnySaved | null>;
  /** `null`: it is gone; nothing: it can't be read. */
  readAgain: () => Promise<Stored<F> | null | undefined>;
  /** What to say about a refusal, where the page knows more than the words that hold everywhere. */
  words?: (error: unknown) => string;
  /** For a form on several pages: the address below which they are (`useUnsaved`). */
  within?: string;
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
  const fields = useWrongFields();
  const tell = useTell();
  useUnsaved(isUnsaved, within === undefined ? {} : { within });

  const isOld = !isNew && !isUnsaved && !isSaving && stored.etag !== undefined && stored.etag !== (was ?? etag);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version is what tells them apart
  useEffect(() => {
    if (!isOld) return;
    setKnown(stored);
    setMine(stored.fields);
  }, [isOld, stored.etag]);

  /** `isForm`: what was sent is what was typed, and nothing else. */
  const settle = async (saved: AnySaved | null, isForm: boolean): Promise<boolean> => {
    if (saved === null) return false;
    if (saved.ok) {
      setKnown({ fields: mine, etag: saved.etag ?? etag, was: etag });
      return true;
    }
    const { error } = saved;
    if (!(error instanceof ApiError && (error.status === 412 || error.status === 404))) {
      say(words(error));
      if (isInDoubt(error)) void readAgain();
      return false;
    }
    const now = await readAgain();
    if (!now) {
      say(now === null ? "Someone else has deleted this meanwhile." : words(error));
      return false;
    }
    const next = merged(before, mine, now.fields);
    // `was`: the page may have the older one for a moment yet, and that mustn't come back over this.
    setKnown({ ...now, was: etag });
    setMine(next.mine);
    const isOwn = isMaybeOwn(error);
    if (isOwn && isForm && changes !== null && changesOf(now.fields, mine) === null) {
      tell({ kind: "done", text: hadArrived });
      return true;
    }
    if (isOwn) {
      const over =
        next.clashes.length > 0
          ? " Yours still stands here, and saved again it takes the place of what is stored."
          : "";
      say(`${maybeOwnText()}${over}`);
      return false;
    }
    say(
      next.clashes.length > 0
        ? "Someone else changed the same thing just now. Yours still stands here; saving again puts it in place of theirs."
        : "Someone else changed this just now. What you typed still stands here beside it; save it again.",
    );
    return false;
  };
  const sending = async (run: () => Promise<AnySaved | null>, isForm: boolean) => {
    setSaving(true);
    say("");
    try {
      return await settle(await run(), isForm);
    } finally {
      setSaving(false);
    }
  };
  const isRight = (): boolean => {
    const wrong = Object.fromEntries(Object.entries(typed).filter(([, fault]) => fault));
    const found = { ...check(mine, before), ...wrong } as Faults<F>;
    setTold(found);
    // Also a field whose fault nobody has told this form.
    const unread = fields.refuse();
    if (!unread && !Object.values(found).some(Boolean)) return true;
    say(unread ?? fixFirst);
    return false;
  };
  return {
    before,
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
      if (isSaving || !isRight()) return false;
      if (!isNew && !changes) return true;
      return await sending(() => send(mine, changes ?? {}, etag), true);
    },
    sendWith: async (run, { isAnyway = false } = {}) => {
      if (isSaving || (!isAnyway && !isRight())) return false;
      return await sending(() => run(changes ?? {}, etag), false);
    },
  };
}
