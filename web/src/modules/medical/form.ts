// SPDX-License-Identifier: AGPL-3.0-or-later
// A record in the panel: what it was, what somebody has typed, and what becomes of a save. Nothing of a colleague's is written over unseen.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { isInDoubt } from "../../app/saving";
import { shortDate } from "../../ui/dates";
import type { History } from "./history";
import type { AnySaved } from "./saves";

const keysOf = <F extends object>(fields: F) => Object.keys(fields) as (keyof F)[];

/** Only what is different from before; `null`: nothing is. */
export function changesOf<F extends object>(before: F, mine: F): Partial<F> | null {
  const changed = keysOf(mine).filter((field) => mine[field] !== before[field]);
  return changed.length > 0 ? (Object.fromEntries(changed.map((field) => [field, mine[field]])) as Partial<F>) : null;
}

/** Somebody else was faster. What they changed and I didn't is taken over; `clashes` is what both have changed, where mine stays. */
export function merged<F extends object>(before: F, mine: F, theirs: F): { mine: F; clashes: (keyof F)[] } {
  const own = changesOf(before, mine) ?? {};
  const clashes = keysOf(mine).filter(
    (field) => field in own && theirs[field] !== before[field] && theirs[field] !== mine[field],
  );
  return { mine: { ...theirs, ...own }, clashes };
}

export const codeOfRefusal = (error: unknown): string => (error instanceof ApiError ? error.code : "");

/** What the API says, where it knows more than the words that hold everywhere. */
export function refusalWords(error: unknown): string {
  const { title, text } = troubleOf(error);
  const exams = error instanceof ApiError ? error.problem.PregnancyExams : undefined;
  if (exams)
    return `This problem is attached to ${exams.Count} vital sign exams as a pregnancy diagnosis, with dates including ${exams.Dates.map((day) => shortDate(day)).join(", ")}. It has to cover them, and it can't be deleted.`;
  return [title, text].filter(Boolean).join(". ").replace(/\.\. /, ". ");
}

export interface Stored<F> {
  fields: F;
  etag: string | undefined;
}
export type Faults<F> = { [Field in keyof F]?: string | null };

export interface Form<F> {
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

export function useForm<F extends object>({
  stored,
  isNew,
  check,
  send,
  readAgain,
  pick,
}: {
  /** What the form begins with. It is looked at only once: what comes later doesn't change what somebody types. */
  stored: Stored<F>;
  isNew: boolean;
  /** Said at the fields when somebody saves. The API checks again. */
  check: (mine: F, before: F) => Faults<F>;
  /** `null`: somebody went back to the form without saving, as after a question. */
  send: (mine: F, changes: Partial<F>, etag: string | undefined) => Promise<AnySaved | null>;
  readAgain: () => Promise<History | undefined>;
  /** The same record as it is now; nothing when it is gone. */
  pick: (history: History) => Stored<F> | undefined;
}): Form<F> {
  const [{ fields: before, etag }, setStored] = useState(stored);
  const [mine, setMine] = useState(before);
  const [typed, setTyped] = useState<Faults<F>>({});
  const [told, setTold] = useState<Faults<F>>({});
  const [trouble, say] = useState("");
  const [isSaving, setSaving] = useState(false);
  const changes = changesOf(before, mine);
  const isUnsaved = changes !== null || Object.values(typed).some(Boolean);
  useUnsaved(isUnsaved);

  const settle = async (saved: AnySaved | null): Promise<boolean> => {
    if (saved === null) return false;
    if (saved.ok) {
      // So that nobody is asked whether to leave it.
      setStored({ fields: mine, etag: saved.etag ?? undefined });
      return true;
    }
    const isAltered = saved.error instanceof ApiError && (saved.error.status === 412 || saved.error.status === 404);
    if (!isAltered) {
      say(refusalWords(saved.error));
      if (isInDoubt(saved.error)) void readAgain();
      return false;
    }
    const history = await readAgain();
    const now = history && pick(history);
    if (!now) {
      say(history ? "Someone else has deleted this meanwhile." : refusalWords(saved.error));
      return false;
    }
    const next = merged(before, mine, now.fields);
    setStored(now);
    setMine(next.mine);
    say(
      next.clashes.length > 0
        ? "Someone else changed the same thing just now. Yours still stands here; saving again puts it in place of theirs."
        : "Someone else changed this just now. What you typed still stands here beside it; save it again.",
    );
    return false;
  };
  const sending = async (run: () => Promise<AnySaved | null>) => {
    setSaving(true);
    say("");
    try {
      return await settle(await run());
    } finally {
      setSaving(false);
    }
  };
  const isRight = () => {
    const found = { ...check(mine, before), ...Object.fromEntries(Object.entries(typed).filter(([, fault]) => fault)) };
    setTold(found as Faults<F>);
    if (!Object.values(found).some(Boolean)) return true;
    say("Please fix data entry errors first.");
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
      return await sending(() => send(mine, changes ?? {}, etag));
    },
    sendWith: async (run, { isAnyway = false } = {}) => {
      if (isSaving || (!isAnyway && !isRight())) return false;
      return await sending(() => run(changes ?? {}, etag));
    },
  };
}
