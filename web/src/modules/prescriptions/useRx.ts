// SPDX-License-Identifier: AGPL-3.0-or-later
// One prescription: what is stored, what is typed over it, and its saves. What a colleague changes shows by itself, except where one has typed
// something; that stays, and it is said.
import { useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useBegun } from "../../app/begun";
import { useApi } from "../../app/data";
import { isCancelled } from "../../app/questions";
import { isInDoubt, type Saved, useSave } from "../../app/saving";
import type { Day } from "../../ui/dates";
import { bodyOf, fieldNames, fieldsOf, type RxFields, type RxPat, type Window } from "./rx";
import { type Seen, useAskedThere } from "./useAskedThere";
import { useReadAgain } from "./useReadAgain";
import { wordsFor } from "./words";

/** Each thing that somebody has changed, with what was stored then. */
type Typed = { [Field in keyof RxFields]?: { value: RxFields[Field]; over: RxFields[Field] } };
const keys = Object.keys(fieldNames) as (keyof RxFields)[];

export interface Rx {
  /** As it is stored. Nothing for one that isn't yet. */
  rx: RxPat | undefined;
  window: Window;
  mine: RxFields;
  isUnsaved: boolean;
  /** What a colleague has changed meanwhile while one typed something else there. */
  clashes: readonly string[];
  set: (change: Partial<RxFields>) => void;
  /** What is stored now, or why it isn't saved. */
  /** `seen`: for a server that asks about allergies itself. `trouble` is empty when somebody decided against it: then there is nothing to say. */
  save: (RxDefNum: number | null, seen: Seen | null) => Promise<{ rx: RxPat; isNew: boolean } | { trouble: string }>;
  remove: () => Promise<{ trouble: string } | null>;
  isSaving: boolean;
}

/** The window of one that is there, or of a new one for a patient. */
export function useWindow(inputs: { RxNum: number } | { PatNum: number }, isOn: boolean) {
  const isNew = !("RxNum" in inputs);
  const PatNum = isNew ? inputs.PatNum : 0;
  const RxNum = isNew ? 0 : inputs.RxNum;
  const added = useApi("getNewRxPatEdit", { Query: { PatNum } }, { isOn: isOn && isNew });
  const there = useApi("getRxPatEdit", { Path: { RxNum } }, { isOn: isOn && !isNew });
  return isNew ? added : there;
}

/** `first`: what a new one begins with. */
export function useRx(shown: Window, first: Partial<RxFields>, today: Day): Rx {
  /** One that was new here, as it came back from its first save. */
  const [created, setCreated] = useState<{ rx: RxPat; etag: string | null } | null>(null);
  const number = shown.RxPat?.RxNum ?? created?.rx.RxNum;
  const later = useApi("getRxPatEdit", { Path: { RxNum: number ?? 0 } }, { isOn: number !== undefined });
  const window = later.data?.data ?? shown;
  const rx = window.RxPat ?? created?.rx;
  const etag = window.RowETag ?? created?.etag;

  const stored = useMemo<RxFields>(
    () => ({ ...fieldsOf(rx ?? { RxDate: today, ClinicNum: window.PatientClinicNum }), ...(!rx && first) }),
    [rx, first, today, window.PatientClinicNum],
  );
  const [typed, setTyped] = useState<Typed>({});
  const changed = keys.filter((field) => field in typed && typed[field]?.value !== stored[field]);
  const own = Object.fromEntries(changed.map((field) => [field, typed[field]?.value])) as Partial<RxFields>;
  const mine = { ...stored, ...own };
  // Each save goes with the version one began with: a colleague's dose isn't written over unseen.
  const began = useBegun(changed.length > 0, { etag, stored });

  const creating = useSave("createRxPat", { record: "the prescription" });
  const updating = useSave("updateRxPat");
  const deleting = useSave("deleteRxPat");
  const RxNum = number ?? 0;
  const readAgain = useReadAgain();
  const asking = useAskedThere();
  /** After a refusal: as it is now, beside what is typed. */
  const wordsAfter = async (saved: Extract<Saved<keyof Operations>, { ok: false }>): Promise<string> => {
    const { error } = saved;
    began.refused(error);
    const isOld = error instanceof ApiError && (error.status === 412 || error.status === 404);
    if (number === undefined || !(isOld || isInDoubt(error))) return wordsFor(error);
    const now = await later.refetch();
    if ((now.error as { status?: number } | null)?.status === 404) return "Someone else has deleted this meanwhile.";
    return isOld && !now.error
      ? "Someone else changed this just now. What you typed still stands here beside it; save it again."
      : wordsFor(error);
  };

  return {
    rx,
    window,
    mine,
    isUnsaved: changed.length > 0,
    clashes: rx
      ? changed
          .filter((field) => typed[field]?.over !== stored[field])
          .map((field) => {
            const now = stored[field];
            return typeof now === "string"
              ? `${fieldNames[field]} (stored now: ${now || "nothing"})`
              : fieldNames[field];
          })
      : [],
    set: (change) =>
      setTyped((before) => ({
        ...before,
        ...Object.fromEntries(
          Object.entries(change).map(([name, value]) => {
            const field = name as keyof RxFields;
            const over = changed.includes(field) ? before[field]?.over : stored[field];
            return [field, { value, over }];
          }),
        ),
      })),
    save: async (RxDefNum, seen) => {
      if (!rx) {
        const Body = { ...bodyOf(mine), PatNum: window.PatNum, ProvNum: mine.ProvNum, ...(RxDefNum && { RxDefNum }) };
        const saved = await asking<"createRxPat">(seen, (more) => creating.save({ Body: { ...Body, ...more } }));
        if (!saved.ok) {
          if (isCancelled(saved.error)) return { trouble: "" };
          // Nobody knows whether it is there: the list shows it.
          if (isInDoubt(saved.error)) readAgain();
          return { trouble: wordsFor(saved.error) };
        }
        setCreated({ rx: saved.data, etag: saved.etag });
        readAgain();
        return { rx: saved.data, isNew: true };
      }
      if (changed.length === 0) return { rx, isNew: false };
      const saved = await asking<"updateRxPat">(seen, (more) =>
        updating.save({ Path: { RxNum }, Body: { ...bodyOf(own), ...more } }, { etag: began.from.etag }),
      );
      if (!saved.ok) return { trouble: isCancelled(saved.error) ? "" : await wordsAfter(saved) };
      readAgain();
      return { rx: saved.data, isNew: false };
    },
    remove: async () => {
      const saved = await deleting.save({ Path: { RxNum } }, { etag });
      if (!saved.ok) return { trouble: await wordsAfter(saved) };
      readAgain();
      return null;
    },
    isSaving: creating.isSaving || updating.isSaving || deleting.isSaving,
  };
}
