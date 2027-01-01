// SPDX-License-Identifier: AGPL-3.0-or-later
// The classes of students and the courses (FormSchoolClasses, FormSchoolClassEdit, FormSchoolCourses, FormSchoolCourseEdit).
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { type ListRows, useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Fields, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { classText, courseText } from "./grades";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";

type Class = Schemas["SchoolClass"];
type Course = Schemas["SchoolCourse"];
const again = (list: string) => [`getReferenceData ${list}`];

const classColumns: readonly Column<Class>[] = [
  { id: "year", head: "Graduation Year", width: 130, text: ({ GradYear }) => String(GradYear || "") },
  { id: "description", head: "Description", width: 260, grow: 1, text: ({ Descript }) => Descript ?? "" },
];

export function Classes() {
  const { lists, error, refetch } = useLists("SchoolClasses");
  const { open, close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const show = (num: number | null) =>
    void open(<ClassPanel num={num} onClose={close} />, { name: `school class ${num ?? "new"}` });
  return (
    <Part
      title="Dental School Classes"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      add={{ ...blocked, onPress: () => show(null) }}
    >
      <Table
        label="Dental School Classes"
        rows={lists?.SchoolClasses ?? []}
        columns={classColumns}
        keyOf={({ SchoolClassNum }) => SchoolClassNum ?? 0}
        onOpen={({ SchoolClassNum }) => show(SchoolClassNum ?? 0)}
        empty="No classes yet."
      />
    </Part>
  );
}

interface ClassDraft {
  GradYear: string;
  Descript: string;
}
const draftOfClass = ({ GradYear, Descript = "" }: Class): ClassDraft => ({
  GradYear: GradYear ? String(GradYear) : "",
  Descript,
});
const isYear = (text: string) => /^\d{4}$/.test(text.trim());
const bodyOfClass = ({ GradYear, ...rest }: Partial<ClassDraft>) => ({
  ...rest,
  ...(GradYear !== undefined && { GradYear: Number(GradYear) }),
});

function ClassPanel({ num, onClose }: { num: number | null; onClose: () => void }) {
  const blocked = useRights().missing("Setup");
  const creating = useSave("createSchoolClass", { record: "the class" });
  const updating = useSave("updateSchoolClass");
  const deleting = useSave("deleteSchoolClass");
  const read = async (SchoolClassNum: number) => {
    const { data, etag } = await readNow("getSchoolClass", { Path: { SchoolClassNum } });
    return { fields: draftOfClass(data), etag: etag ?? undefined };
  };
  return (
    <Loaded num={num} blank={draftOfClass({})} read={read} title="Dental School Class" onClose={onClose}>
      {(stored) => (
        <Record<ClassDraft>
          title={num === null ? "New Dental School Class" : "Dental School Class"}
          num={num}
          stored={stored}
          blocked={blocked}
          check={({ GradYear }) => ({
            GradYear:
              GradYear.trim() === ""
                ? "Please enter a graduation year."
                : isYear(GradYear)
                  ? null
                  : "A year with four digits",
          })}
          send={(mine, changes, etag) =>
            num === null
              ? creating.save({ Body: { GradYear: Number(mine.GradYear), Descript: mine.Descript } })
              : updating.save({ Path: { SchoolClassNum: num }, Body: bodyOfClass(changes) }, { etag })
          }
          readAgain={() => read(num ?? 0)}
          erase={{
            title: "Delete this Dental School Class?",
            text: "A class that has students or requirements can't be deleted.",
            send: (etag) => deleting.save({ Path: { SchoolClassNum: num ?? 0 } }, { etag }),
          }}
          lists={again("SchoolClasses")}
          done="The class is saved."
          onClose={onClose}
        >
          {({ mine, take, faults }, readOnly) => (
            <Fields>
              <TextField
                label="Graduation Year"
                required
                letters={5}
                inputMode="numeric"
                value={mine.GradYear}
                fault={faults.GradYear}
                readOnly={readOnly}
                onChange={take("GradYear")}
              />
              <TextField
                label="Description"
                hint="Such as Dental or Hygiene"
                maxLength={255}
                value={mine.Descript}
                readOnly={readOnly}
                onChange={take("Descript")}
              />
            </Fields>
          )}
        </Record>
      )}
    </Loaded>
  );
}

const courseColumns: readonly Column<Course>[] = [
  { id: "id", head: "Course ID", width: 130, text: ({ CourseID }) => CourseID ?? "" },
  { id: "description", head: "Description", width: 260, grow: 1, text: ({ Descript }) => Descript ?? "" },
];

export function Courses() {
  const { lists, error, refetch } = useLists("SchoolCourses");
  const { open, close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const show = (num: number | null) =>
    void open(<CoursePanel num={num} onClose={close} />, { name: `school course ${num ?? "new"}` });
  return (
    <Part
      title="Dental School Courses"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      add={{ ...blocked, onPress: () => show(null) }}
    >
      <Table
        label="Dental School Courses"
        rows={lists?.SchoolCourses ?? []}
        columns={courseColumns}
        keyOf={({ SchoolCourseNum }) => SchoolCourseNum ?? 0}
        onOpen={({ SchoolCourseNum }) => show(SchoolCourseNum ?? 0)}
        empty="No courses yet."
      />
    </Part>
  );
}

type CourseDraft = Pick<Required<Course>, "CourseID" | "Descript">;
const draftOfCourse = ({ CourseID = "", Descript = "" }: Course): CourseDraft => ({ CourseID, Descript });

function CoursePanel({ num, onClose }: { num: number | null; onClose: () => void }) {
  const blocked = useRights().missing("Setup");
  const creating = useSave("createSchoolCourse", { record: "the course" });
  const updating = useSave("updateSchoolCourse");
  const deleting = useSave("deleteSchoolCourse");
  const read = async (SchoolCourseNum: number) => {
    const { data, etag } = await readNow("getSchoolCourse", { Path: { SchoolCourseNum } });
    return { fields: draftOfCourse(data), etag: etag ?? undefined };
  };
  return (
    <Loaded num={num} blank={draftOfCourse({})} read={read} title="Dental School Course" onClose={onClose}>
      {(stored) => (
        <Record<CourseDraft>
          title={num === null ? "New Dental School Course" : "Dental School Course"}
          num={num}
          stored={stored}
          blocked={blocked}
          check={() => ({})}
          send={(mine, changes, etag) =>
            num === null
              ? creating.save({ Body: mine })
              : updating.save({ Path: { SchoolCourseNum: num }, Body: changes }, { etag })
          }
          readAgain={() => read(num ?? 0)}
          erase={{
            title: "Delete this Course?",
            text: "A course that requirements or evaluations use can't be deleted.",
            send: (etag) => deleting.save({ Path: { SchoolCourseNum: num ?? 0 } }, { etag }),
          }}
          lists={again("SchoolCourses")}
          done="The course is saved."
          onClose={onClose}
        >
          {({ mine, take }, readOnly) => (
            <Fields>
              <TextField
                label="Course ID"
                hint="Such as PEDO 732"
                maxLength={255}
                value={mine.CourseID}
                readOnly={readOnly}
                onChange={take("CourseID")}
              />
              <TextField
                label="Description"
                maxLength={255}
                value={mine.Descript}
                readOnly={readOnly}
                onChange={take("Descript")}
              />
            </Fields>
          )}
        </Record>
      )}
    </Loaded>
  );
}

/** What one chooses of the two lists on several parts. */
export const classChoices = (rows: readonly ListRows["SchoolClasses"][]) =>
  rows.map((one) => ({ value: one.SchoolClassNum, text: classText(one) }));
export const courseChoices = (rows: readonly ListRows["SchoolCourses"][]) =>
  rows.map((one) => ({ value: one.SchoolCourseNum, text: courseText(one) }));
