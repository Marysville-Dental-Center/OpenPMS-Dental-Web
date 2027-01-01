// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment on a page of its own: all of it can be changed here, and waits for Save.
import { useRouter } from "@tanstack/react-router";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { isPrefOn, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useTell } from "../../../app/notice";
import { PatientAlerts } from "../../../app/PatientAlerts";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { useWhose } from "../../../app/whose";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Empty, Loading } from "../../../ui/States";
import { want } from "../act/asked";
import { menuOf } from "../act/menu";
import { subjectOf } from "../act/rules";
import { TasksPanel } from "../act/TasksPanel";
import { useActs } from "../act/useActs";
import { useCalls } from "../act/useCalls";
import { useVisitEntries } from "../act/useVisit";
import { ConfirmText } from "../confirm/ConfirmText";
import { type Draft, type EditLists, editLists, isNote, numbersIn, type Window } from "../edit/draft";
import { EditAppointment } from "../edit/Edit";
import styles from "../edit/Edit.module.css";
import { stepsAfter, useAfterSave } from "../edit/useAfterSave";
import { useEdit } from "../edit/useEdit";
import { useFollowAsap } from "../release/useFollowAsap";

export default function AppointmentPage({ number: AptNum = 0 }: PageProps) {
  const answer = useApi("getAppointmentEdit", { Path: { AptNum } });
  const { lists, error, refetch } = useLists(...editLists);
  const window = answer.data?.data;
  useWhose(window?.Patient.PatNum, null);
  const wrong = error ?? (window ? null : answer.error);
  if (wrong)
    return (
      <div className={styles.page}>
        <PageHead title="Appointment" />
        <NotRead
          error={wrong}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      </div>
    );
  if (!window || !lists) return <Loading />;
  if (!window.Appointment)
    return (
      <Empty title="Appointment no longer exists">
        <p>Somebody has deleted it.</p>
      </Empty>
    );
  return <Stored key={AptNum} window={window} lists={lists} />;
}

const settled: Partial<Record<Draft["AptStatus"], string>> = {
  Scheduled: "Scheduled",
  Complete: "Complete",
  UnschedList: "Unscheduled List",
  Broken: "Broken",
  Planned: "Planned",
};

