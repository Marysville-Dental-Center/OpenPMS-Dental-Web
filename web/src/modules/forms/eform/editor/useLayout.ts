// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout that is read, worked on and saved. What a colleague saves meanwhile is put together with one's own; nothing is written over unseen.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../../api/client";
import { useApi } from "../../../../app/data";
import { wordsFor } from "../../../../app/form";
import { useUnsaved } from "../../../../app/panel";
import { isInDoubt, useSave } from "../../../../app/saving";
import { recordOf } from "../../../../app/version";
import {
  afterSave,
  type Body,
  beginning,
  bodyOf,
  type Clash,
  type Draft,
  draftOf,
  isUnsaved as hasChanges,
  lostIn,
  redone,
  type Steps,
  settled,
  step,
  stepsTogether,
  undone,
  type Whole,
  wholeOf,
} from "./draft";
import { type Faults, type FieldFault, faultsOf, fieldFaults as faultsOfFields } from "./faults";

interface Work {
  base: Whole;
  etag: string | null;
  steps: Steps;
  clashes: readonly Clash[];
}
/** A save whose answer was lost, with all that belongs to it. */
interface Sent {
  Body: Body;
  draft: Draft;
  base: Whole;
  etag: string | null;
}

export interface LayoutWork {
  base: Whole;
  draft: Draft;
  faults: Faults;
  fieldFaults: readonly FieldFault[];
  clashes: readonly Clash[];
  isUnsaved: boolean;
  isSaving: boolean;
  /** Somebody else has saved it since it was read. */
  isOld: boolean;
  isGone: boolean;
  trouble: string;
  canUndo: boolean;
  canRedo: boolean;
  /** `typing`: what belongs to the same step as before. */
  change: (to: (now: Draft) => Draft, how?: { typing?: string; deletes?: readonly string[] }) => void;
  undo: () => void;
  redo: () => void;
  settle: (clash: Clash, isMine: boolean) => void;
  takeIn: () => Promise<void>;
  save: () => Promise<boolean>;
  /** After somebody else has deleted it: its number, once it is there again. */
  makeAnew: () => Promise<number | null>;
}

const putTogether =
  "Someone else has saved this eForm meanwhile. What you both changed stands here now. Look at it, and save it again.";

