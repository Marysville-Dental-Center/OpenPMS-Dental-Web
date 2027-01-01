// SPDX-License-Identifier: AGPL-3.0-or-later
// One lab order with its results: what is stored, what is typed over it, and its save. Every result goes along by its number, as one that is
// left out is deleted.
import { useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { isInDoubt, useSave } from "../../app/saving";
import { isSameVersion } from "../../app/version";
import type { Order, OrderWhole, Result } from "./results";
import { wordsFor } from "./words";

type Body = Operations["saveEhrLab"]["Body"];

/** What is typed over a result, and the notes that were added to it. */
export interface ResultEdit {
  changes: Partial<Result>;
  notes: readonly string[];
}
export interface Edits {
  order: Partial<Order>;
  notes: readonly string[];
  /** By the numbers of the results. */
  results: ReadonlyMap<number, ResultEdit>;
  added: readonly ResultEdit[];
  deleted: ReadonlySet<number>;
}
const nothing: Edits = { order: {}, notes: [], results: new Map(), added: [], deleted: new Set() };

const newNotes = (notes: readonly string[]) => notes.map((Comments) => ({ Comments }));

/** `undefined` in the place of the stored one: a new order. */
export function bodyOf(
  stored: OrderWhole | undefined,
  { order, notes, results, added, deleted }: Edits,
  { PatNum, isAuto }: { PatNum: number; isAuto: boolean },
): Body {
  const rows = (stored?.Results ?? []).filter((one) => !deleted.has(one.EhrLabResultNum ?? 0));
  return {
    ...(stored?.EhrLabNum
      ? { EhrLabNum: stored.EhrLabNum }
      : { PatNum, IsNewOrder: true, ...(isAuto && { AutoOrderNumber: true }) }),
    ...order,
    Notes: [...(stored?.Notes ?? []).map(({ EhrLabNoteNum = 0 }) => ({ EhrLabNoteNum })), ...newNotes(notes)],
    Results: [
      ...rows.map(({ EhrLabResultNum = 0, Notes = [] }) => {
        const edit = results.get(EhrLabResultNum);
        return {
          ...edit?.changes,
          EhrLabResultNum,
          Notes: [...Notes.map(({ EhrLabNoteNum = 0 }) => ({ EhrLabNoteNum })), ...newNotes(edit?.notes ?? [])],
        };
      }),
      ...added.map((edit) => ({ ...edit.changes, Notes: newNotes(edit.notes) })),
    ],
    CopyTos: (stored?.CopyTos ?? []).map(({ EhrLabResultsCopyToNum = 0 }) => ({ EhrLabResultsCopyToNum })),
    ClinicalInfos: (stored?.ClinicalInfos ?? []).map(({ EhrLabClinicalInfoNum = 0 }) => ({ EhrLabClinicalInfoNum })),
    Specimens: (stored?.Specimens ?? []).map(({ EhrLabSpecimenNum = 0, Conditions = [], RejectReasons = [] }) => ({
      EhrLabSpecimenNum,
      Conditions: Conditions.map(({ EhrLabSpecimenConditionNum = 0 }) => ({ EhrLabSpecimenConditionNum })),
      RejectReasons: RejectReasons.map(({ EhrLabSpecimenRejectReasonNum = 0 }) => ({ EhrLabSpecimenRejectReasonNum })),
    })),
  };
}

export function useOrder(PatNum: number, EhrLabNum: number | null) {
  const answer = useApi(
    "getEhrLabWhole",
    { Path: { EhrLabNum: EhrLabNum ?? 0 } },
    { isOn: EhrLabNum !== null, old: { types: ["ehrlab.*"], PatNum } },
  );
  const stored = answer.data?.data;
  const etag = answer.data?.etag;
  const [edits, setEdits] = useState<Edits>(nothing);
  const isUnsaved = edits !== nothing;
  /** The version over which one began to type. */
  const began = useRef<string | null | undefined>(undefined);
  /** The version of which somebody knows that it isn't the one over which they typed. */
  const told = useRef<string | null | undefined>(undefined);
  const saving = useSave("saveEhrLab");
  const deleting = useSave("deleteEhrLab");

  const wordsAfter = async (error: unknown): Promise<string> => {
    const isRefused = error instanceof ApiError && (error.status === 412 || error.status === 404);
    if (EhrLabNum === null || !(isRefused || isInDoubt(error))) return wordsFor(error);
    const now = await answer.refetch();
    if ((now.error as { status?: number } | null)?.status === 404) return "Someone else has deleted this meanwhile.";
    if (!isRefused) return wordsFor(error);
    told.current = now.data?.etag;
    return "Someone else changed this just now. What you typed still stands here over theirs; look at it and save it again.";
  };
  const isOld = isUnsaved && EhrLabNum !== null && !isSameVersion(began.current, etag);
  return {
    answer,
    stored,
    edits,
    isUnsaved,
    /** A colleague has changed it since one began to type. */
    isOld,
    change: (next: Partial<Edits>) => {
      if (!isUnsaved) began.current = etag;
      setEdits((before) => ({ ...before, ...next }));
    },
    save: async (isAuto: boolean): Promise<string | null> => {
      if (EhrLabNum !== null && !isUnsaved) return null;
      // Theirs was read meanwhile, so the newest version alone would let mine through.
      if (isOld && !isSameVersion(told.current, etag)) {
        told.current = etag;
        return "Not saved yet: someone else has changed this order meanwhile. What you typed stands here over theirs; look at it and save it again.";
      }
      const saved = await saving.save({ Body: bodyOf(stored, edits, { PatNum, isAuto }) }, { etag });
      if (!saved.ok) return wordsAfter(saved.error);
      // The change is told before the answer: its read is joined, so that there is one.
      if (EhrLabNum !== null) void answer.refetch({ cancelRefetch: false });
      return null;
    },
    remove: async (): Promise<string | null> => {
      const saved = await deleting.save({ Path: { EhrLabNum: EhrLabNum ?? 0 } }, { etag });
      return saved.ok ? null : wordsAfter(saved.error);
    },
    isSaving: saving.isSaving || deleting.isSaving,
  };
}
