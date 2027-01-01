// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page Communication reads: eight lists, each with its own permission, made into one. None waits for another.
import { useMemo } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { type Old, useApi } from "../../app/data";
import { defsOf, useLists } from "../../app/lists";
import { anyModule, blockedOpening, useOpening } from "../../app/opening";
import { usePatients } from "../../app/patient";
import { type Trouble, troubleOf } from "../../app/problems";
import { type Permission, useRights } from "../../app/rights";
import { addMonths, useToday } from "../../ui/dates";
import { momentAt } from "./draft";
import {
  type Line,
  type Names,
  ofCall,
  ofCommlog,
  ofEmail,
  ofFax,
  ofLetter,
  ofText,
  ofVoicemail,
  sorted,
  withNotes,
} from "./line";

/** Any one of them lets somebody read the chart's phones and notes. */
export const chartReaders = ["FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule", "TPModule"] as const;
/** Any one of them is enough. */
const allowedBy = {
  Commlogs: chartReaders,
  "Calls, faxes and notes": ["CommContacts"],
  Texts: ["TextMessageView"],
  "E-mails": ["EmailSend", "ChartModule"],
  Letters: ["ChartModule"],
} as const satisfies Record<string, readonly Permission[]>;
type Part = keyof typeof allowedBy | "Voicemails" | "The list";

/** A part that isn't in the list, and why. */
export interface Gap {
  what: Part;
  needs?: string | readonly string[] | undefined;
  trouble?: string;
}

export interface Communication {
  /** Why the page shows nothing of this patient. */
  refusal: { title: string; text: string } | null;
  /** The patient couldn't be opened, so nothing else was asked. */
  trouble: Trouble | null;
  /** The patient is open: until then the page shows nothing that asks for anything else. */
  isOpen: boolean;
  /** This patient may be read. */
  isOn: boolean;
  /** Undefined until something is there to show. */
  lines: readonly Line[] | undefined;
  gaps: readonly Gap[];
  /** Asks again for what couldn't be read. */
  retry: () => void;
  isReading: boolean;
  /** More than one answer holds: some of this time isn't shown. */
  isCut: boolean;
  /** The first day of what is read. */
  from: string;
  /** The contacts of the CRM that are linked to the patient. */
  contacts: readonly Schemas["CommContact"][];
  /** They were read, or can't be: then a text goes to the chart's number. */
  hasContacts: boolean;
  /** Reads the texts again. */
  rereadTexts: () => void;
}

const most = 1000;

/**
 * `years`: how far back. `ContactNum`: whose notes are read, one contact at a time as in the window. `sentTo`: a contact that was texted from
 * here and isn't linked to the patient: its texts aren't among the patient's.
 */
