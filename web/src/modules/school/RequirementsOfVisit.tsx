// SPDX-License-Identifier: AGPL-3.0-or-later
// Which requirements students do in an appointment, and who instructs them (FormReqAppt).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { screensNow, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Fields } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { PickField, PickManyField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { classChoices, courseChoices } from "./Lists";
import { personText } from "./Requirements";
import styles from "./School.module.css";

type Stored = Schemas["ReqStudent"];
interface Props {
  AptNum: number;
  PatNum: number;
  onClose: () => void;
}
interface Made {
  ReqNeededNum: number;
  ProvNum: number;
  Descript: string;
}

export function RequirementsOfVisit(props: Props) {
  const answer = useApi(
    "listReqStudents",
    { Query: { AptNum: props.AptNum, Limit: 1_000 } },
    { old: { types: ["reqstudent.*"] } },
  );
  const stored = answer.data?.data.Items;
  if (stored) return <Form {...props} stored={stored} />;
  return (
    <Panel title="Student Requirements for Appointment" onClose={props.onClose}>
      {answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />}
    </Panel>
  );
}

function Form({ AptNum, PatNum, stored, onClose }: Props & { stored: readonly Stored[] }) {
  const memory = useQueryClient();
  const { rows } = usePatients([PatNum]);
  const { lists } = useLists("SchoolClasses", "SchoolCourses", "Providers");
  const needed = useApi("getAllReqNeededs", {}, { old: { types: ["reqneeded.*"] } });
  const { save, isSaving } = useSave("saveAppointmentRequirements", { record: "the requirements of the appointment" });
  const [trouble, setTrouble] = useState("");
  const [made, setMade] = useState<readonly Made[]>([]);
  /** As each stood there when somebody took it off. */
  const [removed, setRemoved] = useState<ReadonlyMap<number, Stored>>(new Map());
  /** Undefined: nobody has chosen another one. */
  const [instructor, setInstructor] = useState<number | null | undefined>(undefined);
  const [ofClass, setClass] = useState<number | null>(null);
  const [ofCourse, setCourse] = useState<number | null>(null);
  const [student, setStudent] = useState<number | null>(null);
  const [wanted, setWanted] = useState<ReadonlySet<number>>(new Set());

  const SchoolClassNum = ofClass ?? lists?.SchoolClasses[0]?.SchoolClassNum ?? null;
  const SchoolCourseNum = ofCourse ?? lists?.SchoolCourses[0]?.SchoolCourseNum ?? null;
  const personOf = (num: number | null | undefined) => personText(lists?.Providers.find((one) => one.ProvNum === num));
  const shownInstructor = instructor === undefined ? stored[0]?.InstructorNum || null : instructor;
  const left = stored.filter(({ ReqStudentNum = 0 }) => !removed.has(ReqStudentNum));
  const students = (lists?.Providers ?? []).filter(
    (one) => one.SchoolClassNum === SchoolClassNum && !one.IsInstructor && !one.IsHidden,
  );
  const offered = (needed.data?.data.Items ?? [])
    .filter((one) => one.SchoolClassNum === SchoolClassNum && one.SchoolCourseNum === SchoolCourseNum)
    .map((one) => ({ value: one.ReqNeededNum ?? 0, text: one.Descript ?? "" }));
  const chosen = offered.filter(({ value }) => wanted.has(value));
  // The instructor of one that is completed stays, and so does one that is theirs already.
  const handedOn =
    instructor === undefined
      ? []
      : left.filter((one) => !one.DateCompleted && (one.InstructorNum || null) !== instructor);
  const isUnsaved = made.length > 0 || removed.size > 0 || handedOn.length > 0;

  const add = () => {
    if (student === null) return;
    setMade([...made, ...chosen.map(({ value, text }) => ({ ReqNeededNum: value, ProvNum: student, Descript: text }))]);
    setWanted(new Set());
  };
  const store = async () => {
    setTrouble("");
    if (!isUnsaved) return true;
    // They have no version here: one that somebody has completed or handed on since is looked at again first.
    const changed = stored.filter((one) => {
      const then = removed.get(one.ReqStudentNum ?? 0);
      return then && JSON.stringify(then) !== JSON.stringify(one);
    });
    if (changed.length > 0) {
      setRemoved(new Map([...removed].filter(([num]) => !changed.some((one) => one.ReqStudentNum === num))));
      setTrouble(
        `Someone else has changed this just now, so it isn't removed: ${changed.map(({ Descript }) => Descript).join(", ")}.`,
      );
      return false;
    }
    // What isn't named stays as it is, so only what somebody did here goes.
    const saved = await save(
      {
        Body: {
          AptNum,
          Items: [
            ...handedOn.map(({ ReqStudentNum = 0 }) => ({ ReqStudentNum, InstructorNum: instructor ?? null })),
            ...made.map(({ ReqNeededNum, ProvNum }) => ({ ReqNeededNum, ProvNum, InstructorNum: shownInstructor })),
          ],
          Removed: [...removed.keys()],
        },
      },
      { screens: screensNow(memory, ["getAppointmentEdit"]) },
    );
    for (const name of ["listReqStudents", "listStudentRequirements", "listClassRequirements"])
      void memory.invalidateQueries({ queryKey: [name] });
    if (!saved.ok) setTrouble(troubleOf(saved.error).title);
    return saved.ok;
  };
  return (
    <Panel
      title="Student Requirements for Appointment"
      about={rows?.[0] && nameOf(rows[0])}
      message={trouble ? <Bar kind="danger">{trouble}</Bar> : undefined}
      isUnsaved={isUnsaved}
      isSaving={isSaving}
      onSave={store}
      onClose={onClose}
    >
      <PickField
        label="Instructor"
        canBeNone
        value={shownInstructor}
        choices={(lists?.Providers ?? [])
          .filter((one) => one.IsInstructor && (!one.IsHidden || one.ProvNum === shownInstructor))
          .map((one) => ({ value: one.ProvNum, text: personText(one) }))}
        onChange={setInstructor}
      />
      <Section title={`Attached: ${left.length + made.length}`}>
        {left.length + made.length === 0 && <p className={styles.quiet}>None yet.</p>}
        <ul className={styles.rows}>
          {left.map((one) => (
            <li key={one.ReqStudentNum} className={styles.head}>
              <span>{`${personOf(one.ProvNum)}: ${one.Descript ?? ""}${one.DateCompleted ? ", completed" : ""}`}</span>
              <Button kind="subtle" onPress={() => setRemoved(new Map(removed).set(one.ReqStudentNum ?? 0, one))}>
                {`Remove ${one.Descript ?? ""}`}
              </Button>
            </li>
          ))}
          {made.map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a new one has no number, and the same can stand there twice
            <li key={`new ${at}`} className={styles.head}>
              <span>{`${personOf(one.ProvNum)}: ${one.Descript}`}</span>
              <Button kind="subtle" onPress={() => setMade(made.filter((_, index) => index !== at))}>
                {`Remove ${one.Descript}`}
              </Button>
            </li>
          ))}
        </ul>
        {removed.size > 0 && (
          <p className={styles.quiet}>{`Save deletes ${removed.size} of the student's requirements.`}</p>
        )}
      </Section>
      <Section title="Add">
        {needed.error && !needed.data ? (
          <NotRead error={needed.error} onRetry={() => void needed.refetch()} />
        ) : (
          <Fields>
            <PickField
              label="Class"
              value={SchoolClassNum}
              choices={classChoices(lists?.SchoolClasses ?? [])}
              onChange={(next) => {
                setClass(next);
                setStudent(null);
                setWanted(new Set());
              }}
            />
            <PickField
              label="Course"
              value={SchoolCourseNum}
              choices={courseChoices(lists?.SchoolCourses ?? [])}
              onChange={(next) => {
                setCourse(next);
                setWanted(new Set());
              }}
            />
            <PickField
              label="Student"
              value={student}
              none="Choose a student"
              choices={students.map((one) => ({ value: one.ProvNum, text: personText(one) }))}
              onChange={setStudent}
            />
            <PickManyField
              label="Requirements"
              things="requirements"
              none="Choose some"
              values={wanted}
              choices={offered}
              onChange={setWanted}
            />
          </Fields>
        )}
        <Button
          icon="add"
          why={
            student === null
              ? "Choose a student first."
              : chosen.length === 0
                ? "Please select at least one requirement first."
                : undefined
          }
          onPress={add}
        >
          Add
        </Button>
      </Section>
    </Panel>
  );
}
