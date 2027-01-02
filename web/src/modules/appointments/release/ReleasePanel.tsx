// SPDX-License-Identifier: AGPL-3.0-or-later
// Scheduling of a planned appointment: who gives it its date, and from what (UserControlSchedulingRelease.cs). It has its own save, as it is a
// record of its own.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { hasFeature } from "../../../app/picking/server";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { PickManyField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import { screensOf } from "../saved";
import styles from "./Release.module.css";
import {
  type Choice,
  createdBy,
  type Draft,
  draftOf,
  faultsOf,
  isAsap,
  isOpen,
  newOption,
  type Option,
  partsOfDay,
  previewText,
  type Release,
  shownOf,
  stateText,
  updatedBy,
  urgencies,
  weekdays,
  wishesOf,
} from "./rules";

type Other = Schemas["AppointmentEditWindow"]["OtherAppointments"][number];

interface ReleaseFormProps {
  AptNum: number;
  name: string;
  /** As it is stored at the appointment. */
  asap: boolean;
  others: readonly Other[];
}

const listed = (AptNum: number) => ({ Query: { PlannedAptNum: AptNum } });
const old = { types: ["scheduling.release.*"] };
const title = "Scheduling";

/** The release that counts, with its version. Null: there is none. */
async function newest(AptNum: number): Promise<{ release: Release; etag: string | null } | null> {
  const { data } = await read("listSchedulingReleases", listed(AptNum));
  const shown = shownOf(data.Items);
  if (!shown) return null;
  const { data: release, etag } = await read("getSchedulingRelease", { Path: { ReleaseNum: shown.ReleaseNum } });
  return { release, etag };
}

/** What is shown of it elsewhere. */
export function useRelease(AptNum: number, isOn: boolean): Release | undefined {
  return shownOf(useApi("listSchedulingReleases", listed(AptNum), { isOn, old }).data?.data?.Items ?? []);
}

export function ReleasePanel({ AptNum }: { AptNum: number }) {
  const { close } = useSidePanel();
  const window = useApi("getAppointmentEdit", { Path: { AptNum }, Query: { Parts: [] } });
  const list = useApi("listSchedulingReleases", listed(AptNum), { old });
  const shown = list.data && shownOf(list.data.data.Items);
  const one = useApi(
    "getSchedulingRelease",
    { Path: { ReleaseNum: shown?.ReleaseNum ?? 0 } },
    { isOn: shown !== undefined, old },
  );
  const failed = [window, list, one].find((each) => each.error);
  const appointment = window.data?.data.Appointment;
  if (!window.data || !appointment || !list.data || (shown && !one.data))
    return (
      <Panel title={title} onClose={close}>
        {failed ? (
          <NotRead error={failed.error} onRetry={() => void failed.refetch()} />
        ) : window.data && !appointment ? (
          <Bar kind="info">This appointment isn't there any more.</Bar>
        ) : (
          <Loading>Reading the scheduling release</Loading>
        )}
      </Panel>
    );
  return (
    <Form
      AptNum={AptNum}
      name={nameOf(window.data.data.Patient)}
      asap={appointment.Priority === "ASAP"}
      others={window.data.data.OtherAppointments}
      release={shown && one.data?.data}
      etag={one.data?.etag ?? undefined}
    />
  );
}

