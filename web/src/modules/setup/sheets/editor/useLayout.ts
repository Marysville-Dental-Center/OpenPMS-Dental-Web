// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout that is read, worked on and saved. What a colleague saves meanwhile is put together with one's own; nothing is written over unseen.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../../api/client";
import { useApi } from "../../../../app/data";
import { useUnsaved } from "../../../../app/panel";
import { isInDoubt, useSave } from "../../../../app/saving";
import { recordOf } from "../../../../app/version";
import { faultText, useListsAgain } from "../../asking";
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
  step,
  stepsTogether,
  undone,
  type Whole,
  withTheirs,
} from "./draft";
import { type Faults, type FieldFault, faultsOf, fieldFaults as faultsOfFields } from "./rules";

interface Work {
  base: Whole;
  etag: string | null;
  steps: Steps;
  clashes: readonly Clash[];
}

export interface LayoutWork {
  base: Whole;
  draft: Draft;
  faults: Faults;
  /** Of single fields: what is new or has changed. */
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
  /** `prepare`: what is put right of itself, once nothing is wrong. `without`: the keys of what is taken out before, as a step of its own, so that Undo brings it back. */
  save: (without?: readonly string[], prepare?: (draft: Draft) => Draft) => Promise<boolean>;
  /** After somebody else has deleted it: its number, once it is there again. */
  makeAnew: () => Promise<number | null>;
}

const putTogether =
  "Someone else has saved this layout meanwhile. What you both changed stands here now. Look at it, and save it again.";