export function useCommunication(
  PatNum: number,
  { years, ContactNum: chosen, sentTo }: { years: number; ContactNum: number | null; sentTo: number | null },
): Communication {
  const today = useToday();
  const zone = useInPractice();
  const rights = useRights();
  const opening = useOpening(PatNum, anyModule);
  const from = addMonths(today, -12 * years);
  const From = useMemo(() => momentAt(from, 0, zone), [from, zone]);
  const { lists, error: listsError, refetch: readLists } = useLists("Defs", "Userods");
  const { rows, error: patientError, refetch: readPatient } = usePatients(opening.isOpen ? [PatNum] : []);
  const patient = rows?.[0];

  const { code, status } = opening.error instanceof ApiError ? opening.error : {};
  const isArchived =
    code === "patient_archived" || (patient?.PatStatus === "Archived" && !rights.may("ArchivedPatientSelect"));
  const isNobody = status === 404 || (opening.isOpen && rows !== undefined && !patient);
  const isOn = opening.isOpen && rights.isKnown && patient !== undefined && !isArchived;
  const lacks = (part: keyof typeof allowedBy) => rights.missingAny(allowedBy[part]).needs;
  const may = (part: keyof typeof allowedBy) => isOn && !lacks(part);
  const old = (...types: string[]): { old: Old; keepsLast: true } => ({ old: { types, PatNum }, keepsLast: true });
  const Limit = most;

  const commlogs = useApi(
    "listCommlogs",
    { Query: { PatNum, DateStart: from, Limit } },
    { isOn: may("Commlogs"), ...old("commlog.*") },
  );
  const contacts = useApi(
    "listCommContacts",
    { Query: { PatNum } },
    { isOn: may("Calls, faxes and notes"), ...old("comm.contact.*") },
  );
  const calls = useApi(
    "listCommCalls",
    { Query: { PatNum, From, Limit } },
    { isOn: may("Calls, faxes and notes"), ...old("comm.call.*", "comm.contact.*") },
  );
  const voicemails = useApi(
    "listCommVoicemails",
    { Query: { PatNum, From, Limit } },
    { isOn, ...old("comm.voicemail.*", "comm.call.*", "comm.contact.*") },
  );
  const faxes = useApi(
    "listCommFaxes",
    { Query: { PatNum, From, Limit } },
    { isOn: may("Calls, faxes and notes"), ...old("comm.fax.*") },
  );
  const texts = useApi(
    "listCommTexts",
    { Query: { PatNum, From, Limit } },
    { isOn: may("Texts"), ...old("comm.text.*", "comm.contact.*") },
  );
  const others = useApi(
    "listCommTexts",
    { Query: { ContactNum: sentTo ?? 0, From, Limit } },
    { isOn: may("Texts") && sentTo !== null, old: { types: ["comm.text.*"] } },
  );
  const linked = contacts.data?.data.Items;
  const ContactNum = (linked?.find((one) => one.ContactNum === chosen) ?? linked?.[0])?.ContactNum;
  const notes = useApi(
    "listCommNotes",
    { Query: { ContactNum: ContactNum ?? 0, Limit } },
    { isOn: may("Calls, faxes and notes") && ContactNum !== undefined, old: { types: ["comm.note.*"] } },
  );
  const emails = useApi(
    "listEmailMessages",
    { Query: { PatNum, DateStart: from, Limit } },
    { isOn: may("E-mails"), ...old("emailmessage.*") },
  );
  const letters = useApi("listChartLetters", { Query: { PatNum } }, { isOn: may("Letters"), ...old("document.*") });

  const all = [commlogs, contacts, calls, voicemails, faxes, texts, others, notes, emails, letters];
  const patientName = [patient?.FName, patient?.LName].filter(Boolean).join(" ");
  const read = {
    commlogs: commlogs.data?.data.Items,
    calls: calls.data?.data.Items,
    voicemails: voicemails.data?.data.Items,
    faxes: faxes.data?.data.Items,
    texts: texts.data?.data.Items,
    others: sentTo === null ? undefined : others.data?.data.Items,
    notes: ContactNum === undefined ? undefined : notes.data?.data.Items,
    emails: emails.data?.data.Items,
    letters: letters.data?.data.Items,
  };
  const given = Object.values(read);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` is made anew each time; what is in it counts
  const lines = useMemo(() => {
    if (!lists || given.every((items) => items === undefined)) return undefined;
    const types = new Map(
      defsOf(lists.Defs, "CommLogTypes", { withHidden: true }).map((def) => [def.DefNum, def.ItemName]),
    );
    const names: Names = {
      user: (UserNum) => lists.Userods.find((one) => one.UserNum === UserNum)?.UserName ?? "",
      type: (DefNum) => types.get(DefNum ?? 0) ?? "",
      patient: patientName,
    };
    const start = Date.parse(From);
    // A call that left a message stands there as its voicemail, which one can hear.
    const left = new Set(read.voicemails?.map(({ CallNum }) => CallNum));
    const found = [
      ...(read.commlogs ?? []).map((one) => ofCommlog(one, names)),
      ...(read.calls ?? []).filter(({ CallNum }) => !left.has(CallNum)).map((one) => ofCall(one, names)),
      ...(read.voicemails ?? []).map(ofVoicemail),
      ...(read.faxes ?? []).map((one) => ofFax(one, names)),
      ...[...(read.texts ?? []), ...(read.others ?? [])].map((one) => ofText(one, names)),
      ...(read.emails ?? []).map((one) => ofEmail(one, names)),
      ...(read.letters ?? []).map((one) => ofLetter(one, names)),
    ].filter((line) => line !== null);
    return sorted(withNotes(found, read.notes ?? [], names)).filter(({ at }) => at >= start);
  }, [lists, From, patientName, ...given]);

  const failures: readonly [Part, readonly { error: unknown }[]][] = [
    ["Commlogs", [commlogs]],
    ["Calls, faxes and notes", [contacts, calls, faxes, notes]],
    ["Voicemails", [voicemails]],
    ["Texts", [texts, others]],
    ["E-mails", [emails]],
    ["Letters", [letters]],
  ];
  const gaps = failures.flatMap(([what, answers]): Gap[] => {
    const needs = what === "Voicemails" || what === "The list" || !rights.isKnown ? undefined : lacks(what);
    if (needs) return [{ what, needs }];
    const failed = answers.find(({ error }) => error);
    return failed ? [{ what, trouble: troubleOf(failed.error).title }] : [];
  });
  if (listsError || patientError) gaps.push({ what: "The list", trouble: troubleOf(listsError ?? patientError).title });

  const refusal = opening.blocked
    ? blockedOpening(opening.blocked)
    : isArchived
      ? { title: "This patient is archived", text: 'You need the permission "Archived Patient Select".' }
      : isNobody
        ? { title: "There is no such patient", text: "The number in the address may be wrong." }
        : null;
  return {
    refusal,
    trouble: opening.error ? troubleOf(opening.error) : null,
    isOpen: opening.isOpen,
    isOn,
    lines: isOn ? lines : undefined,
    gaps,
    retry: () => {
      if (!opening.isOpen) {
        opening.retry();
        return;
      }
      if (listsError) readLists();
      if (patientError) void readPatient();
      for (const one of all) if (one.error && !isRefused(one.error)) void one.refetch();
    },
    isReading:
      (rows === undefined && !patientError) || all.some(({ isFetching, data }) => isFetching && data === undefined),
    isCut: all.some(({ data }) => Boolean((data?.data as { Next?: string | null } | undefined)?.Next)),
    from,
    contacts: linked ?? [],
    hasContacts: isOn && (!may("Calls, faxes and notes") || linked !== undefined || contacts.isError),
    rereadTexts: () => {
      if (may("Texts")) void texts.refetch();
    },
  };
}

const isRefused = (error: unknown) => error instanceof ApiError && error.status === 403;
