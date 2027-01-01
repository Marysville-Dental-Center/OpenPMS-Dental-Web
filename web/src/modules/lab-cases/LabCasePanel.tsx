// SPDX-License-Identifier: AGPL-3.0-or-later
// A lab case beside another page: one that is there, a new one for a patient, or Select Lab Case for an appointment, which attaches those that
// belong to no visit yet.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AutoNotePanel } from "../../app/AutoNote";
import { insertAt } from "../../app/autoNotes";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { wordsFor } from "../../app/form";
import { prefOf, useLists } from "../../app/lists";
import { type PanelProps, useOpenPanel } from "../../app/panels";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Status } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { aboutCase, CaseBody } from "./CaseBody";
import { type LabCase, momentOf, momentText, patientName, stateOf } from "./cases";
import { useDictatedOrder } from "./DictatedOrder";
import styles from "./LabCase.module.css";
import { useActs } from "./useActs";
import { allowed, useCase, useLaboratories, useStored } from "./useCase";

const nothing = {};

export function LabCasePanel({ inputs, onClose }: PanelProps<"lab-case">) {
  if ("LabCaseNum" in inputs) return <Stored LabCaseNum={inputs.LabCaseNum} onClose={onClose} />;
  const { PatNum, AptNum } = inputs;
  if (AptNum) return <ForVisit PatNum={PatNum} AptNum={AptNum} onClose={onClose} />;
  return <New PatNum={PatNum} first={nothing} onClose={onClose} />;
}

function Waiting({
  title,
  error,
  onRetry,
  onClose,
}: {
  title: string;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}) {
  const isGone = (error as { status?: number } | null)?.status === 404;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed
          title={isGone ? "Lab case no longer exists." : trouble.title}
          request={trouble.request}
          onRetry={onRetry}
        >
          {!isGone && <p>{trouble.text}</p>}
        </Failed>
      ) : (
        <Loading>Reading the lab case</Loading>
      )}
    </Panel>
  );
}

function Stored({ LabCaseNum, onClose }: { LabCaseNum: number; onClose: () => void }) {
  const stored = useStored(LabCaseNum);
  const { window, isReady, error, retry } = stored;
  const status = (error as { status?: number } | null)?.status;
  if (!isReady || !window || status === 403 || status === 404)
    return <Waiting title="Lab Case" error={error} onRetry={retry} onClose={onClose} />;
  return <Edit {...stored} PatNum={window.Patient?.PatNum ?? null} first={nothing} onClose={onClose} />;
}

/** One that isn't stored before Save, with the patient's provider and the time. */
function New({ PatNum, first, onClose }: { PatNum: number; first: Partial<LabCase>; onClose: () => void }) {
  const stored = useStored(null);
  const { lists, error: listError, refetch } = useLists("Prefs");
  const { rows, isError } = usePatients([PatNum]);
  const now = useNow();
  const timeAt = useTimeAt();
  const [created] = useState(() => timeAt(now.day, now.minutes));
  const patient = rows?.[0];
  const usual = Number(lists && prefOf(lists.Prefs, "PracticeDefaultProv")) || null;
  const ProvNum = patient?.PriProv || usual;
  const all = useMemo(() => ({ ProvNum, DateTimeCreated: created, ...first }), [ProvNum, created, first]);
  const retry = () => {
    stored.retry();
    refetch();
  };
  if (!stored.isReady || !lists || (!patient && !isError))
    return <Waiting title="New Lab Case" error={stored.error ?? listError} onRetry={retry} onClose={onClose} />;
  return <Edit {...stored} PatNum={PatNum} first={all} name={patient && nameOf(patient)} onClose={onClose} />;
}

