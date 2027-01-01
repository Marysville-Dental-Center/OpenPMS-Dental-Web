// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of one appointment, and its one save with everything that goes with it. The API asks what has to be asked before it writes anything.
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { ApiError, ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useTimeAt } from "../../../app/clock";
import { type Form, useForm, wordsFor } from "../../../app/form";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { blockedText } from "../../../ui/Button";
import type { Day } from "../../../ui/dates";
import { minutesOf } from "../book/answers";
import { stepOf } from "../book/Book";
import { screensOf } from "../saved";
import {
  bodyOf,
  type Draft,
  draftOf,
  type EditLists,
  faultsOf,
  numbersIn,
  patternAfter,
  plansOf,
  type Spot,
  type Window,
  withOwn,
} from "./draft";

export type Placed = Operations["saveAppointmentEdit"]["Answer"];

export interface Editing {
  window: Window;
  lists: EditLists;
  /** Of a new one: where it begins, and its first values. */
  fresh?: { spot: Spot | null; draft: Draft } | undefined;
  onSaved: (placed: Placed, draft: Draft, before: Draft) => void;
}
export interface Edit {
  form: Form<Draft>;
  PatNum: number;
  /** 0: it isn't stored yet. */
  AptNum: number;
  step: number;
  day: Day | null;
  start: number | null;
  mayResize: boolean;
  /** Why the status of confirming can't be changed. */
  confirming: string | undefined;
  /** Of a new one: where it will stand. */
  operatory: number | null;
  /** Changes what the length follows from, and the length with it. */
  setWith: (change: Partial<Draft>, procedures?: Window["Procedures"], isForced?: boolean) => void;
}

export function useEdit({ window, lists, fresh, onSaved }: Editing): Edit {
  const memory = useQueryClient();
  const timeAt = useTimeAt();
  const saveAsking = useSaveAsking();
  const { may, missing } = useRights();
  const { save } = useSave("saveAppointmentEdit");
  const stored = window.Appointment;
  const AptNum = stored?.AptNum ?? 0;
  const PatNum = window.Patient.PatNum;
  const isNew = fresh !== undefined;
  const step = stepOf(lists);
  const day = stored ? (stored.AptDateTime?.slice(0, 10) ?? null) : (fresh?.spot?.day ?? null);
  const hasPlace = stored ? stored.AptStatus !== "UnschedList" && stored.AptStatus !== "Planned" : day !== null;
  const start = hasPlace ? (stored ? minutesOf(stored.AptDateTime) : (fresh?.spot?.minutes ?? null)) : null;
  const there = new Set(window.Procedures.map((one) => one.ProcNum ?? 0));
  /** Every one that was ever here. One that isn't here yet was just added, and one that isn't here any more was deleted by somebody. */
  const known = useRef(there);
  known.current = new Set([...known.current, ...there]);
  /** After a refusal: theirs, with what one has ticked and taken off oneself. */
  const both = useRef<string | null>(null);
  const isBothChanged = useRef(false);
  const form = useForm<Draft>({
    stored: fresh
      ? { fields: fresh.draft, etag: undefined }
      : { fields: draftOf(stored ?? {}, window.Procedures), etag: stored?.ETag },
    isNew,
    check: (mine, before) => faultsOf(mine, before, start, lists.Prefs),
    words: (error) => (isCancelled(error) ? "Nothing was saved." : wordsFor(error)),
    send: async (mine, changes, etag) => {
      const at = (minutes: number) => timeAt(day ?? "", minutes);
      const Appointment = isNew
        ? {
            ...bodyOf(mine, at),
            PatNum,
            ...(fresh?.spot && { AptDateTime: at(fresh.spot.minutes), Op: fresh.spot.operatory }),
          }
        : bodyOf(changes, at);
      const Body = {
        ...(!isNew && { AptNum }),
        Appointment,
        ProcNums: [...numbersIn(mine.procedures)].filter((number) => there.has(number) || !known.current.has(number)),
        IsNew: isNew,
        ...(!isNew && plansOf(changes)),
        // A new one takes the room that there is.
        ...(isNew && fresh?.spot && { FitPlace: true }),
      };
      const { saved } = await saveAsking<"saveAppointmentEdit">((Answers) =>
        save({ Body: { ...Body, Answers } }, { ...(!isNew && { etag }), screens: screensOf(memory) }),
      );
      if (saved.ok) onSaved(saved.data, mine, isNew ? draftOf({}, []) : draftOf(stored ?? {}, window.Procedures));
      return saved;
    },
    readAgain: async () => {
      if (isNew) return undefined;
      try {
        const { data } = await read("getAppointmentEdit", { Path: { AptNum }, Query: { Parts: [] } });
        const now = data.Appointment;
        if (!now) return null;
        const theirs = draftOf(now, data.Procedures);
        const before = form.before.procedures;
        both.current = withOwn(before, form.mine.procedures, theirs.procedures);
        isBothChanged.current = form.mine.procedures !== before && theirs.procedures !== before;
        return { fields: theirs, etag: now.ETag };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const mayResize = isNew || may("AppointmentResize");
  const saveForm = async () => {
    both.current = null;
    const isSaved = await form.save();
    if (isSaved || both.current === null) return isSaved;
    form.set({ procedures: both.current });
    if (isBothChanged.current)
      form.say(
        "Someone else changed the procedures of this appointment just now. What each of you has ticked and taken off stands here together. Please look at it, and save it again.",
      );
    return false;
  };
  return {
    form: { ...form, save: saveForm },
    PatNum,
    AptNum,
    step,
    day,
    start,
    mayResize,
    confirming: blockedText(missing("ApptConfirmStatusEdit")),
    operatory: fresh?.spot?.operatory ?? null,
    setWith: (change, procedures = window.Procedures, isForced = false) => {
      const next = { ...form.mine, ...change };
      const Pattern = patternAfter(next, procedures, lists, step, { mayResize, isForced });
      form.set({ ...change, ...(Pattern !== null && { Pattern }) });
    },
  };
}