export function useLayout(EFormDefNum: number): { work: LayoutWork | null; error: unknown; retry: () => void } {
  const Path = { EFormDefNum };
  const answer = useApi("getEFormDefWhole", { Path }, { old: { types: ["eformdef.*", "eformfielddef.*"] } });
  const saving = useSave("saveEFormDef");
  const [work, setWork] = useState<Work | null>(null);
  const [trouble, say] = useState("");
  const [hasTried, setTried] = useState(false);
  const [isGone, setGone] = useState(false);
  const [isBusy, setBusy] = useState(false);
  /** Whether it was done only the same save can tell, sent once more: so it goes first, whatever was typed since. */
  const [waiting, setWaiting] = useState<Sent | null>(null);
  /** Versions of the layout that were here before: when one of them comes late, it is no news. */
  const versions = useRef(new Set<string>());
  const seen = {
    add: (etag: string | null) => void (etag && versions.current.add(recordOf(etag))),
    has: (etag: string | null) => etag !== null && versions.current.has(recordOf(etag)),
  };

  const begin = useCallback((base: Whole, etag: string | null) => {
    if (etag) versions.current.add(recordOf(etag));
    setWork({ base, etag, steps: beginning(draftOf(base)), clashes: [] });
  }, []);
  const stored = answer.data;
  const isUnsaved = work !== null && hasChanges(work.base, work.steps.now);
  const isOther = stored !== undefined && !seen.has(stored.etag);
  const mayAdopt = !isUnsaved && !isBusy;
  useEffect(() => {
    if (stored && isOther && mayAdopt) begin(wholeOf(stored.data), stored.etag);
  }, [stored, isOther, mayAdopt, begin]);
  useUnsaved(isUnsaved);

  if (!work) return { work: null, error: answer.error, retry: () => void answer.refetch() };
  const { base, etag, steps, clashes } = work;
  const draft = steps.now;
  const faults = faultsOf(draft, base);
  const fieldFaults = faultsOfFields(draft, base);

  const turn = (to: (steps: Steps) => Steps) => () => {
    say("");
    setWork((now) => now && { ...now, steps: to(now.steps) });
  };
  const takeIn = async () => {
    try {
      const { data, etag: version } = await read("getEFormDefWhole", { Path });
      const theirs = wholeOf(data);
      seen.add(version);
      setWork((now) => {
        if (!now) return now;
        const both = stepsTogether(now.base, now.steps, theirs);
        return { base: theirs, etag: version, steps: both.steps, clashes: both.clashes };
      });
      say(putTogether);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setGone(true);
      else say(wordsFor(error));
    }
  };

  /** `mine`: the steps as they are when it goes. */
  const send = async (one: Sent, mine: Steps): Promise<boolean> => {
    const saved = await saving.save({ Body: one.Body }, { etag: one.etag });
    if (saved.ok) {
      const now = wholeOf(saved.data);
      setWaiting(null);
      // What the next read brings is no news then.
      seen.add(saved.etag);
      setWork(
        (was) => was && { base: now, etag: saved.etag, steps: afterSave(was.steps, one.draft, now), clashes: [] },
      );
      setTried(false);
      void answer.refetch();
      // Of a save that had waited: what was typed since goes now.
      const after = afterSave(mine, one.draft, now);
      if (one !== waiting || !hasChanges(now, after.now)) return true;
      return send({ Body: bodyOf(now, after.now), draft: after.now, base: now, etag: saved.etag }, after);
    }
    const status = saved.error instanceof ApiError ? saved.error.status : 0;
    // A later no can be for that try alone, as when the sign-in has ended: it says nothing of the first one.
    if (isInDoubt(saved.error) || (one === waiting && ![404, 409, 412, 422].includes(status))) {
      setWaiting(one);
      say(wordsFor(saved.error));
      return false;
    }
    setWaiting(null);
    if (status === 412) await takeIn();
    else if (status === 404) setGone(true);
    else say(wordsFor(saved.error));
    return false;
  };
  const save = async (): Promise<boolean> => {
    setTried(true);
    if (Object.values(faults).some(Boolean) || fieldFaults.length > 0) {
      say("Please fix data entry errors first.");
      return false;
    }
    if (clashes.length > 0) {
      say("Choose first what stays of what you both changed.");
      return false;
    }
    const lost = lostIn(base, steps);
    if (lost > 0) {
      say(
        `Not saved: ${lost === 1 ? "1 field" : `${lost} fields`} of this layout would be lost that nobody has taken away. Undo the last steps, or open it anew.`,
      );
      return false;
    }
    setBusy(true);
    say("");
    const isDone = await send(waiting ?? { Body: bodyOf(base, draft), draft, base, etag }, steps);
    setBusy(false);
    return isDone;
  };
  const makeAnew = async (): Promise<number | null> => {
    setBusy(true);
    const saved = await saving.save({ Body: bodyOf(null, draft) });
    setBusy(false);
    if (!saved.ok) {
      say(wordsFor(saved.error));
      return null;
    }
    // Nothing of it waits any more.
    begin(wholeOf(saved.data), saved.etag);
    return saved.data.EFormDef.EFormDefNum ?? null;
  };

  return {
    error: null,
    retry: () => void answer.refetch(),
    work: {
      base,
      draft,
      faults,
      fieldFaults: hasTried ? fieldFaults : [],
      clashes,
      isUnsaved,
      isSaving: isBusy,
      isOld: isOther && isUnsaved && !isBusy && !waiting,
      isGone,
      trouble,
      canUndo: steps.past.length > 0,
      canRedo: steps.future.length > 0,
      change: (to, how = {}) => turn((now) => step(now, to(now.now), how))(),
      undo: turn(undone),
      redo: turn(redone),
      settle: (clash, isMine) =>
        setWork(
          (now) =>
            now && {
              ...now,
              steps: settled(now.steps, clash, isMine),
              clashes: now.clashes.filter(({ id }) => id !== clash.id),
            },
        ),
      takeIn,
      save,
      makeAnew,
    },
  };
}