function Edit({
  window,
  PatNum,
  first,
  name,
  laboratories,
  providers,
  readAgain,
  onClose,
}: ReturnType<typeof useStored> & {
  PatNum: number | null;
  first: Partial<LabCase>;
  name?: string | undefined;
  onClose: () => void;
}) {
  const router = useRouter();
  const openPanel = useOpenPanel();
  const one = useCase({ window, PatNum, laboratories, providers, first, readAgain });
  const { form, why } = one;
  const { slip, more } = useActs(one, onClose);
  /** Where in the instructions the words of an auto note go. It takes the place of the fields, which stay as they are. */
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const who = window?.Patient ? patientName(window.Patient) : name;
  const dictated = useDictatedOrder(one, { PatNum, patient: who ?? "", isInPanel: true });
  if (dictated.panel) return dictated.panel;
  if (noteAt !== null)
    return (
      <AutoNotePanel
        onInsert={(words) => form.set({ Instructions: insertAt(form.mine.Instructions, words, noteAt) })}
        onClose={() => setNoteAt(null)}
      />
    );
  const number = window?.LabCase.LabCaseNum;
  return (
    <Panel
      title={window ? "Lab Case" : "New Lab Case"}
      about={[who, aboutCase(one)].filter(Boolean).join(" · ")}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      message={
        (why || form.trouble) && (
          <>
            {why && <Bar kind="info">{why}</Bar>}
            {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
          </>
        )
      }
      buttons={
        window && (
          <MenuButton icon="more" iconOnly iconAfter={undefined} entries={[slip, ...more]}>
            More for this lab case
          </MenuButton>
        )
      }
      {...(!why && {
        onSave: async () => {
          // As the old window, which closed with Save.
          if (await form.save()) {
            dictated.saved();
            onClose();
          }
          return false;
        },
      })}
      {...(number && { onOpenAsPage: () => router.history.push(`/lab-cases/${number}`) })}
      onClose={onClose}
    >
      <CaseBody
        one={one}
        isPanel
        onAutoNote={setNoteAt}
        dictate={dictated.button}
        onOpenVisit={(AptNum) => void openPanel("appointment", { AptNum }, { comesBack: true })}
      />
    </Panel>
  );
}

// ---- Select Lab Case -----------------------------------------------------------------------------------------------------------------

/** The patient's cases that belong to no visit yet, and those of this one. Without any it is a new one at once. */
function ForVisit({ PatNum, AptNum, onClose }: { PatNum: number; AptNum: number; onClose: () => void }) {
  const appointment = useApi("getAppointment", { Path: { AptNum } }, { old: { types: ["appointment.*"], PatNum } });
  const cases = useApi("listLabCases", { Query: { PatNum, Limit: 1000 } }, { old: { types: ["labcase.*"], PatNum } });
  const labs = useLaboratories();
  const [isNew, setNew] = useState(false);
  const isPlanned = appointment.data?.data.AptStatus === "Planned";
  const first = useMemo(() => (isPlanned ? { PlannedAptNum: AptNum } : { AptNum }), [isPlanned, AptNum]);
  const retry = () => {
    void appointment.refetch();
    void cases.refetch();
    labs.refetch();
  };
  if (!appointment.data || !cases.data || !labs.laboratories) {
    const error = appointment.error ?? cases.error ?? labs.error;
    return <Waiting title="Select Lab Case" error={error} onRetry={retry} onClose={onClose} />;
  }
  const all = cases.data.data.Items;
  // A planned appointment takes only what is attached to nothing at all.
  const free = all.filter((one) => !one.AptNum && (!isPlanned || !one.PlannedAptNum));
  const own = all.filter((one) => (isPlanned ? one.PlannedAptNum : one.AptNum) === AptNum);
  if (isNew || (free.length === 0 && own.length === 0)) return <New PatNum={PatNum} first={first} onClose={onClose} />;
  const nameOfLab = (number: number | null | undefined) =>
    labs.laboratories?.find((one) => one.LaboratoryNum === number)?.Description ?? "Lab Not Found";
  return (
    <Select
      AptNum={AptNum}
      isPlanned={isPlanned}
      free={free}
      own={own}
      laboratoryOf={nameOfLab}
      onNew={() => setNew(true)}
      onClose={onClose}
    />
  );
}

type Row = Omit<LabCase, "Products" | "ETag">;

function Select({
  AptNum,
  isPlanned,
  free,
  own,
  laboratoryOf,
  onNew,
  onClose,
}: {
  AptNum: number;
  isPlanned: boolean;
  free: readonly Row[];
  own: readonly Row[];
  laboratoryOf: (number: number | null | undefined) => string;
  onNew: () => void;
  onClose: () => void;
}) {
  const openPanel = useOpenPanel();
  const inPractice = useInPractice();
  const blocked = useRights().missingAny(allowed);
  const { save, isSaving } = useSave("attachLabCases");
  // The first is chosen already, as in the old window.
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () => new Set(free.slice(0, 1).map((one) => one.LabCaseNum ?? 0)),
  );
  const [trouble, setTrouble] = useState("");
  const textOf = (time: string | null | undefined) => momentText(momentOf(time, inPractice));
  const attach = async () => {
    const LabCaseNums = free.map((one) => one.LabCaseNum ?? 0).filter((number) => chosen.has(number));
    if (LabCaseNums.length === 0) return setTrouble("Please select an item first.");
    const saved = await save({ Body: { LabCaseNums, ...(isPlanned ? { PlannedAptNum: AptNum } : { AptNum }) } });
    if (saved.ok) onClose();
    else setTrouble(wordsFor(saved.error));
  };
  const toggle = (number: number) => {
    const next = new Set(chosen);
    if (!next.delete(number)) next.add(number);
    setChosen(next);
  };
  const lines = (one: Row) => {
    const state = stateOf(one);
    const isDue = one.DateTimeDue && !one.DateTimeRecd;
    return (
      <>
        <span>
          <strong>{laboratoryOf(one.LaboratoryNum)}</strong>
          <small>{`Created ${textOf(one.DateTimeCreated) || "on no day"}`}</small>
          {one.Instructions && <small>{one.Instructions}</small>}
        </span>
        <span>
          <Status kind={state.kind}>{state.text}</Status>
          <small>{isDue ? `Due ${textOf(one.DateTimeDue)}` : textOf(state.time)}</small>
        </span>
      </>
    );
  };
  return (
    <Panel
      title="Select Lab Case"
      about={isPlanned ? "For the planned appointment" : "For the appointment"}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button icon="add" {...blocked} onPress={onNew}>
            New
          </Button>
          {free.length > 0 && (
            <Button kind="primary" {...blocked} busy={isSaving} onPress={() => void attach()}>
              Attach
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      {own.length > 0 && (
        <Section title="Attached already">
          <ul className={styles.choices}>
            {own.map(({ LabCaseNum = 0, ...one }) => (
              <li key={LabCaseNum}>
                <button type="button" onClick={() => void openPanel("lab-case", { LabCaseNum }, { comesBack: true })}>
                  {lines(one)}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Not attached yet">
        {free.length === 0 && <p>This patient has no other lab case that could be attached.</p>}
        <ul className={styles.choices}>
          {free.map(({ LabCaseNum = 0, ...one }) => (
            <li key={LabCaseNum}>
              <label>
                <input type="checkbox" checked={chosen.has(LabCaseNum)} onChange={() => toggle(LabCaseNum)} />
                {lines(one)}
              </label>
            </li>
          ))}
        </ul>
      </Section>
    </Panel>
  );
}
