// SPDX-License-Identifier: AGPL-3.0-or-later
// What the students of a class have done of a course, one student's requirements, and one of them (FormReqStudentsMany, FormReqStudentOne,
// FormReqStudentEdit).
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useNow } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { PatientField } from "../../app/PatientField";
import { useSidePanel } from "../../app/panel";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { type Day, shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { PickField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { courseText } from "./grades";
import { classChoices, courseChoices } from "./Lists";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";
import styles from "./School.module.css";

type Count = Schemas["ClassRequirements"]["Items"][number];
type Requirement = Schemas["StudentRequirement"];

/** Who somebody is in the school: an instructor, a student, or neither, as the front desk. */
export function useMe() {
  const { UserNum } = useSession().session.User;
  const { lists } = useLists("Userods", "Providers");
  const ProvNum = lists?.Userods.find((one) => one.UserNum === UserNum)?.ProvNum;
  const own = lists?.Providers.find((one) => one.ProvNum === ProvNum);
  return { isKnown: lists !== undefined, own, isStudent: Boolean(own && !own.IsInstructor && own.SchoolClassNum) };
}
export const personText = (one: { LName?: string; FName?: string } | undefined): string =>
  [one?.LName, one?.FName].filter(Boolean).join(", ");

const countColumns: readonly Column<Count>[] = [
  { id: "last", head: "Last", width: 150, grow: 1, text: ({ LName }) => LName },
  { id: "first", head: "First", width: 150, grow: 1, text: ({ FName }) => FName },
  {
    id: "done",
    head: "Done",
    width: 70,
    align: "right",
    text: (one) => String(one.CountCompleted),
    sortBy: (one) => one.CountCompleted,
  },
  { id: "all", head: "Of", width: 60, align: "right", text: (one) => String(one.Count), sortBy: (one) => one.Count },
];

export function ClassRequirements() {
  const [{ class: wantedClass, course: wantedCourse }, setAddress] = useAddress();
  const { lists, error, refetch } = useLists("SchoolClasses", "SchoolCourses");
  const SchoolClassNum = Number(wantedClass) || (lists?.SchoolClasses[0]?.SchoolClassNum ?? 0);
  const SchoolCourseNum = Number(wantedCourse) || (lists?.SchoolCourses[0]?.SchoolCourseNum ?? 0);
  const isChosen = SchoolClassNum > 0 && SchoolCourseNum > 0;
  const answer = useApi(
    "listClassRequirements",
    { Query: { SchoolClassNum, SchoolCourseNum } },
    { isOn: isChosen, keepsLast: true },
  );
  return (
    <Part
      title="Student Requirements"
      isReady={lists !== undefined && (!isChosen || answer.data !== undefined)}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
    >
      {lists && (
        <div className={styles.filters}>
          <PickField
            label="Class"
            value={SchoolClassNum || null}
            choices={classChoices(lists.SchoolClasses)}
            onChange={(next) => setAddress({ class: String(next) }, { replace: true })}
          />
          <PickField
            label="Course"
            value={SchoolCourseNum || null}
            choices={courseChoices(lists.SchoolCourses)}
            onChange={(next) => setAddress({ course: String(next) }, { replace: true })}
          />
        </div>
      )}
      <Table
        label="Student Requirements"
        rows={isChosen ? (answer.data?.data.Items ?? []) : []}
        columns={countColumns}
        keyOf={({ ProvNum }) => ProvNum}
        onOpen={({ ProvNum }) => setAddress({ student: String(ProvNum) })}
        empty={isChosen ? "This class has no students." : "There is no class or no course yet."}
      />
    </Part>
  );
}

/** "01/12/2027 2:30 PM, Crown" */
const visitText = ({ AptDateTime, ProcDescript, AptNum }: Requirement): string => {
  if (!AptNum) return "";
  const [hours = 0, minutes = 0] = (AptDateTime ?? "").slice(11, 16).split(":").map(Number);
  const when = AptDateTime ? `${shortDate(AptDateTime.slice(0, 10))} ${timeText(hours * 60 + minutes)}` : "Unscheduled";
  return [when, ProcDescript].filter(Boolean).join(", ");
};
const columns: readonly Column<Requirement>[] = [
  { id: "course", head: "Course", width: 110, text: ({ CourseID }) => CourseID },
  { id: "requirement", head: "Requirement", width: 200, grow: 2, text: ({ Descript }) => Descript },
  {
    id: "done",
    head: "Done",
    width: 90,
    text: ({ DateCompleted }) => shortDate(DateCompleted),
    sortBy: ({ DateCompleted }) => DateCompleted ?? "",
  },
  { id: "patient", head: "Patient", width: 150, grow: 1, text: personText },
  { id: "appointment", head: "Appointment", width: 200, grow: 1, text: visitText },
];

export function StudentRequirements({ ProvNum }: { ProvNum: number }) {
  const [, setAddress] = useAddress();
  const { lists } = useLists("Providers");
  const answer = useApi("listStudentRequirements", { Query: { ProvNum } });
  const { open, close } = useSidePanel();
  const student = personText(lists?.Providers.find((one) => one.ProvNum === ProvNum));
  return (
    <Part
      title={`Student Requirements${student && `: ${student}`}`}
      isReady={answer.data !== undefined}
      error={answer.error}
      onRetry={() => void answer.refetch()}
      buttons={<Button onPress={() => setAddress({ student: undefined })}>The whole class</Button>}
    >
      <Table
        label="Requirements of the student"
        rows={answer.data?.data.Items ?? []}
        columns={columns}
        keyOf={({ ReqStudentNum }) => ReqStudentNum}
        onOpen={(one) =>
          void open(<RequirementPanel row={one} student={student} onClose={close} />, {
            name: `student requirement ${one.ReqStudentNum}`,
          })
        }
        empty="No requirements."
      />
    </Part>
  );
}

interface Draft {
  DateCompleted: Day | null;
  InstructorNum: number | null;
  PatNum: number | null;
  AptNum: number | null;
}
const draftOf = (one: Schemas["ReqStudent"]): Draft & { of: number | null } => ({
  DateCompleted: one.DateCompleted?.slice(0, 10) ?? null,
  InstructorNum: one.InstructorNum || null,
  PatNum: one.PatNum || null,
  AptNum: one.AptNum || null,
  of: one.ProvNum ?? null,
});

function RequirementPanel({ row, student, onClose }: { row: Requirement; student: string; onClose: () => void }) {
  const ReqStudentNum = row.ReqStudentNum;
  const { day: today } = useNow();
  const { lists } = useLists("Providers", "SchoolCourses");
  const me = useMe();
  const updating = useSave("updateReqStudent");
  const deleting = useSave("deleteReqStudent");
  const read = async () => {
    const { data, etag } = await readNow("getReqStudent", { Path: { ReqStudentNum } });
    return { fields: draftOf(data), etag: etag ?? undefined };
  };
  const course = lists?.SchoolCourses.find((one) => one.SchoolCourseNum === row.SchoolCourseNum);
  return (
    <Loaded num={ReqStudentNum} blank={draftOf({})} read={read} title="Student Requirement" onClose={onClose}>
      {(stored) => {
        if (!me.isKnown) return <Loading />;
        // The API decides; this says it before somebody types.
        const { InstructorNum, of } = stored.fields;
        const why = me.isStudent
          ? me.own?.ProvNum !== of
            ? "Students may only edit their own requirements."
            : undefined
          : me.own?.IsInstructor && InstructorNum && InstructorNum !== me.own.ProvNum
            ? "Another instructor has this requirement."
            : undefined;
        return (
          <Record
            title="Student Requirement"
            about={student}
            num={ReqStudentNum}
            stored={stored}
            blocked={why ? { why } : {}}
            check={() => ({})}
            send={(_, { of: __, ...changes }, etag) =>
              updating.save({ Path: { ReqStudentNum }, Body: changes }, { etag })
            }
            readAgain={read}
            {...(!me.isStudent && {
              erase: {
                title: "Delete this student requirement?",
                text: "One that the class still needs can't be deleted.",
                send: (etag: string | undefined) => deleting.save({ Path: { ReqStudentNum } }, { etag }),
              },
            })}
            lists={["listStudentRequirements", "listClassRequirements"]}
            done="The requirement is saved."
            onClose={onClose}
          >
            {(form, readOnly) => (
              <>
                <Facts
                  facts={[
                    { name: "Course", value: course ? courseText(course) : row.CourseID },
                    { name: "Requirement", value: row.Descript },
                    {
                      name: "Appointment",
                      value: form.mine.AptNum && form.mine.AptNum === row.AptNum ? visitText(row) : "None",
                    },
                  ]}
                />
                <DateField
                  label="Date Completed"
                  value={form.mine.DateCompleted}
                  readOnly={readOnly || me.isStudent}
                  onChange={form.take("DateCompleted")}
                />
                {!readOnly && !me.isStudent && <Button onPress={() => form.set({ DateCompleted: today })}>Now</Button>}
                {/* Another patient, or none, has no part in that appointment. */}
                <PatientField
                  label="Patient"
                  canBeNone
                  value={form.mine.PatNum}
                  readOnly={readOnly}
                  onChange={(PatNum) => form.set({ PatNum, AptNum: null })}
                />
                {form.mine.AptNum !== null && !readOnly && (
                  <Button onPress={() => form.set({ AptNum: null })}>Detach the appointment</Button>
                )}
                <PickField
                  label="Instructor"
                  canBeNone
                  value={form.mine.InstructorNum}
                  readOnly={readOnly || me.isStudent}
                  choices={(lists?.Providers ?? [])
                    .filter((one) => one.IsInstructor)
                    .map((one) => ({
                      value: one.ProvNum,
                      text: personText(one),
                      isHidden: one.IsHidden && one.ProvNum !== form.mine.InstructorNum,
                    }))}
                  onChange={form.take("InstructorNum")}
                />
              </>
            )}
          </Record>
        );
      }}
    </Loaded>
  );
}