function Stored({ window, lists }: { window: Window; lists: EditLists }) {
  const router = useRouter();
  const { select } = usePatient();
  const { missing } = useRights();
  const acts = useActs();
  const callsOf = useCalls();
  const openPanel = useOpenPanel();
  const { open } = useSidePanel();
  const { after, dialog } = useAfterSave();
  const followAsap = useFollowAsap();
  const tell = useTell();
  const stored = window.Appointment;
  const { Patient: patient } = window;
  const { PatNum } = patient;
  const name = nameOf(patient);
  const edit = useEdit({
    window,
    lists,
    onSaved: (placed, mine, before) => {
      if (mine.AptStatus === "Planned" && mine.isAsap !== before.isAsap)
        void followAsap([stored?.AptNum ?? 0], mine.isAsap).then(
          (count) =>
            count > 0 &&
            tell({ kind: "warning", text: "It is saved, but its scheduling release still has the old urgency." }),
        );
      after(name, placed, PatNum, stepsAfter(placed, mine, before, window.Procedures, lists, false), false);
    },
  });

  const { form, AptNum } = edit;
  const status = stored?.AptStatus ?? "None";
  const blocked = missing(status === "Complete" ? "AppointmentCompleteEdit" : "AppointmentEdit");
  const canSave = !blocked.needs && !blocked.why;
  const save = () => void form.save();
  useKeys(canSave ? [{ keys: "Ctrl+S", does: "Save", run: save }] : []);

  const on = numbersIn(form.before.procedures);
  const subject = subjectOf(
    { ...stored, ETag: stored?.ETag ?? "" },
    patient,
    window.Procedures.filter((one) => on.has(one.ProcNum ?? 0)).map((one) => one.CodeNum ?? 0),
  );
  /** What is done with the appointment is done with the stored one. */
  const unsaved: Blocked = form.isUnsaved ? { why: "Save first what you changed." } : {};
  const first = (one: Blocked): Blocked => (form.isUnsaved ? unsaved : one);
  const isOnlyNote = isNote(status);
  const today = useToday();
  const ofVisit = useVisitEntries(
    {
      AptNum,
      PatNum,
      AppointmentTypeNum: stored?.AppointmentTypeNum ?? null,
      AptStatus: status,
      isToday: stored?.AptDateTime?.slice(0, 10) === today,
    },
    [patient.LName, patient.FName].filter(Boolean).join(", "),
  );
  const entries: MenuEntries = menuOf(subject, acts, {
    onAppointments: () => void select(PatNum).then(() => router.history.push(`/patients/${PatNum}/appointments`)),
    onTasks: () => void open(<TasksPanel one={subject} />, { name: `tasks ${AptNum}`, keepsPage: true }),
    onOrtho: isPrefOn(lists.Prefs, "ApptModuleShowOrthoChartItem")
      ? () => void select(PatNum).then(() => router.history.push(`/patients/${PatNum}/ortho`))
      : undefined,
    onText: () => void openPanel("text-message", { PatNum }, { keepsPage: true }),
    onConfirmText: () => void open(<ConfirmText AptNum={AptNum} />, { name: `confirm ${AptNum}`, keepsPage: true }),
    texting: missing("TextMessageSend"),
    calls: callsOf(patient),
  })
    .concat([
      "line",
      {
        text: "Audit Trail",
        ...missing("ViewAppointmentAuditTrail"),
        onSelect: () => void openPanel("audit", { Kind: "Appointment", PatNum, Key: AptNum }, { keepsPage: true }),
      },
      ...(isOnlyNote ? [] : ofVisit),
    ])
    .map((entry) =>
      typeof entry === "object" &&
      "text" in entry &&
      form.isUnsaved &&
      !/^(Patient App|Appointment T|Send T|Call |Audit|Visit S)/.test(entry.text)
        ? { ...entry, ...unsaved }
        : entry,
    );

  // Back to scheduled is a change like any other. Whatever else it can become is done with the buttons above.
  const states = isOnlyNote
    ? [
        { value: "PtNote" as const, text: "Patient Note" },
        { value: "PtNoteCompleted" as const, text: "Completed Pt. Note" },
      ]
    : [
        { value: status, text: settled[status] ?? status },
        ...(status === "Complete" || status === "Broken" ? [{ value: "Scheduled" as const, text: "Scheduled" }] : []),
      ];
  const title = { Planned: "Planned appointment of ", PtNote: "Patient note of ", PtNoteCompleted: "Patient note of " };
  return (
    <div className={styles.page}>
      {dialog}
      <PageHead
        title={`${title[status as keyof typeof title] ?? ""}${name}`}
        about={[patient.AgeYears !== null && `${patient.AgeYears} years`, `#${PatNum}`].filter(Boolean).join(" · ")}
        actions={
          <>
            {form.isUnsaved && <span className={styles.quiet}>Not saved yet</span>}
            <Button kind="primary" busy={form.isSaving} onPress={save} {...blocked}>
              Save
            </Button>
            {status !== "Complete" && status !== "Planned" && (
              <Button
                onPress={() => want({ act: "complete", one: subject })}
                {...first(acts.blocked("complete", subject))}
              >
                Complete
              </Button>
            )}
            {!isOnlyNote && status !== "Planned" && (
              <Button onPress={() => want({ act: "break", one: subject })} {...first(acts.blocked("break", subject))}>
                Break
              </Button>
            )}
            <MenuButton icon="more" iconOnly entries={entries}>
              More for this appointment
            </MenuButton>
          </>
        }
      >
        <PatientAlerts PatNum={PatNum} isSmall={false} />
      </PageHead>
      {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      {window.OtherAppointments.some((one) => one.NextAptNum === AptNum && one.AptStatus === "Complete") && (
        <Bar kind="info">The appointment that was made from this plan is complete.</Bar>
      )}
      <EditAppointment
        edit={edit}
        window={window}
        lists={lists}
        blocked={blocked}
        status={
          states.length > 1 ? (
            <ChoiceField
              label="Status"
              labelHidden
              value={form.mine.AptStatus}
              choices={states}
              readOnly={!canSave}
              onChange={(AptStatus) => form.set({ AptStatus })}
            />
          ) : (
            <span>{states[0]?.text}</span>
          )
        }
        layout={({ main, side }) => (
          <div className={styles.room}>
            <div className={styles.parts}>
              <div>{main}</div>
              <div>{side}</div>
            </div>
          </div>
        )}
      />
    </div>
  );
}
