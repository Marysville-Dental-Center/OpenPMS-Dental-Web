// SPDX-License-Identifier: AGPL-3.0-or-later
// A new appointment, or a note for a patient in the book, beside the page one is at. Nothing is stored before Save; without a time it goes on
// the pinboard (FormApptsOther.MakeAppointment).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import type { Answer } from "../../../api/client";
import { useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { type PanelProps, useOpenPanel } from "../../../app/panels";
import { nameOf } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate, timeText } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Loading, Locked } from "../../../ui/States";
import type { Block, Period } from "../book/answers";
import { useFindTime } from "../find/useFindTime";
import { composed, type EditLists, editLists, joined, type Spot, type Window } from "./draft";
import { EditAppointment } from "./Edit";
import styles from "./Edit.module.css";
import { Another, BookFor, ForWhom } from "./forWhom";
import who from "./forWhom.module.css";
import { stepsAfter, useAfterSave } from "./useAfterSave";
import { useEdit } from "./useEdit";

type Inputs = Extract<PanelProps<"appointment">["inputs"], { PatNum: number }>;
const nobody: readonly number[] = [];

export function NewAppointment({ inputs, onClose }: { inputs: Inputs; onClose: () => void }) {
  const { PatNum, at, isNote, IsPlanned } = inputs;
  const { missing } = useRights();
  const right = missing("AppointmentCreate");
  const isAllowed = !right.needs && !right.why;
  const AptStatus = isNote ? "PtNote" : IsPlanned ? "Planned" : at ? "Scheduled" : "UnschedList";
  const answer = useApi(
    "getNewAppointmentEdit",
    {
      Query: { PatNum, AptStatus, ...(at && { AptDate: at.day }), Parts: ["Balances", "EstPatientPortion"] },
    },
    { isOn: isAllowed },
  );
  const { lists, error, refetch } = useLists(...editLists);
  const title = isNote ? "New patient note" : IsPlanned ? "New planned appointment" : "New appointment";
  const window = answer.data?.data;
  const wrong = error ?? (window ? null : answer.error);
  if (window && lists && isAllowed)
    return <Form title={title} status={AptStatus} inputs={inputs} window={window} lists={lists} onClose={onClose} />;
  return (
    <Panel title={title} isWide onClose={onClose}>
      {!isAllowed ? (
        <Locked {...right} />
      ) : wrong ? (
        <NotRead
          error={wrong}
          onRetry={() => {
            refetch();
            if (answer.error) void answer.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Form({
  title,
  status,
  inputs,
  window,
  lists,
  onClose,
}: {
  title: string;
  status: Window["Patient"] extends never ? never : "PtNote" | "Planned" | "Scheduled" | "UnschedList";
  inputs: Inputs;
  window: Window;
  lists: EditLists;
  onClose: () => void;
}) {
  const memory = useQueryClient();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const timeAt = useTimeAt();
  const { after, dialog } = useAfterSave();
  const cancelling = useSave("cancelUnsavedAppointment");
  const { PatNum, at, ProcNums = nobody, Note, ProvNum, onMade } = inputs;
  const { Patient: patient } = window;
  const name = nameOf(patient);
  // As it began: what is read again meanwhile changes no field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once
  const fresh = useMemo(() => {
    const spot: Spot | null = at ?? null;
    const days = memory.getQueriesData<Answer<Period>>({ queryKey: ["getAppointmentPeriod"] });
    const blocks = days.flatMap(([, day]) => (day?.data.Schedules ?? []) as readonly Block[]);
    const draft = composed(patient, spot, blocks, lists);
    const there = new Set(window.Procedures.map((one) => one.ProcNum));
    return {
      spot,
      draft: {
        ...draft,
        AptStatus: status,
        ...(status === "PtNote" && { Pattern: "/X/" }),
        // As it was dictated (NoteDictated and ProvNumDictated of FormApptEdit).
        ...(Note && { Note }),
        ...(ProvNum && { ProvNum }),
        procedures: joined(ProcNums.filter((number) => there.has(number))),
      },
    };
  }, []);
  const findTime = useFindTime();
  /** Set by the button that saves and looks for a time at once. */
  const finds = useRef(false);
  const edit = useEdit({
    window,
    lists,
    fresh,
    onSaved: (placed, mine, before) => {
      const AptNum = placed.Appointment?.AptNum;
      const isOut = !at || placed.Placement === "Unscheduled";
      const steps =
        status === "PtNote" || status === "Planned"
          ? []
          : stepsAfter(placed, mine, before, window.Procedures, lists, true);
      after(name, placed, PatNum, steps, true);
      onClose();
      onMade?.();
      if (!AptNum || status === "Planned") return;
      if (isOut) {
        pin(AptNum);
        if (finds.current) findTime(AptNum);
        else if (!router.history.location.pathname.startsWith("/appointments/book"))
          router.history.push("/appointments/book");
      } else void openPanel("appointment", { AptNum });
    },
  });
  const { form } = edit;
  const close = () => {
    // The audit trail has it that an appointment was begun and given up.
    void cancelling.save({ Body: { PatNum, AptDateTime: at ? timeAt(at.day, at.minutes) : null } });
    onClose();
  };
  const where = lists.Operatories.find((one) => one.OperatoryNum === at?.operatory)?.OpName;
  return (
    <Panel
      title={<ForWhom patient={patient} />}
      about={
        <span className={who.about}>
          {at && (
            <Another
              PatNum={PatNum}
              at={at}
              isNote={status === "PtNote"}
              isUnsaved={form.isUnsaved}
              timeAt={timeAt}
              giveUp={close}
            />
          )}
          <span>
            {[
              title,
              at
                ? `${shortDate(at.day)} ${timeText(at.minutes)}, ${where}`
                : status !== "Planned" && "goes on the pinboard",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      }
      {...(status === "Scheduled" && { saveText: <BookFor patient={patient} /> })}
      isWide
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        finds.current = false;
        await form.save();
        // It closes by itself, and something else may be open by then.
        return false;
      }}
      buttons={
        status === "UnschedList" && (
          <Button
            busy={form.isSaving}
            onPress={() => {
              finds.current = true;
              void form.save();
            }}
          >
            Save and Find a Time
          </Button>
        )
      }
      message={form.trouble ? <Bar kind="danger">{form.trouble}</Bar> : undefined}
      onClose={close}
    >
      {dialog}
      {at && patient.AskToArriveEarly > 0 && (
        <Bar kind="info">{`Ask patient to arrive ${patient.AskToArriveEarly} minutes early at ${timeText(at.minutes - patient.AskToArriveEarly)}.`}</Bar>
      )}
      <EditAppointment
        edit={edit}
        window={window}
        lists={lists}
        blocked={{}}
        layout={({ main, side }) => (
          <div className={styles.room}>
            <div className={styles.parts}>
              <div>{main}</div>
              <div>{side}</div>
            </div>
          </div>
        )}
      />
    </Panel>
  );
}
