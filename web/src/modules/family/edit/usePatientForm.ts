// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient while it is open: what is typed, and the way to the saved patient. Panel and page use the same.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { type Answer, ApiError, ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { date, ssn } from "../words";
import type { Address } from "./address";
import { type Draft, draftOf, type Field, keepShown } from "./draft";
import { runSave, type Tools } from "./flow";
import { type Form, troubleText } from "./form";
import { type EditLists, isOn, regionOf } from "./lists";
import { checkRelationship, ofPatient } from "./relationships";
import { aboutOf, requiredFields } from "./required";
import { clinicBillingType, labelsOf, locksOf, saveLock } from "./sections";
import { missingQuestion } from "./steps";

type Window = Schemas["PatientEditWindow"];
export type Opened = Answer<Window>;

/** The Family page that is on the screen: the save's answer brings it along. */
export function useFamilyScreen(): () => readonly Screen[] {
  const memory = useQueryClient();
  return () =>
    memory
      .getQueryCache()
      .findAll({ queryKey: ["getFamilyModule"], type: "active" })
      .map(({ queryKey: [, inputs] }) => ({
        name: "getFamilyModule",
        inputs: inputs as Omit<Operations["getFamilyModule"], "Answer">,
      }));
}

const addressText = ({ Address, Address2, City, State, Zip }: Address): string =>
  [Address, Address2, `${City}, ${State} ${Zip}`].filter((one) => one.trim()).join("\n");

/** What was typed, on top of what a colleague has saved meanwhile; and the fields that both have changed. */
export function carry(before: Draft, now: Draft, fresh: Draft): { now: Draft; both: readonly Field[] } {
  const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
  const mine = (Object.keys(now) as Field[]).filter((field) => !isSame(before[field], now[field]));
  return {
    now: { ...fresh, ...Object.fromEntries(mine.map((field) => [field, now[field]])) },
    both: mine.filter((field) => !isSame(before[field], fresh[field]) && !isSame(now[field], fresh[field])),
  };
}

const isStale = (error: unknown): boolean => error instanceof ApiError && error.status === 412;