const meet = (seen: Set<string>, etag: string | null): void => {
  if (etag) seen.add(recordOf(etag));
};
export function useLayout(SheetDefNum: number): { work: LayoutWork | null; error: unknown; retry: () => void } {
  const Path = { SheetDefNum };
  const answer = useApi("getSheetDefWhole", { Path }, { old: { types: ["sheetdef.*"] } });
  const saving = useSave("saveSheetDef");
  const again = useListsAgain();
  const [work, setWork] = useState<Work | null>(null);
  const [trouble, say] = useState("");
  const [hasTried, setTried] = useState(false);
  const [isGone, setGone] = useState(false);
  const [isBusy, setBusy] = useState(false);
  /** A save whose answer was lost. Whether it was done only the same save can tell, sent once more: so it goes first, whatever was typed since. */
  const [waiting, setWaiting] = useState<{ Body: Body; draft: Draft; base: Whole; etag: string | null } | null>(null);
  /** Versions that were here before, each by the part that is the record's own: when one of them comes late, it is no news. */
  const seen = useRef(new Set<string>());

  const begin = useCallback((base: Whole, etag: string | null) => {
    meet(seen.current, etag);
    setWork({ base, etag, steps: beginning(draftOf(base)), clashes: [] });
  }, []);
  const stored = answer.data;
  const isUnsaved = work !== null && hasChanges(work.base, work.steps.now);
  // The server can write the version of one and the same layout in two ways, after a save and after a read. So what counts is what came.
  const isOther =
    stored !== undefined &&
    !(stored.etag && seen.current.has(recordOf(stored.etag))) &&
    (work === null || hasChanges(work.base, draftOf(stored.data)));
  const mayAdopt = !isUnsaved && !isBusy;
  useEffect(() => {
    if (stored && isOther && mayAdopt) begin(stored.data, stored.etag);
  }, [stored, isOther, mayAdopt, begin]);
  useUnsaved(isUnsaved);

  if (!work) return { work: null, error: answer.error, retry: () => void answer.refetch() };
  const { base, etag, steps, clashes } = work;
  const draft = steps.now;
  const faults = faultsOf(draft, base);
  const fieldFaults = faultsOfFields(draft, base);

  const change: LayoutWork["change"] = (to, how = {}) => {
    say("");
    setWork((now) => now && { ...now, steps: step(now.steps, to(now.steps.now), how) });
  };
  const turn = (to: (steps: Steps) => Steps) => () => {
    say("");
    setWork((now) => now && { ...now, steps: to(now.steps) });
  };

  const join = (theirs: Whole, version: string | null) => {
    meet(seen.current, version);
    setWork((now) => {
      if (!now) return now;
      const both = stepsTogether(now.base, now.steps, theirs);
      return { base: theirs, etag: version, steps: both.steps, clashes: both.clashes };
    });
    say(putTogether);
  };
  const takeIn = async () => {
    try {
      const { data, etag: version } = await read("getSheetDefWhole", { Path });
      join(data, version);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setGone(true);
      else say(faultText(error));
    }
  };

  const save = async (
    without: readonly string[] = [],
    prepare: (draft: Draft) => Draft = (one) => one,
  ): Promise<boolean> => {
    const gone = new Set(without);
    const chosen =
      gone.size === 0
        ? steps
        : step(steps, { def: draft.def, items: draft.items.filter(({ key }) => !gone.has(key)) }, { deletes: without });
    setTried(true);
    // What is taken out can hold nothing up.
    if (Object.values(faultsOf(chosen.now, base)).some(Boolean) || faultsOfFields(chosen.now, base).length > 0) {
      say("Please fix data entry errors first.");
      return false;
    }
    if (clashes.length > 0) {
      say("Choose first what stays of what you both changed.");
      return false;
    }
    const ready: Steps = { ...chosen, now: prepare(chosen.now) };
    const lost = lostIn(base, ready);
    if (lost > 0) {
      say(
        `Not saved: ${lost === 1 ? "1 field" : `${lost} fields`} of this layout would be lost that nobody has taken away. Undo the last steps, or open it anew.`,
      );
      return false;
    }
    if (ready.now !== steps.now) setWork((now) => now && { ...now, steps: ready });
    setBusy(true);
    say("");
    const isDone = await send(waiting ?? { Body: bodyOf(base, ready.now), draft: ready.now, base, etag }, ready);
    setBusy(false);
    return isDone;
  };

  /** `mine`: the steps as they are when it goes. */
  const send = async (one: NonNullable<typeof waiting>, mine: Steps): Promise<boolean> => {
    const saved = await saving.save({ Body: one.Body }, { etag: one.etag });
    if (saved.ok) {
      setWaiting(null);
      // What the next read brings is no news then.
      meet(seen.current, saved.etag);
      const after = afterSave(mine, one.draft, one.base, saved.data);
      setWork(
        (now) =>
          now && {
            base: saved.data,
            etag: saved.etag,
            steps: afterSave(now.steps, one.draft, one.base, saved.data),
            clashes: [],
          },
      );
      setTried(false);
      again("SheetDefs", "SheetFieldDefs");
      void answer.refetch();
      // Of a save that had waited: what was typed since goes now.
      if (one !== waiting || !hasChanges(saved.data, after.now)) return true;
      const next = { Body: bodyOf(saved.data, after.now), draft: after.now, base: saved.data, etag: saved.etag };
      return send(next, after);
    }
    const status = saved.error instanceof ApiError ? saved.error.status : 0;
    // A later no can be for that try alone, as when the sign-in has ended: it says nothing of the first one.
    if (isInDoubt(saved.error) || (one === waiting && ![404, 409, 412, 422].includes(status))) {
      setWaiting(one);
      say(faultText(saved.error));
      return false;
    }
    setWaiting(null);
    if (status === 412) await takeIn();
    else if (status === 404) setGone(true);
    else say(faultText(saved.error));
    return false;
  };

  const makeAnew = async (): Promise<number | null> => {
    setBusy(true);
    const saved = await saving.save({ Body: bodyOf(null, draft) });
    setBusy(false);
    if (!saved.ok) {
      say(faultText(saved.error));
      return null;
    }
    again("SheetDefs", "SheetFieldDefs");
    // Nothing of it waits any more.
    begin(saved.data, saved.etag);
    return saved.data.SheetDef.SheetDefNum ?? null;
  };

  return {
    error: null,
    retry: () => void answer.refetch(),
    work: {
      base,
      draft,
      // Before somebody has tried to save, only what comes of a change that one sees.
      faults: hasTried || isUnsaved ? faults : {},
      fieldFaults: hasTried ? fieldFaults : [],
      clashes,
      isUnsaved,
      isSaving: isBusy,
      isOld: isOther && isUnsaved && !isBusy && !waiting,
      isGone,
      trouble,
      canUndo: steps.past.length > 0,
      canRedo: steps.future.length > 0,
      change,
      undo: turn(undone),
      redo: turn(redone),
      settle: (clash, isMine) =>
        setWork(
          (now) =>
            now && {
              ...now,
              steps: isMine ? now.steps : withTheirs(now.steps, clash),
              clashes: now.clashes.filter(({ id }) => id !== clash.id),
            },
        ),
      takeIn,
      save,
      makeAnew,
    },
  };
}
