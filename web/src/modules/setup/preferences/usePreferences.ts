// SPDX-License-Identifier: AGPL-3.0-or-later
// The settings as they are, what one has changed of them, and saving all of it at once. What a setting can also do to what is there already
// is asked after the save, as it is another thing than the setting.
import { useMemo, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { isWorksLinked } from "../../../app/otherProgram";
import { useUnsaved } from "../../../app/panel";
import { type Permission, useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { type SignIn, useTypeSignIns } from "../account/signIns";
import { faultText, useListsAgain } from "../asking";
import { codeOf } from "../codes";
import {
  conflictsIn,
  type Draft,
  faultsOf,
  questionsOf,
  rowOf,
  savingOf,
  timesFault,
  valueNow,
  withChange,
  withoutNames,
} from "./edit";
import { isOn, type Row, type See, storedIn } from "./rows";

const reminder = "BackupReminderLastDateRun";
const statementAddress = "BillingElectStmtUploadURL";
const phoneTable = "PatientPhoneUsePhonenumberTable";
const cobRules = ["Basic", "Standard", "CarveOut", "SecondaryMedicaid"] as const;
const none: Draft = {};
const wait = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** `right`: the permission that the settings of this page need. `within`: the pages that are one form, so that nobody is asked between them. */
export function usePreferences(right: Permission = "Setup", within?: string) {
  const { lists, error, refetch } = useLists(
    "Prefs",
    "ForkSettings",
    "Defs",
    "Providers",
    "ProcedureCodes",
    "RecallTypes",
    "Programs",
    "ProgramProperties",
    "Clinics",
  );
  const [draft, setDraft] = useState<Draft>(none);
  const [faults, setFaults] = useState<Readonly<Record<string, string>>>({});
  const [isSaving, setSaving] = useState(false);
  const { missing } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const again = useListsAgain();
  const typeSignIns = useTypeSignIns();
  const today = useToday();
  const send = useSave("savePreferences");
  const phones = useSave("rebuildPatientPhoneIndex");
  const lockTimes = useSave("lockAllAppointmentTimes");
  const plans = useSave("setAllInsPlans");
  const subscribers = useSave("setAllInsSubsAssignBen");
  const notes = useSave("replaceTreatPlanNotes");
  useUnsaved(Object.keys(draft).length > 0, { ...(within && { within }) });

  /** The newest, for a save that waits for an answer meanwhile. */
  const now = useRef(lists);
  now.current = lists;
  const storedOf = (row: Row) => (now.current ? storedIn(now.current, row.name, row.isOwn) : null);

  const see: See = useMemo(() => {
    const of = (name: string) => {
      const row = rowOf(name);
      if (!lists) return "";
      return row ? valueNow(row, draft, (one) => storedIn(lists, one.name, one.isOwn)) : (storedIn(lists, name) ?? "");
    };
    return {
      now: of,
      hasClinics: of("EasyNoClinics") === "0",
      isProgramOn: (name) => lists?.Programs.some(({ ProgName, Enabled }) => ProgName === name && Enabled) ?? false,
      isWorksLinked: lists !== undefined && isWorksLinked(lists),
      hasFees: (provider) => Boolean(lists?.Providers.find(({ ProvNum }) => ProvNum === provider)?.FeeSched),
      isCode: (code) => codeOf(lists?.ProcedureCodes ?? [], code) !== undefined,
    };
  }, [lists, draft]);

  const put = (row: Row, value: string) => {
    const also = row.kind === "switch" ? (row.also?.(isOn(row, value)) ?? {}) : {};
    // Turning the reminder on again begins a new month.
    const next = value === "" && row.name === reminder ? today : value;
    setDraft((old) =>
      Object.entries(also).reduce(
        (all, [name, one]) => {
          const other = rowOf(name);
          return other ? withChange(all, other, one, storedOf) : all;
        },
        withChange(old, row, next, storedOf),
      ),
    );
    setFaults(({ [row.name]: _, ...others }) => others);
  };
  /** Some are asked about when one turns them on or off. */
  const change = async (row: Row, value: string) => {
    const text = row.kind === "switch" ? row.ask?.[isOn(row, value) ? "on" : "off"] : undefined;
    if (text && !(await ask({ title: row.text, text, yes: "Continue", isCareful: true }))) return;
    put(row, value);
  };

  const syncPhones = async (): Promise<boolean> => {
    const sent = await phones.save({});
    tell(
      sent.ok
        ? { kind: "done", text: "The phone numbers are in the table." }
        : { kind: "danger", text: `The patient phone number sync failed: ${faultText(sent.error)}` },
    );
    return sent.ok;
  };

  /** All of them, as the change is for the hidden ones too. */
  const plansThere = async (): Promise<string> => {
    try {
      const { data } = await read("listInsPlansShown", { Query: { WithHidden: true, Limit: 0 } });
      // That list leaves out a plan whose carrier is missing, and the change doesn't.
      return `The list of insurance plans has ${data.Count.toLocaleString("en-US")}, with the hidden ones. A plan whose carrier is missing isn't in it, and is changed too.`;
    } catch {
      return "How many there are can't be told before.";
    }
  };
  /** What goes beyond the settings: each is asked, and each can fail by itself. */
  const afterwards = async (saved: Draft) => {
    const say = (sent: { ok: true } | { ok: false; error: unknown }, done: string) =>
      tell(sent.ok ? { kind: "done", text: done } : { kind: "danger", text: faultText(sent.error) });
    const yes = (title: string, text: string) =>
      ask({ title, text, yes: "Change them", no: "Leave them", isCareful: true });
    if (saved.AppointmentTimeIsLocked?.value === "1") {
      const text =
        "Would you like to lock appointment times for all existing appointments, past and completed ones too? How many there are can't be told before.";
      if (await ask({ title: "Lock the times?", text, yes: "Lock them", no: "Leave them", isCareful: true })) {
        const sent = await lockTimes.save({});
        say(
          sent,
          sent.ok ? `The times of all ${sent.data.Count.toLocaleString("en-US")} appointments are locked.` : "",
        );
      }
    }
    const may = missing("InsPlanChangeAssign");
    if (saved.InsDefaultAssignBen && !may.needs && !may.why) {
      const AssignBen = saved.InsDefaultAssignBen.value === "1";
      const text = `Would you like to immediately change all plans to ${AssignBen ? "" : "not "}use assignment of benefits? Warning: This will update all existing plans to render payment to the ${AssignBen ? "provider" : "patient"} on all future claims. How many subscribers have it otherwise can't be told before.`;
      if (await yes("Change all plans?", text)) {
        const sent = await subscribers.save({ Body: { AssignBen } });
        say(sent, sent.ok ? `Subscribers changed: ${sent.data.Count}` : "");
      }
    }
    if (saved.InsDefaultShowUCRonClaims?.value === "1") {
      const text = `Would you like to immediately change all plans to show the office's standard provider fees on claims? ${await plansThere()}`;
      if (await yes("Change all plans?", text)) {
        const sent = await plans.save({ Body: { ClaimsUseUCR: true } });
        say(sent, sent.ok ? `Plans affected: ${sent.data.Count}` : "");
      }
    }
    const CobRule = cobRules[Number(saved.InsDefaultCobRule?.value ?? -1)];
    if (
      CobRule &&
      (await yes(
        "Change all plans?",
        `Would you like to change the COB rule for all existing insurance plans? ${await plansThere()}`,
      ))
    ) {
      const sent = await plans.save({ Body: { CobRule } });
      say(sent, sent.ok ? `Plans affected: ${sent.data.Count}` : "");
    }
    const note = saved.TreatmentPlanNote;
    if (note) {
      const NoteOld = note.before ?? "";
      const found = await notes.save({ Body: { NoteOld, CountOnly: true } });
      if (!found.ok) say(found, "");
      else if (found.data.Count > 0) {
        const text = `Unsaved treatment plans found with default notes: ${found.data.Count}. Would you like to change them now?`;
        if (await yes("The plans with the old note", text)) {
          const sent = await notes.save({ Body: { NoteOld, NoteNew: note.value } });
          say(sent, sent.ok ? `${sent.data.Count} plans have the new note.` : "");
        }
      }
    }
  };

  const sendAll = async (): Promise<Draft | null> => {
    let sending = draft;
    let EbillSignIns: readonly SignIn[] | undefined;
    for (let tries = 0; ; tries += 1) {
      if (Object.keys(sending).length === 0) return sending;
      const sent = await send.save({
        Body: { ...savingOf(sending), ...(EbillSignIns && { EbillSignIns: [...EbillSignIns] }) },
      });
      if (sent.ok) return sending;
      // Another server for the statements: the sign-ins go along, or nothing is saved.
      const isAnother = sent.error instanceof ApiError && sent.error.code === "secret_needed_again";
      if (isAnother && !EbillSignIns && sending[statementAddress]) {
        const typed = await typeSignIns(now.current?.Clinics ?? []);
        if (!typed) return null;
        EbillSignIns = typed;
        continue;
      }
      const isTheirs = sent.error instanceof ApiError && sent.error.code === "changed_elsewhere";
      if (!isTheirs || tries === 3) {
        tell({ kind: "danger", text: faultText(sent.error) });
        return null;
      }
      const old = now.current;
      again("Prefs", "ForkSettings");
      // The lists come by themselves, soon.
      for (let times = 0; now.current === old && times < 50; times += 1) await wait(100);
      const { names, anew } = conflictsIn(sending, storedOf);
      if (names.length === 0) {
        sending = anew;
        continue;
      }
      const text = `Someone else changed these settings meanwhile, and you changed them as well: ${names.map((name) => rowOf(name)?.text).join("; ")}. Save your values over theirs?`;
      const isMine = await ask({
        title: "Changed by someone else",
        text,
        yes: "Save mine",
        no: "Keep theirs",
        isCareful: true,
      });
      sending = isMine ? anew : withoutNames(anew, names);
      setDraft(sending);
    }
  };

  const save = async () => {
    const wrong = faultsOf(draft, see);
    setFaults(wrong);
    if (Object.keys(wrong).length > 0) return;
    setSaving(true);
    try {
      for (const { text, yes } of questionsOf(draft, see))
        if (!(await ask({ title: "Please confirm", text, yes, isCareful: true }))) return;
      if (draft[phoneTable]?.value === "1" && !(await syncPhones())) return;
      const saved = await sendAll();
      if (!saved) return;
      setDraft(none);
      again("Prefs", "ForkSettings");
      tell({ kind: "done", text: right === "Setup" ? "The preferences are saved." : "The settings are saved." });
      const order = timesFault(see);
      if (order && (saved.RecurringChargesAutomatedTime ?? saved.RepeatingChargesAutomatedTime))
        tell({ kind: "warning", text: order });
      await afterwards(saved);
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(none);
    setFaults({});
  };
  const permission = missing(right);
  return {
    lists,
    error,
    refetch,
    draft,
    faults,
    see,
    isSaving,
    isLocked: Boolean(permission.needs || permission.why),
    /** Why it can't be changed. */
    lockOf: (row: Row): string | undefined => {
      if (permission.needs || permission.why) return "You may look at it only";
      const own = row.needs && missing(row.needs);
      return own?.needs ? `It needs the permission ${own.needs}` : (own?.why ?? row.why?.(see));
    },
    valueNow: (row: Row) => valueNow(row, draft, storedOf),
    change,
    save,
    discard,
    syncPhones,
    isSyncing: phones.isSaving,
  };
}
export type Preferences = ReturnType<typeof usePreferences>;
