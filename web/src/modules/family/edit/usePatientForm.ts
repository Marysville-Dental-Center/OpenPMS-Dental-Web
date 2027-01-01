// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient while it is open: what is typed, and the way to the saved patient. Panel and page use the same.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { type Answer, ApiError, ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useAutomations } from "../../../app/automations/useAutomations";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { date, nameFL, ssn } from "../words";
import { type Draft, draftOf, type Field, keepShown } from "./draft";
import { runSave, type Tools } from "./flow";
import { type Form, troubleText } from "./form";
import { type EditLists, isOn, regionOf, usesAllRaces } from "./lists";
import { useOwnClinics } from "./own-clinics";
import { checkRelationship, ofPatient } from "./relationships";
import { aboutOf, requiredFields } from "./required";
import { addressCompare, inLines } from "./said";
import { ownValues, unticked } from "./same";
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
  const { worksIn } = useOwnClinics();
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
  const timeAt = useTimeAt();

  const patient = useSave("savePatientEdit");
  const address = useSave("checkPostalAddress");
  const appointments = useSave("deleteAppointments");
  const consent = useSave("shareErxMedicationHistory");
  const shown = useSave("showPatientField");
  const source = useSave("createRefAttach", { record: "the referral" });

  const { data: answer, etag } = opened;
  const { before, now } = drafts;
  const latest = useRef(now);
  latest.current = now;
  const PatNum = answer.Patient.PatNum ?? 0;
  const codes = useApi(
    "listCdcrecs",
    { Query: { Limit: 1000 } },
    { isOn: usesAllRaces(lists), old: { types: ["codesystem.*"] } },
  );
  const raceRows = codes.data?.data?.Items;
  const about = useMemo(() => aboutOf(answer, before, today, raceRows), [answer, before, today, raceRows]);
  const automations = useAutomations({ screens: familyScreen, readAgain: () => {} });
  const labels = useMemo(() => labelsOf(answer, lists), [answer, lists]);
  const required = useMemo(() => requiredFields(now, about, lists), [now, about, lists]);
  const locks = useMemo(() => locksOf(answer, before, lists, missing), [answer, before, lists, missing]);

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

  /** The patient as it is stored now, with what was typed on top of it; says which fields somebody else has changed too. */
  const readAgain = async (saved?: Draft): Promise<{ names: readonly string[]; boxes: readonly string[] }> => {
    const fresh = await read("getPatientEdit", { Path: { PatNum } });
    // One may type on while it is read.
    const typed = saved ?? latest.current;
    let next = draftOf(fresh.data, lists, { isNew });
    // What somebody had shown stays so.
    if (/^x/i.test(next.SSN) && !/^x/i.test(before.SSN)) next = { ...next, SSN: before.SSN };
    if (!next.Birthdate && before.Birthdate) next = { ...next, Birthdate: before.Birthdate };
    const carried = carry(before, typed, next);
    setOpened(fresh);
    setDrafts({ before: next, now: carried.now });
    return { names: carried.both.map((field) => labels[field] ?? field), boxes: unticked(before, carried.now) };
  };
  /** A colleague has saved this patient meanwhile: one saves again. */
  const takeFresh = async (typed: Draft) => {
    const { names, boxes } = await readAgain(typed);
    const sentences = [
      boxes.length > 0
        ? "Somebody else has changed this patient or the family meanwhile. What you typed is still here."
        : "Somebody else has changed this patient meanwhile. What you typed is still here.",
      boxes.length > 0 &&
        `Not everybody has the same any more, so "Same for entire family" is no longer checked at ${boxes.join(", ")}.`,
      names.length > 0 && `Both of you changed: ${names.join(", ")}.`,
      "Please look, and save again.",
    ];
    say(sentences.filter(Boolean).join(" "));
  };

  /** At once, as in the Windows app: it is a record of its own, and Cancel doesn't take it back. */
  const refer: Form["refer"] = async ({ ReferralNum, IsDoctor }) => {
    if (isBusy.current) return false;
    isBusy.current = true;
    setFault(null);
    try {
      const Body = { PatNum, ReferralNum, RefType: "RefFrom", RefDate: today, IsTransitionOfCare: IsDoctor } as const;
      const added = await source.save({ Body }, { screens: familyScreen() });
      if (!added.ok) throw added.error;
      await takeStored();
      return true;
    } catch (error) {
      setFault({ text: troubleText(error) });
      return false;
    } finally {
      isBusy.current = false;
    }
  };
  const takeStored = async () => {
    const { names } = await readAgain();
    if (names.length > 0) say(`Somebody else has changed this patient meanwhile. Please look at: ${names.join(", ")}.`);
  };
  /** The referrals of the patient were changed in their own panel: they are part of what Save goes by. */
  const refresh = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      await takeStored();
    } catch {
      // Then Save says that it is another version.
    } finally {
      isBusy.current = false;
    }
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
    const nameOf = (number: number) => {
      const one = [...answer.Family.Members, ...answer.OtherPatients].find((row) => row.PatNum === number);
      return one ? nameFL(one) : `#${number}`;
    };
    const tools: Tools = {
      ask: async ({ title = "Save patient?", ...question }) => {
        const isYes = await ask({ title, ...question, text: inLines(question.text) });
        // Who goes back wants to see what is missing.
        if (!isYes && question.text === missingQuestion) setSaysMissing(true);
        return isYes;
      },
      compare: async (typed, recommended, note) => {
        const chosen = await choose({
          title: "Address Compare",
          text: addressCompare(typed, recommended, note),
          choices: [
            { value: "Yes", label: "Yes" },
            { value: "No", label: "No, keep mine" },
          ],
          usual: "Yes",
        });
        return chosen === "Yes" || chosen === "No" ? chosen : "back";
      },
      nameOf,
      checkAddress: (Body) => address.save({ Body }),
      own: async ({ SameForFamily = {}, Patient: next = {} }) => {
        // The super family's members come without their addresses.
        const lines = SameForFamily.AddressSuperFamily ? ["Somebody in the super family has another address."] : [];
        const { Members } = (await read("getPatientEdit", { Path: { PatNum } })).data.Family;
        const given = { shown: answer.Patient, next: next as Partial<Schemas["Patient"]>, members: Members };
        for (const one of ownValues(SameForFamily, given)) lines.push(`${nameOf(one.PatNum)}: ${one.what.join(", ")}`);
        return lines;
      },
      save: async (Body, ofAnswer) => {
        const saved = await patient.save({ Path: { PatNum }, Body }, { etag: ofAnswer, screens: familyScreen() });
        hasStale ||= !saved.ok && isStale(saved.error);
        return saved;
      },
      deleteAppointments: (inputs) => appointments.save(inputs),
      share: (Body) => consent.save({ Body }),
      billingTypeSet: () => automations.run(PatNum, [{ Trigger: "BillingTypeSet" }]),
    };
    try {
      const editing = { before, now, isNew, labels, about, lists };
      const outcome = await runSave(editing, { PatNum, etag, today, timeAt, worksIn }, tools);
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
    about,
    raceCodes: { rows: raceRows ?? [], state: raceRows ? "there" : codes.isError ? "unread" : "reading" },
    required,
    saysMissing,
    fault,
    say,
    refer,
    refresh: () => void refresh(),
    view: (field) => void view(field),
  };
  return {
    form,
    fault,
    save,
    saysFaults,
    isSaving: isRunning,
    automation: automations.dialog,
    isUnsaved: JSON.stringify(now) !== JSON.stringify(before),
    lock: saveLock(answer, lists, missing),
  };
}
