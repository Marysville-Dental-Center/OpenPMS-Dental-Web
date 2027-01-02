// SPDX-License-Identifier: AGPL-3.0-or-later
// The evaluations of chosen courses, instructors and students in a period, to read, print or keep as a file (FormEvaluationReport).

import { useRef, useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useNow } from "../../app/clock";
import { asCsv, keep } from "../../app/exports";
import { useLists } from "../../app/lists";
import { PrintList } from "../../app/PrintList";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { addMonths, type Day, shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import { PickManyField } from "../../ui/PickField";
import { ifRead } from "../../ui/wrong";
import { scaleWords, shown } from "./grades";
import { courseChoices } from "./Lists";
import { Part } from "./Part";
import { personText, useMe } from "./Requirements";
import { useScales } from "./Scales";
import styles from "./School.module.css";

type Evaluation = Schemas["Evaluation"];
interface Choice {
  from: Day;
  to: Day;
  /** None: all, also those that were deleted since. */
  courses: ReadonlySet<number>;
  instructors: ReadonlySet<number>;
  students: ReadonlySet<number>;
}
const most = 1_000;

/** All of them, however many there are. */
async function readAll({ from, to, courses, instructors }: Choice): Promise<Evaluation[]> {
  const all: Evaluation[] = [];
  for (;;) {
    const { data } = await readNow("listEvaluations", {
      Query: {
        DateStart: from,
        DateEnd: to,
        ...(courses.size > 0 && { SchoolCourseNums: [...courses] }),
        ...(instructors.size > 0 && { InstructNums: [...instructors] }),
        Offset: all.length,
        Limit: most,
      },
    });
    all.push(...data.Items);
    if (!data.Next || data.Items.length === 0) return all;
  }
}

export function EvaluationReport() {
  const { day: today } = useNow();
  const me = useMe();
  const { may } = useRights();
  const { lists, error, refetch } = useLists("SchoolCourses", "Providers");
  const scales = useScales();
  const grid = useRef<GridHandle>(null);
  const none: ReadonlySet<number> = new Set();
  const [choice, setChoice] = useState<Choice>({
    from: addMonths(today, -4),
    to: today,
    courses: none,
    instructors: none,
    students: none,
  });
  const [found, setFound] = useState<{ rows: readonly Evaluation[]; of: Choice } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const isOwnOnly = !may("AdminDentalEvaluations");
  const set = (change: Partial<Choice>) => setChoice({ ...choice, ...change });
  const personOf = (num: number | null | undefined) => personText(lists?.Providers.find((one) => one.ProvNum === num));
  const why =
    isOwnOnly && me.isKnown && !me.own?.IsInstructor
      ? "Only users with the Admin Dental Evaluations permission or Instructors may view evaluations."
      : choice.from > choice.to
        ? "The first day is after the last one."
        : undefined;
  const run = async () => {
    setBusy(true);
    setTrouble("");
    try {
      const rows = (await readAll(choice)).filter(
        ({ StudentNum }) => choice.students.size === 0 || choice.students.has(StudentNum ?? 0),
      );
      const keyOf = ({ StudentNum, DateEval }: Evaluation) => `${personOf(StudentNum).toLowerCase()} ${DateEval ?? ""}`;
      setFound({ rows: rows.toSorted((one, other) => keyOf(one).localeCompare(keyOf(other), "en")), of: choice });
    } catch (wrong) {
      setTrouble(troubleOf(wrong).title);
    } finally {
      setBusy(false);
    }
  };
  const columns: readonly Column<Evaluation>[] = [
    { id: "student", head: "Student", width: 150, grow: 1, text: ({ StudentNum }) => personOf(StudentNum) },
    {
      id: "date",
      head: "Date",
      width: 90,
      text: ({ DateEval }) => shortDate(DateEval),
      sortBy: ({ DateEval }) => DateEval ?? "",
    },
    {
      id: "course",
      head: "Course",
      width: 100,
      text: ({ SchoolCourseNum }) =>
        lists?.SchoolCourses.find((one) => one.SchoolCourseNum === SchoolCourseNum)?.CourseID ?? "",
    },
    { id: "instructor", head: "Instructor", width: 150, grow: 1, text: ({ InstructNum }) => personOf(InstructNum) },
    { id: "title", head: "Evaluation", width: 150, grow: 1, text: ({ EvalTitle }) => EvalTitle ?? "" },
    {
      id: "scale",
      head: "Scale Type",
      width: 100,
      text: ({ GradingScaleNum }) =>
        scaleWords[
          scales.data?.data.Items.find((one) => one.GradingScaleNum === GradingScaleNum)?.ScaleType ?? "PickList"
        ],
    },
    { id: "showing", head: "Grade Showing", width: 110, text: ({ OverallGradeShowing }) => OverallGradeShowing ?? "" },
    {
      id: "number",
      head: "Grade Number",
      width: 110,
      align: "right",
      text: ({ OverallGradeNumber }) => shown(OverallGradeNumber ?? 0),
      sortBy: ({ OverallGradeNumber }) => OverallGradeNumber ?? 0,
    },
  ];
  // Whoever changes a choice sees the report before it, until it is made again: what stands on the paper is what it was made with.
  const of = found?.of;
  const people = (isInstructor: boolean) =>
    (lists?.Providers ?? [])
      .filter((one) => (isInstructor ? one.IsInstructor : one.SchoolClassNum && !one.IsInstructor))
      .map((one) => ({ value: one.ProvNum, text: personText(one), isHidden: one.IsHidden }));
  return (
    <Part
      title="Report of Evaluations"
      isReady={lists !== undefined && scales.data !== undefined}
      error={error ?? scales.error}
      onRetry={() => {
        refetch();
        void scales.refetch();
      }}
    >
      <div className={styles.filters}>
        <DateField label="From" value={choice.from} onChange={ifRead((from) => from && set({ from }))} />
        <DateField label="To" value={choice.to} onChange={ifRead((to) => to && set({ to }))} />
        <PickManyField
          label="Courses"
          things="courses"
          none="All"
          values={choice.courses}
          choices={courseChoices(lists?.SchoolCourses ?? [])}
          onChange={(courses) => set({ courses })}
        />
        {!isOwnOnly && (
          <PickManyField
            label="Instructors"
            things="instructors"
            none="All"
            values={choice.instructors}
            choices={people(true)}
            onChange={(instructors) => set({ instructors })}
          />
        )}
        <PickManyField
          label="Students"
          things="students"
          none="All"
          values={choice.students}
          choices={people(false)}
          onChange={(students) => set({ students })}
        />
        <Button kind="primary" busy={isBusy} why={why} onPress={() => void run()}>
          Make the report
        </Button>
      </div>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {found && of && (
        <>
          <div className={styles.buttons}>
            <PrintList
              grid={grid}
              log={{ Kind: "CustomReport", Name: "Evaluations" }}
              title="Evaluations"
              about={[
                `${shortDate(of.from)} - ${shortDate(of.to)}`,
                ...(of.instructors.size === 0 && !isOwnOnly ? ["All Instructors"] : []),
                ...(of.courses.size === 0 ? ["All Courses"] : []),
              ]}
              isAcross
              isRead
            />
            <Button
              why={found.rows.length === 0 ? "There is nothing to keep." : undefined}
              onPress={() =>
                keep("evaluations.csv", asCsv([{ title: "Evaluations", columns, lines: found.rows }]), "text/csv")
              }
            >
              Export
            </Button>
          </div>
          <div className={styles.list}>
            <Grid
              label="Report of Evaluations"
              rows={found.rows}
              columns={columns}
              rowKey={({ EvaluationNum }) => EvaluationNum ?? 0}
              handle={grid}
              empty="No evaluations."
            />
          </div>
        </>
      )}
    </Part>
  );
}
