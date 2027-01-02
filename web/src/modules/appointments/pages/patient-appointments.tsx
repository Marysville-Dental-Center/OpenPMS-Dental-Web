// SPDX-License-Identifier: AGPL-3.0-or-later
// All appointments of a patient, and the ways to make one: Other Appointments of the Windows app.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { defsOf, type Lists, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { pin, usePins } from "../../../app/pins";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { fromArgb } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { type Day, dayWords, shortDate, timeText, useToday } from "../../../ui/dates";
import { CheckField, NoteField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { LinkRow, Rows } from "../../../ui/Rows";
import { Loading } from "../../../ui/States";
import { minutesOf } from "../book/answers";
import { useFindTime } from "../find/useFindTime";
import styles from "../patient/Patient.module.css";
import {
  type Answer,
  type Group,
  isOverdue,
  type Line,
  linesOf,
  recallText,
  type Shown,
  whyNone,
} from "../patient/rows";
import { useMaking } from "../patient/useMaking";
import { useScheduling } from "../recall/useScheduling";

/** As the old list had it; nothing where nobody has said. */
const genderOf = (gender: Answer["Family"][number]["Gender"]) => (gender === "Unknown" ? null : gender);
const groupNames: Readonly<Record<Group, string>> = {
  coming: "Coming",
  waiting: "Waiting for a time",
  past: "Past",
};
const named = ["Providers", "Defs", "Prefs", "Clinics"] as const;
type Named = Lists<(typeof named)[number]>;

export default function PatientAppointments({ number: PatNum = 0 }: PageProps) {
  const answer = useApi("getPatientAppointments", { Path: { PatNum } });
  const { lists, error, refetch } = useLists(...named);
  const wrong = error ?? (answer.data ? null : answer.error);
  if (wrong)
    return (
      <div className={styles.page}>
        <PageHead title="Appointments" />
        <NotRead
          error={wrong}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      </div>
    );
  if (!answer.data || !lists) return <Loading />;
  return <All key={PatNum} all={answer.data.data} lists={lists} />;
}

interface Head {
  group: Group;
  count: number;
}
type Row = Line | Head;
const isHead = (row: Row): row is Head => "count" in row;

function All({ all, lists }: { all: Answer; lists: Named }) {
  const today = useToday();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const findTime = useFindTime();
  const { missing } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const pins = usePins();
  const beforeMaking = useMaking();
  const { schedule, scheduleFamily, isSaving } = useScheduling();
  const isUpright = useMedia(upright);
  const [hasDone, setDone] = useState(false);
  const { Patient: patient, Family, FamFinUrgNote } = all;
  const { PatNum } = patient;
  const rows = useMemo(() => {
    const lines = linesOf(all, today, hasDone);
    return (["coming", "waiting", "past"] as const).flatMap((group): Row[] => {
      const own = lines.filter((line) => line.group === group);
      return own.length > 0 ? [{ group, count: own.length }, ...own] : [];
    });
  }, [all, today, hasDone]);

  const right = missing("AppointmentCreate");
  const isLocked = Boolean(right.needs || right.why);
  const none = whyNone(patient);
  const creating: Blocked = isLocked ? right : none ? { why: none } : {};
  /** It lies on the pinboard then, and a time is looked for beside the book. */
  const toFind = (AptNum: number) => {
    pin(AptNum);
    findTime(AptNum);
  };
  const make = async (isNote: boolean) => {
    const made = await beforeMaking(PatNum, { isNote });
    if (!made) return;
    if (made.AptNum !== null) toFind(made.AptNum);
    else void openPanel("appointment", { PatNum: made.PatNum, ...(isNote && { isNote: true }) });
  };
  const moving = missing("AppointmentMove");
  const pinning = ({ one }: Line): Blocked => {
    if (patient.IsScheduleRestricted) return { why: none ?? "" };
    if (pins.includes(one.AptNum)) return { why: "It is on the pinboard." };
    if (one.AptStatus === "Complete") return { why: "Not allowed to move a completed appointment from here." };
    return one.AptStatus === "Planned" ? {} : moving;
  };

  /** What the old window asks before one goes on the pinboard (`AppointmentL.OKtoSendToPinboard`). */
  const mayPin = async ({ one }: Line): Promise<boolean> => {
    if (one.AptStatus === "Planned")
      return (
        ![...all.Items, ...all.Undated].some((each) => each.NextAptNum === one.AptNum) ||
        ask({
          title: "Scheduled already",
          text: "The Planned appointment is already scheduled. Do you wish to continue?",
          yes: "Continue",
        })
      );
    return (
      one.AptStatus !== "Scheduled" ||
      ask({
        title: "Move this appointment?",
        text: "Do you really want to move a previously scheduled appointment?",
        yes: "Move",
      })
    );
  };

  const find = async (line: Line) => {
    if (await mayPin(line)) toFind(line.one.AptNum);
  };
  const toDay = ({ one }: Line) => router.history.push(`/appointments/book?date=${one.AptDateTime?.slice(0, 10)}`);

  const colors = defsOf(lists.Defs, "ProgNoteColors", { withHidden: true });
  const hasClinics = lists.Prefs.some((one) => one.PrefName === "EasyNoClinics" && one.ValueString === "0");
  const say = (text: (line: Line) => string) => (row: Row) => (isHead(row) ? "" : text(row));
  const columns: readonly Column<Row>[] = [
    { id: "date", head: "Date", width: 142, text: say(({ one }) => whenOf(one, today)) },
    {
      id: "status",
      head: "Status",
      width: 104,
      isWrapped: true,
      text: say(({ status }) => status),
      show: (row) =>
        !isHead(row) && <Status color={fromArgb(colors[row.color]?.ItemColor ?? 0) ?? undefined}>{row.status}</Status>,
    },
    {
      id: "provider",
      head: "Provider",
      width: hasClinics ? 66 : 82,
      text: say(({ one }) => lists.Providers.find((each) => each.ProvNum === one.ProvNum)?.Abbr ?? ""),
    },
    ...(hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 72,
            ...(isUpright && { isExtra: true }),
            text: say(({ one }) => lists.Clinics.find((each) => each.ClinicNum === one.ClinicNum)?.Abbr ?? ""),
          },
        ]
      : []),
    { id: "minutes", head: "Min", width: 36, align: "right", text: say(({ one }) => String(one.Pattern.length * 5)) },
    {
      id: "procedures",
      head: "Procedures",
      width: isUpright ? 88 : hasClinics ? 92 : 110,
      grow: 1,
      text: say(({ one }) => one.ProcDescript),
    },
    {
      id: "note",
      head: "Notes",
      width: hasClinics ? 88 : 110,
      grow: 1,
      isWrapped: true,
      ...(isUpright && { isExtra: true }),
      text: say(({ one }) => one.Note),
    },
    {
      id: "act",
      head: "Next step",
      width: 80,
      text: () => "",
      // The same stands in the menu of the row, there also with why it can't be done.
      show: (row) => {
        if (isHead(row) || row.group === "past") return null;
        if (row.group === "coming")
          return (
            <button type="button" className={styles.act} onClick={() => toDay(row)}>
              Go To
            </button>
          );
        const { needs, why } = pinning(row);
        return (
          !needs &&
          !why && (
            <button type="button" className={styles.act} onClick={() => void find(row)}>
              Find a time
            </button>
          )
        );
      },
    },
  ];
  const open = ({ one }: Line) => router.history.push(`/appointments/${one.AptNum}`);
  const menu = (chosen: readonly Row[]): MenuEntries => {
    const line = chosen.find((row): row is Line => !isHead(row));
    if (!line) return [];
    const { one } = line;
    return [
      { text: "Open", onSelect: () => open(line) },
      {
        text: "Go To",
        ...((!one.AptDateTime || line.group === "waiting") && { why: "Unable to go to unscheduled appointment." }),
        onSelect: () => toDay(line),
      },
      {
        text: "Copy to Pinboard",
        ...pinning(line),
        onSelect: () =>
          void mayPin(line).then((may) => {
            if (!may) return;
            pin(one.AptNum);
            tell({ kind: "done", text: `${one.ProcDescript || "The appointment"}: on the pinboard` });
          }),
      },
      {
        text: "Find a time",
        ...pinning(line),
        onSelect: () => void find(line),
      },
    ];
  };

  const own = Family.find((one) => one.PatNum === PatNum)?.Recall ?? null;
  const due = Family.filter(({ Recall }) => Recall && !Recall.IsDisabled && !Recall.DateScheduled);
  const recalls: MenuEntries = [
    { heading: `For ${nameOf(patient)}` },
    {
      text: "Make Recall",
      note: recallText(own),
      // Of a patient who was merged the other's recall is meant; that is asked when it is made.
      ...(own || patient.PatStatus !== "Patient" || creating.needs || creating.why
        ? creating
        : { why: "There is no Prophy or Perio recall. One is added under Family, at Recall." }),
      onSelect: () => void schedule(PatNum, null, own?.DateDue ?? null),
    },
    { heading: "For the family" },
    {
      text: "Make Family Recall",
      note: due.map((one) => one.FName).join(", "),
      ...right,
      ...(!isLocked && due.length === 0 && { why: "No recall is due, or all are scheduled already." }),
      onSelect: () => void scheduleFamily(PatNum),
    },
    ...Family.filter((one) => one.PatNum !== PatNum).map((one) => ({
      text: `Recall for ${nameOf(one)}`,
      note: recallText(one.Recall),
      ...right,
      onSelect: () => void schedule(one.PatNum, null, one.Recall?.DateDue ?? null),
    })),
  ];
  const isInactive = patient.PatStatus !== "Patient";
  return (
    <div className={styles.page}>
      <PageHead
        title={`Appointments of ${nameOf(patient)}`}
        actions={
          <>
            <MenuButton entries={recalls} busy={isSaving}>
              Make Recall
            </MenuButton>
            <Button kind="primary" icon="add" onPress={() => void make(false)} {...creating}>
              Make Appt
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[{ text: "Make a patient note", ...creating, onSelect: () => void make(true) }]}
            >
              More for the appointments
            </MenuButton>
          </>
        }
      />
      {isInactive && <Bar kind="warning">{`The status of this patient is ${patient.PatStatus}.`}</Bar>}
      <div className={styles.parts}>
        <div>
          <div className={styles.list}>
            <Grid<Row>
              label="Appointments"
              rows={rows}
              columns={columns}
              rowKey={(row): Key => (isHead(row) ? row.group : row.one.AptNum)}
              heading={(row) => (isHead(row) ? `${groupNames[row.group]} · ${row.count}` : undefined)}
              keepsOrder
              onOpen={(row) => !isHead(row) && open(row)}
              menu={menu}
              empty="No appointment yet."
            />
          </div>
          <CheckField label="Planned ones that are done too" checked={hasDone} onChange={setDone} />
        </div>
        <div className={styles.side}>
          <FamilyCard family={Family} PatNum={PatNum} today={today} />
          <NoteCard key={patient.ApptModNote} PatNum={PatNum} note={patient.ApptModNote} />
          {FamFinUrgNote && (
            <Card title="Urgent note of the family" icon="account">
              <p className={styles.urgent}>{FamFinUrgNote}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** "Jan 12, 9:00 AM". One that lost its place says when it was. */
function whenOf({ AptDateTime, AptStatus }: Shown, today: Day): string {
  if (!AptDateTime || AptStatus === "Planned") return "";
  const day = AptDateTime.slice(0, 10);
  if (AptStatus === "UnschedList") return `Was on ${shortDate(day)}`;
  return `${dayWords(day, today)}, ${timeText(minutesOf(AptDateTime))}`;
}

function FamilyCard({ family, PatNum, today }: { family: Answer["Family"]; PatNum: number; today: Day }) {
  const { select } = usePatient();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const needed = useRights().missing("FamilyModule");
  const openRecalls = () => void openPanel("patient-recall", { PatNum });
  const go = (number: number) =>
    void select(number).then(() => router.history.push(`/patients/${number}/appointments`));
  return (
    <Card
      title="Family recall"
      icon="family"
      actions={
        <Button {...needed} onPress={openRecalls}>
          Recalls of this patient
        </Button>
      }
    >
      <Rows label="Family recall">
        {family.map((one) => (
          <LinkRow
            key={one.PatNum}
            icon="person"
            title={[nameOf(one), one.AgeYears, genderOf(one.Gender)]
              .filter((part) => part !== null && part !== "")
              .join(", ")}
            about={recallText(one.Recall)}
            {...(isOverdue(one.Recall, today) && { aside: <span className={styles.due}>due</span> })}
            onOpen={() => one.PatNum !== PatNum && go(one.PatNum)}
          />
        ))}
      </Rows>
    </Card>
  );
}

/** The patient's note of the appointment book. It is saved by itself, and not over what a colleague has written meanwhile. */
function NoteCard({ PatNum, note }: { PatNum: number; note: string }) {
  const memory = useQueryClient();
  const tell = useTell();
  const { missingAny } = useRights();
  const { save, isSaving } = useSave("updatePatient");
  const [text, setText] = useState(note);
  const [trouble, setTrouble] = useState("");
  const isUnsaved = text !== note;
  useUnsaved(isUnsaved);
  const right = missingAny(["AppointmentsModule", "ChartModule"]);
  const keep = async () => {
    setTrouble("");
    try {
      const { data, etag } = await read("getPatient", { Path: { PatNum } });
      if ((data.ApptModNote ?? "") !== note) {
        setTrouble(`Somebody has changed this note meanwhile: "${data.ApptModNote ?? ""}". Yours still stands here.`);
        return;
      }
      const saved = await save(
        { Path: { PatNum }, Body: { ApptModNote: text } },
        { etag, screens: [{ name: "getPatientAppointments", inputs: { Path: { PatNum } } }] },
      );
      if (!saved.ok) {
        setTrouble(wordsFor(saved.error));
        return;
      }
      tell({ kind: "done", text: "The note is saved" });
      void memory.invalidateQueries({ queryKey: ["getAppointmentPeriod"] });
    } catch (error) {
      setTrouble(wordsFor(error));
    }
  };
  return (
    <Card title="Appointment note" icon="edit">
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <NoteField
        kind="Appointment"
        label="Appointment note"
        labelHidden
        rows={3}
        value={text}
        readOnly={right.needs !== undefined}
        onChange={setText}
      />
      {isUnsaved && (
        <Button kind="primary" busy={isSaving} onPress={() => void keep()}>
          Save
        </Button>
      )}
    </Card>
  );
}