export function usePatientForm({
  first,
  lists,
  isNew,
  onSaved,
}: {
  /** The answer with which it opened. What colleagues change meanwhile doesn't touch what somebody types. */
  first: Opened;
  lists: EditLists;
  isNew: boolean;
  onSaved: (answer: Schemas["PatientEdit"], notes: readonly string[]) => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const choose = useChoose();
  const { missing } = useRights();
  const familyScreen = useFamilyScreen();
  const worksIn = useApi("getAuthMe", {}).data?.data.Device?.ClinicNum ?? 0;
  const [opened, setOpened] = useState(first);
  const [drafts, setDrafts] = useState(() => {
    const before = draftOf(first.data, lists, { isNew });
    return { before, now: before };
  });
  const [fault, setFault] = useState<{ field?: Field | undefined; title?: string; text: string } | null>(null);
  const [saysMissing, setSaysMissing] = useState(false);
  const [saysFaults, setSaysFaults] = useState(false);
  const [isRunning, setRunning] = useState(false);
  const isBusy = useRef(false);

  const patient = useSave("savePatientEdit");
  const address = useSave("checkPostalAddress");
  const appointments = useSave("deleteAppointments");
  const consent = useSave("shareErxMedicationHistory");
  const shown = useSave("showPatientField");

  const { data: answer, etag } = opened;
  const { before, now } = drafts;
  const PatNum = answer.Patient.PatNum ?? 0;
  const about = useMemo(() => aboutOf(answer, before, today), [answer, before, today]);
  const labels = useMemo(() => labelsOf(answer, lists), [answer, lists]);
  const required = useMemo(() => requiredFields(now, about, lists), [now, about, lists]);
  const locks = useMemo(() => locksOf(answer, before, missing), [answer, before, missing]);

  const say = (text: string, field?: Field) => setFault({ text, field });
  const offerBillingType = async (next: Draft) => {
    const offer = isOn(lists, "EasyNoClinics") ? undefined : clinicBillingType(next, lists);
    if (!offer) return;
    const question = { title: "Change billing type?", text: offer.text, yes: "Yes", no: "No" };
    if (await ask(question)) change({ BillingType: offer.BillingType });
  };
  const change = (changes: Partial<Draft>) => {
    setFault(null);
    setDrafts((one) => ({ ...one, now: { ...one.now, ...changes } }));
    if (isNew && changes.ClinicNum !== undefined && changes.ClinicNum !== now.ClinicNum)
      void offerBillingType({ ...now, ...changes });
  };
  const view = async (field: "SSN" | "Birthdate") => {
    const found = await shown.save({ Path: { PatNum }, Body: { Field: field, Place: "PatientEdit" } });
    if (!found.ok) {
      say(troubleText(found.error), field);
      return;
    }
    const plain = field === "SSN" ? { SSN: ssn(found.data.SSN ?? "") } : { Birthdate: date(found.data.Birthdate) };
    setDrafts((one) => keepShown(one.before, one.now, plain));
  };

  /** A colleague has saved this patient meanwhile: what was typed goes on top of it, and one saves again. */
  const takeFresh = async (typed: Draft) => {
    const fresh = await read("getPatientEdit", { Path: { PatNum } });
    let next = draftOf(fresh.data, lists, { isNew });
    // What somebody had shown stays so.
    if (/^x/i.test(next.SSN) && !/^x/i.test(before.SSN)) next = { ...next, SSN: before.SSN };
    if (!next.Birthdate && before.Birthdate) next = { ...next, Birthdate: before.Birthdate };
    const carried = carry(before, typed, next);
    setOpened(fresh);
    setDrafts({ before: next, now: carried.now });
    const names = carried.both.map((field) => labels[field] ?? field);
    const sentences = [
      "Somebody else has changed this patient meanwhile. What you typed is still here.",
      names.length > 0 && `Both of you changed: ${names.join(", ")}.`,
      "Please look, and save again.",
    ];
    say(sentences.filter(Boolean).join(" "));
  };

  const save = async (): Promise<boolean> => {
    if (isBusy.current) return false;
    setFault(null);
    const open = ofPatient(now.Guardians, PatNum).map(checkRelationship).find(Boolean);
    setSaysFaults(open !== undefined);
    if (open) {
      say(open, "Guardians");
      return false;
    }
    isBusy.current = true;
    setRunning(true);
    let hasStale = false;
    const tools: Tools = {
      ask: async ({ title = "Save patient?", ...question }) => {
        const isYes = await ask({ title, ...question });
        // Who goes back wants to see what is missing.
        if (!isYes && question.text === missingQuestion) setSaysMissing(true);
        return isYes;
      },
      compare: async (typed, recommended, note) => {
        const text = [
          "The United States Postal Service has recommended the following changes to the address you provided.",
          `You typed:\n${addressText(typed)}`,
          `Recommended:\n${addressText(recommended)}`,
          note,
          "Would you like to accept the changes?",
        ];
        const chosen = await choose({
          title: "Address Compare",
          text: text.filter(Boolean).join("\n\n"),
          choices: [
            { value: "Yes", label: "Yes" },
            { value: "No", label: "No, keep mine" },
          ],
          usual: "Yes",
        });
        return chosen === "Yes" || chosen === "No" ? chosen : "back";
      },
      checkAddress: (Body) => address.save({ Body }),
      save: async (Body, ofAnswer) => {
        const saved = await patient.save({ Path: { PatNum }, Body }, { etag: ofAnswer, screens: familyScreen() });
        hasStale ||= !saved.ok && isStale(saved.error);
        return saved;
      },
      deleteAppointments: (inputs) => appointments.save(inputs),
      share: (Body) => consent.save({ Body }),
    };
    try {
      const editing = { before, now, isNew, labels, about, lists };
      const outcome = await runSave(editing, { PatNum, etag, today, worksIn }, tools);
      if (outcome.kind === "saved") {
        onSaved(outcome.answer, outcome.notes);
        return true;
      }
      if (hasStale) await takeFresh(outcome.now);
      else {
        setDrafts({ before, now: outcome.now });
        if (outcome.fault) setFault(outcome.fault);
      }
    } catch (error) {
      say(troubleText(error));
    } finally {
      isBusy.current = false;
      setRunning(false);
    }
    return false;
  };

  const form: Form = {
    answer,
    lists,
    region: regionOf(lists),
    isNew,
    before,
    now,
    change,
    missing,
    locks,
    required,
    saysMissing,
    fault,
    say,
    view: (field) => void view(field),
  };
  return {
    form,
    fault,
    save,
    saysFaults,
    isSaving: isRunning,
    isUnsaved: JSON.stringify(now) !== JSON.stringify(before),
    lock: saveLock(answer, lists, missing),
  };
}