function Form({
  AptNum,
  name,
  asap,
  others,
  release,
  etag,
}: ReleaseFormProps & { release: Release | undefined; etag: string | undefined }) {
  const memory = useQueryClient();
  const tell = useTell();
  const today = useToday();
  const { close } = useSidePanel();
  const { missing } = useRights();
  const { lists } = useLists("Operatories");
  const features = useApi("getCapabilities", {}).data?.data?.Parts ?? [];
  const create = useSave("createSchedulingRelease", { record: "the release" });
  const update = useSave("updateSchedulingRelease");
  const withdraw = useSave("withdrawSchedulingRelease");
  const mark = useSave("setAppointmentsPriority");
  /** The release that the fields came from. After it was withdrawn there is none, also when the next step failed. */
  const begun = useRef(release && isOpen(release) ? release : undefined);
  /** The release that is there is changed: from the patient to staff, or back, another one takes its place. */
  const isSameOne = (from: Release | undefined, { choice }: Draft): boolean =>
    from !== undefined && choice !== "None" && (from.Mode === "StaffSchedule") === (choice === "Staff");
  const form = useForm<Draft>({
    stored: { fields: draftOf(release, asap), etag: release ? etag : "none" },
    isNew: false,
    check: (mine, before) => faultsOf(mine, today, isSameOne(begun.current, mine) ? before : undefined),
    send: async (mine, _, version) => {
      const from = begun.current;
      const isToStaff = mine.choice === "Staff";
      if (from && isSameOne(from, mine)) {
        const Body = updatedBy(mine, form.before);
        // Nothing but whether the patient hears of it: of nothing there is nothing to hear.
        if (!Body) return { ok: true, data: from, etag: version ?? null };
        return await update.save({ Path: { ReleaseNum: from.ReleaseNum }, Body }, { etag: version });
      }
      if (from) {
        const saved = await withdraw.save(
          {
            Path: { ReleaseNum: from.ReleaseNum },
            Body: {
              Notify: mine.notify,
              // In one step, so that the visit is never without either. An empty note is said as empty: left out, the old one would go along.
              ...(isToStaff && { HandToStaff: true, Preferences: wishesOf(mine), NoteStaff: mine.noteStaff }),
            },
          },
          { etag: version },
        );
        if (!saved.ok) return saved;
        begun.current = undefined;
        // With the handing over no day can be sent, so another last one follows it.
        const DateLatest = isToStaff && mine.latest !== from.DateLatest ? mine.latest : null;
        if (DateLatest) {
          try {
            const now = await newest(AptNum);
            if (now?.release.Mode === "StaffSchedule") {
              begun.current = now.release;
              const Path = { ReleaseNum: now.release.ReleaseNum };
              return await update.save({ Path, Body: { DateLatest, Notify: false } }, { etag: now.etag ?? undefined });
            }
          } catch (error) {
            return { ok: false, error };
          }
        }
        if (isToStaff || mine.choice === "None") return saved;
      }
      return mine.choice === "None" ? null : await create.save({ Body: createdBy(mine, AptNum) });
    },
    readAgain: async () => {
      try {
        const now = await newest(AptNum);
        begun.current = now && isOpen(now.release) ? now.release : undefined;
        return { fields: draftOf(now?.release, asap), etag: now ? (now.etag ?? undefined) : "none" };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  // What a colleague changes shows by itself until one begins oneself; then it is the one that one began with.
  if (!form.isUnsaved && !form.isSaving) begun.current = release && isOpen(release) ? release : undefined;
  const { mine, faults } = form;
  const locked = blockedText(missing("AppointmentCreate"));
  const readOnly = locked !== undefined;
  const hasAnyTime = hasFeature(features, "/scheduling/releases", "AnyTime") || mine.choice === "AnyTime";
  const isForPatient = mine.choice === "Patient" || mine.choice === "AnyTime";
  const booked = others.find((one) => one.AptNum === release?.BookedAptNum)?.AptDateTime?.slice(0, 10);

  const save = async () => {
    if (!(await form.save())) return false;
    for (const queryKey of [["listSchedulingReleases"], ["getSchedulingRelease"]])
      void memory.invalidateQueries({ queryKey });
    // The urgency is the appointment's ASAP.
    const isUrgent = isAsap(mine.urgency);
    const marked =
      mine.choice !== "Staff" ||
      isUrgent === asap ||
      (await mark
        .save(
          { Body: { AptNums: [AptNum], Priority: isUrgent ? "ASAP" : "Normal", Source: "Schedule" } },
          { screens: screensOf(memory) },
        )
        .then(({ ok }) => ok));
    tell(
      marked
        ? { kind: "done", text: `${name}: ${mine.choice === "None" ? "not released" : "the release is saved"}` }
        : { kind: "warning", text: "The release is saved. The appointment itself still has its old priority." },
    );
    close();
    return true;
  };
  const choices: readonly { value: Choice; text: string }[] = [
    { value: "None", text: "Not released" },
    { value: "Patient", text: "Patient books online" },
    ...(hasAnyTime ? [{ value: "AnyTime" as const, text: "Patient books online, any time" }] : []),
    { value: "Staff", text: "Staff schedule it" },
  ];
  return (
    <Panel
      title={title}
      about={name}
      isUnsaved={form.isUnsaved}
      message={form.trouble ? <Bar kind="danger">{form.trouble}</Bar> : locked && <Bar kind="info">{locked}</Bar>}
      onClose={close}
      {...(!readOnly && { onSave: save, isSaving: form.isSaving })}
    >
      <p>
        {stateText(release, booked) || "Not released"}
        {release?.State === "Exhausted" && ": add options, or hand it to staff"}
      </p>
      <ChoiceField
        label="How it gets its date"
        value={mine.choice}
        choices={choices}
        readOnly={readOnly}
        onChange={(choice) => form.set({ choice })}
      />
      {mine.choice === "Patient" && (
        <Section title="Options">
          <Options
            options={mine.options}
            fault={faults.options}
            today={today}
            readOnly={readOnly}
            onChange={(options) => form.set({ options })}
          />
          <PickManyField
            label="Operatories"
            hint={mine.operatories.length === 0 && !faults.operatories ? "None chosen: the provider's own" : undefined}
            fault={faults.operatories}
            values={new Set(mine.operatories)}
            things="operatories"
            choices={(lists?.Operatories ?? []).map((one) => ({
              value: one.OperatoryNum,
              text: one.OpName,
              isHidden: one.IsHidden,
            }))}
            readOnly={readOnly}
            onChange={(values) => form.set({ operatories: [...values] })}
          />
          <Preview mine={mine} AptNum={AptNum} today={today} isOn={!readOnly} />
        </Section>
      )}
      {mine.choice === "AnyTime" && <Preview mine={mine} AptNum={AptNum} today={today} isOn={!readOnly} />}
      {mine.choice !== "None" && (
        <Fields>
          {isForPatient && (
            <DateField
              label="Earliest"
              value={mine.earliest}
              readOnly={readOnly}
              fault={faults.earliest}
              onChange={form.take("earliest")}
            />
          )}
          <DateField
            label="Latest"
            value={mine.latest}
            readOnly={readOnly}
            fault={faults.latest}
            onChange={form.take("latest")}
          />
        </Fields>
      )}
      {isForPatient && (
        <>
          <Fields>
            <ChoiceField
              label="After visit"
              isWide
              value={mine.after ?? 0}
              choices={[
                { value: 0, text: "None" },
                ...others
                  .filter((one) => one.AptNum !== AptNum && ["Planned", "Scheduled"].includes(one.AptStatus))
                  .map((one) => ({
                    value: one.AptNum,
                    text: [
                      one.AptStatus === "Planned" ? "Planned" : shortDate(one.AptDateTime?.slice(0, 10)),
                      one.ProcDescript,
                    ]
                      .filter(Boolean)
                      .join(": "),
                  })),
              ]}
              readOnly={readOnly}
              onChange={(after) => form.set({ after: after || null })}
            />
            {mine.after !== null && (
              <>
                <TextField
                  label="Days after it, at least"
                  letters={4}
                  inputMode="numeric"
                  value={mine.least}
                  fault={faults.least}
                  readOnly={readOnly}
                  onChange={(least) => form.set({ least })}
                />
                <TextField
                  label="Days after it, at most"
                  letters={4}
                  inputMode="numeric"
                  value={mine.most}
                  fault={faults.most}
                  readOnly={readOnly}
                  onChange={(most) => form.set({ most })}
                />
              </>
            )}
          </Fields>
          <NoteField
            label="Note to the patient"
            rows={2}
            value={mine.notePatient}
            fault={faults.notePatient}
            readOnly={readOnly}
            onChange={(notePatient) => form.set({ notePatient })}
          />
        </>
      )}
      {mine.choice === "Staff" && (
        <>
          <ChoiceField
            label="Urgency"
            hint="Soon and ASAP put the appointment on the ASAP list."
            value={mine.urgency}
            choices={urgencies}
            readOnly={readOnly}
            onChange={(urgency) => form.set({ urgency })}
          />
          <fieldset className={styles.ticks}>
            <legend>Part of the day</legend>
            {partsOfDay.map((part) => (
              <CheckField
                key={part}
                label={part}
                checked={mine.parts.includes(part)}
                readOnly={readOnly}
                onChange={(is) =>
                  form.set({ parts: partsOfDay.filter((one) => (one === part ? is : mine.parts.includes(one))) })
                }
              />
            ))}
          </fieldset>
          <CheckField
            label="Needs an assistant"
            checked={mine.needsAssistant}
            readOnly={readOnly}
            onChange={(needsAssistant) => form.set({ needsAssistant })}
          />
          <CheckField
            label="With the next hygiene visit where possible"
            checked={mine.withRecall}
            readOnly={readOnly}
            onChange={(withRecall) => form.set({ withRecall })}
          />
        </>
      )}
      {mine.choice !== "None" && (
        <NoteField
          label="Note to staff"
          kind="Appointment"
          rows={2}
          value={mine.noteStaff}
          fault={faults.noteStaff}
          readOnly={readOnly}
          onChange={(noteStaff) => form.set({ noteStaff })}
        />
      )}
      {(mine.choice !== "None" || begun.current) && (
        <CheckField
          label="Notify the patient"
          checked={mine.notify}
          readOnly={readOnly}
          onChange={(notify) => form.set({ notify })}
        />
      )}
    </Panel>
  );
}

function Options({
  options,
  fault,
  today,
  readOnly,
  onChange,
}: {
  options: readonly Option[];
  fault: string | null | undefined;
  today: Day;
  readOnly: boolean;
  onChange: (options: readonly Option[]) => void;
}) {
  const change = (at: number, next: Partial<Option>) =>
    onChange(options.map((one, index) => (index === at ? { ...one, ...next } : one)));
  return (
    <>
      {options.length === 0 && <p className={styles.quiet}>None: the provider's own, where there are any.</p>}
      {options.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: an option has nothing else of its own, and they never change places
        <fieldset key={at} className={styles.option}>
          <legend>{`Option ${at + 1}`}</legend>
          <Fields>
            <DateField
              label="First day"
              value={one.from}
              readOnly={readOnly}
              onChange={ifRead((from) => change(at, { from }))}
            />
            <DateField
              label="Last day"
              value={one.to}
              readOnly={readOnly}
              onChange={ifRead((to) => change(at, { to }))}
            />
            <TimeField
              label="Start"
              step={30}
              value={one.start}
              readOnly={readOnly}
              onChange={ifRead((start) => change(at, { start }))}
            />
            <TimeField
              label="End"
              step={30}
              value={one.stop}
              readOnly={readOnly}
              onChange={ifRead((stop) => change(at, { stop }))}
            />
          </Fields>
          <div className={styles.ticks}>
            {weekdays.map((day) => (
              <CheckField
                key={day}
                label={day.slice(0, 3)}
                checked={one.days.includes(day)}
                readOnly={readOnly}
                onChange={(is) =>
                  change(at, { days: weekdays.filter((each) => (each === day ? is : one.days.includes(each))) })
                }
              />
            ))}
          </div>
          <p className={styles.quiet}>{one.days.length === 0 ? "Every day" : ""}</p>
          {!readOnly && (
            <Button kind="link" onPress={() => onChange(options.filter((_, index) => index !== at))}>
              {`Remove option ${at + 1}`}
            </Button>
          )}
        </fieldset>
      ))}
      {fault && (
        <p role="alert" className={styles.fault}>
          {fault}
        </p>
      )}
      {!readOnly && (
        <Button icon="add" onPress={() => onChange([...options, newOption(today)])}>
          Add an option
        </Button>
      )}
    </>
  );
}

/** So long nothing is typed before the times are counted, in milliseconds. */
const rest = 600;

/** How many open times the options give, before anything is saved. */
function Preview({ mine, AptNum, today, isOn }: { mine: Draft; AptNum: number; today: Day; isOn: boolean }) {
  const [words, setWords] = useState("");
  const isRight = !Object.values(faultsOf(mine, today)).some(Boolean);
  const Body = isRight ? JSON.stringify(createdBy(mine, AptNum)) : "";
  useEffect(() => {
    setWords("");
    if (!Body || !isOn) return;
    const waiting = new AbortController();
    const timer = setTimeout(() => {
      read(
        "previewSchedulingReleaseSlots",
        { Query: { From: newOption(today).from ?? today, Days: 21 }, Body: JSON.parse(Body) },
        { signal: waiting.signal },
      ).then(
        ({ data }) => setWords(previewText(data)),
        () => !waiting.signal.aborted && setWords("The open times could not be counted."),
      );
    }, rest);
    return () => {
      clearTimeout(timer);
      waiting.abort();
    };
  }, [Body, isOn, today]);
  return (
    <p role="status" className={styles.quiet}>
      {words}
    </p>
  );
}
