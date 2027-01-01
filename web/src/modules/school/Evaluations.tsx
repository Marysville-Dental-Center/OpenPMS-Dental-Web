// SPDX-License-Identifier: AGPL-3.0-or-later
// The evaluations of students: the list, and one with its grades (FormEvaluations, FormEvaluationEdit).

import { useQueries } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useNow } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { type Day, shortDate } from "../../ui/dates";
import { Fields, NoteField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { ifRead } from "../../ui/wrong";
import { type Form, useForms } from "./Forms";
import {
  courseText,
  faultOfGrade,
  type Graded,
  isOverridden,
  numberOf,
  overall,
  rowsToSend,
  type Scales,
  shown,
} from "./grades";
import { courseChoices } from "./Lists";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";
import { personText, useMe } from "./Requirements";
import { useScales } from "./Scales";
import styles from "./School.module.css";

type Evaluation = Schemas["Evaluation"];

/** Each scale with its grades, which are read one scale at a time. */
function useScalesWithGrades(): { scales: Scales | null; error: unknown; retry: () => void } {
  const list = useScales();
  const all = list.data?.data.Items ?? [];
  const grades = useQueries({
    queries: all
      .filter((one) => one.ScaleType === "PickList")
      .map(({ GradingScaleNum = 0 }) => ({
        queryKey: ["school", "grades", GradingScaleNum],
        queryFn: async () => (await readNow("getGradingScaleWhole", { Path: { GradingScaleNum } })).data,
        gcTime: 0,
      })),
  });
  const isThere = list.data !== undefined && grades.every(({ data }) => data);
  const key = grades.map(({ dataUpdatedAt }) => dataUpdatedAt).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says when one of them was read again
  const scales = useMemo(
    () =>
      isThere
        ? new Map(
            all.map((one) => [
              one.GradingScaleNum ?? 0,
              {
                ...one,
                Items: grades.find(({ data }) => data?.GradingScaleNum === one.GradingScaleNum)?.data?.Items ?? [],
              },
            ]),
          )
        : null,
    [isThere, list.data, key],
  );
  return {
    scales,
    error: list.error ?? grades.find(({ error }) => error)?.error,
    retry: () => {
      void list.refetch();
      for (const one of grades) if (one.error) void one.refetch();
    },
  };
}

export function Evaluations() {
  const { day: today } = useNow();
  const me = useMe();
  const { may } = useRights();
  const { lists, error, refetch } = useLists("SchoolCourses", "Providers");
  const { scales, error: wrong, retry } = useScalesWithGrades();
  const { open, close } = useSidePanel();
  const [from, setFrom] = useState<Day>(today);
  const [to, setTo] = useState<Day>(today);
  const [course, setCourse] = useState<number | null>(null);
  /** Undefined: nobody has chosen yet, so an instructor sees their own. */
  const [instructor, setInstructor] = useState<number | null | undefined>(undefined);
  const [name, setName] = useState("");
  const isInstructor = Boolean(me.own?.IsInstructor);
  const shownInstructor = instructor === undefined ? (isInstructor ? (me.own?.ProvNum ?? null) : null) : instructor;
  const answer = useApi(
    "listEvaluations",
    {
      Query: {
        DateStart: from,
        DateEnd: to,
        ...(course && { SchoolCourseNum: course }),
        ...(shownInstructor && { InstructNum: shownInstructor }),
        Limit: 1_000,
      },
    },
    { isOn: me.isKnown && from <= to, keepsLast: true, old: { types: ["evaluation.*"] } },
  );
  const personOf = (num: number | null | undefined) => lists?.Providers.find((one) => one.ProvNum === num);
  const typed = name.trim().toLowerCase();
  const rows = (answer.data?.data.Items ?? []).filter(
    (one) =>
      personText(personOf(one.StudentNum)).toLowerCase().includes(typed) || String(one.StudentNum ?? "") === typed,
  );
  const columns: readonly Column<Evaluation>[] = [
    {
      id: "date",
      head: "Date",
      width: 90,
      text: ({ DateEval }) => shortDate(DateEval),
      sortBy: ({ DateEval }) => DateEval ?? "",
    },
    { id: "title", head: "Title", width: 170, grow: 2, text: ({ EvalTitle }) => EvalTitle ?? "" },
    { id: "student", head: "Student", width: 150, grow: 1, text: ({ StudentNum }) => personText(personOf(StudentNum)) },
    {
      id: "instructor",
      head: "Instructor",
      width: 150,
      grow: 1,
      text: ({ InstructNum }) => personText(personOf(InstructNum)),
    },
    {
      id: "course",
      head: "Course",
      width: 100,
      text: ({ SchoolCourseNum }) =>
        lists?.SchoolCourses.find((one) => one.SchoolCourseNum === SchoolCourseNum)?.CourseID ?? "",
    },
    { id: "grade", head: "Grade", width: 70, text: ({ OverallGradeShowing }) => OverallGradeShowing ?? "" },
    {
      id: "scale",
      head: "Grading Scale",
      width: 120,
      text: ({ GradingScaleNum }) => scales?.get(GradingScaleNum ?? 0)?.Description ?? "",
    },
  ];
  const show = (num: number | null, form?: Form) =>
    scales &&
    void open(<EvaluationPanel num={num} form={form ?? null} scales={scales} onClose={close} />, {
      name: `evaluation ${num ?? "new"}`,
    });
  return (
    <Part
      title="Evaluations"
      isReady={answer.data !== undefined && lists !== undefined && scales !== null}
      error={answer.error ?? error ?? wrong}
      onRetry={() => {
        refetch();
        retry();
        void answer.refetch();
      }}
      add={{
        ...(me.isKnown && !isInstructor && { why: "Only an instructor adds an evaluation." }),
        onPress: () =>
          void open(<ChooseForm course={course} onChoose={(form) => show(null, form)} onClose={close} />, {
            name: "choose evaluation form",
          }),
      }}
    >
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from}
          fault={from > to ? "After the last day" : null}
          onChange={ifRead((day) => day && setFrom(day))}
        />
        <DateField label="To" value={to} onChange={ifRead((day) => day && setTo(day))} />
        <PickField
          label="Course"
          canBeNone
          none="All"
          value={course}
          choices={courseChoices(lists?.SchoolCourses ?? [])}
          onChange={setCourse}
        />
        <PickField
          label="Instructor"
          canBeNone
          none="All"
          value={shownInstructor}
          readOnly={isInstructor && !may("AdminDentalEvaluations")}
          choices={(lists?.Providers ?? [])
            .filter((one) => one.IsInstructor)
            .map((one) => ({ value: one.ProvNum, text: personText(one), isHidden: one.IsHidden }))}
          onChange={setInstructor}
        />
        <TextField label="Student" hint="Name or ProvNum" value={name} onChange={setName} />
      </div>
      <Table
        label="Evaluations"
        rows={rows}
        columns={columns}
        keyOf={({ EvaluationNum }) => EvaluationNum ?? 0}
        onOpen={({ EvaluationNum }) => show(EvaluationNum ?? 0)}
        empty="No evaluations in these days."
      />
    </Part>
  );
}

/** Which form a new evaluation is made with. */
function ChooseForm({
  course,
  onChoose,
  onClose,
}: {
  course: number | null;
  onChoose: (form: Form) => void;
  onClose: () => void;
}) {
  const answer = useForms();
  const { lists } = useLists("SchoolCourses");
  const columns: readonly Column<Form>[] = [
    {
      id: "course",
      head: "Course",
      width: 110,
      text: ({ SchoolCourseNum }) =>
        lists?.SchoolCourses.find((one) => one.SchoolCourseNum === SchoolCourseNum)?.CourseID ?? "",
    },
    { id: "title", head: "Evaluation Title", width: 200, grow: 1, text: ({ EvalTitle }) => EvalTitle ?? "" },
  ];
  return (
    <Panel title="New evaluation" about="Open the form to evaluate with" onClose={onClose}>
      {answer.data ? (
        <Table
          label="Forms"
          rows={answer.data.data.Items.filter((one) => !course || one.SchoolCourseNum === course)}
          columns={columns}
          keyOf={({ EvaluationDefNum }) => EvaluationDefNum ?? 0}
          onOpen={onChoose}
          empty="No form for this course."
        />
      ) : answer.error ? (
        <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

interface Row {
  EvaluationCriterionNum: number | null;
  CriterionDescript: string;
  IsCategoryName: boolean;
  GradingScaleNum: number | null;
  ItemOrder: number;
  MaxPointsPoss: number;
  /** As it is typed. */
  GradeNumber: string;
  GradeShowing: string;
  Notes: string;
}
interface Draft {
  DateEval: Day | null;
  StudentNum: number | null;
  Notes: string;
  /** What is typed over the grade that is worked out. Empty: nothing. */
  ownNumber: string;
  ownShowing: string;
  Criterions: readonly Row[];
}
interface Fixed {
  EvalTitle: string;
  SchoolCourseNum: number | null;
  GradingScaleNum: number | null;
  InstructNum: number | null;
}
type Opened = Draft & { fixed: Fixed };
const gradedOf = (rows: readonly Row[]): Graded[] =>
  rows.map(({ GradingScaleNum, GradeNumber, MaxPointsPoss }) => ({
    GradingScaleNum,
    GradeNumber: numberOf(GradeNumber) ?? 0,
    MaxPointsPoss,
  }));

function openedOf(one: Schemas["EvaluationWhole"], scales: Scales): Opened {
  const Criterions = (one.Criterions ?? []).map((row, at) => ({
    EvaluationCriterionNum: row.EvaluationCriterionNum ?? null,
    CriterionDescript: row.CriterionDescript ?? "",
    IsCategoryName: row.IsCategoryName ?? false,
    GradingScaleNum: row.GradingScaleNum || null,
    ItemOrder: row.ItemOrder ?? at,
    MaxPointsPoss: row.MaxPointsPoss ?? 0,
    GradeNumber: shown(row.GradeNumber ?? 0),
    GradeShowing: row.GradeShowing ?? "",
    Notes: row.Notes ?? "",
  }));
  const GradingScaleNum = one.GradingScaleNum || null;
  const counted = overall(GradingScaleNum, gradedOf(Criterions), scales);
  const [number, showing] = [one.OverallGradeNumber ?? 0, one.OverallGradeShowing ?? ""];
  return {
    DateEval: one.DateEval?.slice(0, 10) ?? null,
    StudentNum: one.StudentNum || null,
    Notes: one.Notes ?? "",
    ownNumber: isOverridden(counted.number, number) ? shown(number) : "",
    ownShowing: showing === counted.showing ? "" : showing,
    Criterions,
    fixed: {
      EvalTitle: one.EvalTitle ?? "",
      SchoolCourseNum: one.SchoolCourseNum || null,
      GradingScaleNum,
      InstructNum: one.InstructNum || null,
    },
  };
}
const gradeOf = ({ Criterions, ownNumber, ownShowing }: Draft, scale: number | null, scales: Scales) => {
  const counted = overall(scale, gradedOf(Criterions), scales);
  return {
    OverallGradeNumber: ownNumber.trim() ? (numberOf(ownNumber) ?? 0) : counted.number,
    OverallGradeShowing: ownShowing.trim() ? ownShowing : counted.showing,
  };
};
const sentRows = (before: readonly Row[], mine: readonly Row[]) =>
  rowsToSend(before, mine, "EvaluationCriterionNum").map(({ GradeNumber, ...row }) => ({
    ...row,
    ...(GradeNumber !== undefined && { GradeNumber: numberOf(GradeNumber) ?? 0 }),
  }));

function EvaluationPanel({
  num,
  form,
  scales,
  onClose,
}: {
  num: number | null;
  /** What a new one is made with. */
  form: Form | null;
  scales: Scales;
  onClose: () => void;
}) {
  const { day: today } = useNow();
  const me = useMe();
  const { may } = useRights();
  const { lists } = useLists("Providers", "SchoolCourses");
  const saving = useSave("saveEvaluation", { record: "the evaluation" });
  const deleting = useSave("deleteEvaluation");
  const read = async (EvaluationNum: number) => {
    const { data, etag } = await readNow("getEvaluationWhole", { Path: { EvaluationNum } });
    return { fields: openedOf(data, scales), etag: etag ?? undefined };
  };
  /** A new one is a copy of its form. */
  const begin = async (EvaluationDefNum: number) => {
    const { data } = await readNow("getEvaluationDefWhole", { Path: { EvaluationDefNum } });
    const { Criterions = [], EvalTitle = "", SchoolCourseNum = null, GradingScaleNum = null } = data;
    const fields = openedOf({ EvalTitle, SchoolCourseNum, GradingScaleNum, DateEval: today }, scales);
    const made = openedOf(
      { Criterions: Criterions.map(({ EvaluationDefNum: _, EvaluationCriterionDefNum: __, ...row }) => row) },
      scales,
    );
    return {
      fields: {
        ...fields,
        Criterions: made.Criterions,
        ownNumber: "",
        ownShowing: "",
        fixed: { ...fields.fixed, InstructNum: me.own?.ProvNum ?? null },
      },
      etag: undefined,
    };
  };
  const personOf = (ProvNum: number | null) => lists?.Providers.find((one) => one.ProvNum === ProvNum);
  return (
    <Loaded
      num={num ?? form?.EvaluationDefNum ?? 0}
      blank={openedOf({}, scales)}
      read={num === null ? begin : read}
      title="Evaluation"
      onClose={onClose}
    >
      {(stored) => {
        const { fixed } = stored.fields;
        const scale = scales.get(fixed.GradingScaleNum ?? 0);
        const course = lists?.SchoolCourses.find((one) => one.SchoolCourseNum === fixed.SchoolCourseNum);
        const isAllowed = Boolean(me.own?.IsInstructor) || may("AdminDentalEvaluations");
        return (
          <Record<Opened>
            title={fixed.EvalTitle || "Evaluation"}
            about={course && courseText(course)}
            isWide
            num={num}
            stored={stored}
            blocked={
              isAllowed ? {} : { why: "Instructors evaluate, and those with the permission for all evaluations." }
            }
            check={(mine) => ({
              DateEval: mine.DateEval ? null : "Please enter a date.",
              StudentNum: mine.StudentNum ? null : "Please attach a student to this evaluation.",
              ownNumber: mine.ownNumber.trim() && numberOf(mine.ownNumber) === null ? "A number, or nothing" : null,
              Criterions: mine.Criterions.some(
                (row, at) =>
                  !row.IsCategoryName &&
                  row.GradeNumber !== stored.fields.Criterions[at]?.GradeNumber &&
                  faultOfGrade(row.GradeNumber, scales.get(row.GradingScaleNum ?? 0)),
              )
                ? "Please fix the grades first."
                : null,
            })}
            send={(mine, changes, etag, before) => {
              const grade = gradeOf(mine, fixed.GradingScaleNum, scales);
              const old = gradeOf(before, fixed.GradingScaleNum, scales);
              const { DateEval, StudentNum, Notes } = mine;
              const own = { DateEval, StudentNum, Notes };
              const { InstructNum: _, ...copied } = fixed;
              return saving.save(
                {
                  Body: {
                    ...(num === null
                      ? { ...own, ...copied, ...grade }
                      : {
                          EvaluationNum: num,
                          ...Object.fromEntries(Object.entries(own).filter(([name]) => name in changes)),
                          // The grade goes only where the rows or what is typed over it have changed it.
                          ...Object.fromEntries(
                            Object.entries(grade).filter(([name, value]) => value !== old[name as keyof typeof old]),
                          ),
                        }),
                    Criterions: sentRows(before.Criterions, mine.Criterions),
                  },
                },
                num === null ? {} : { etag },
              );
            }}
            readAgain={() => read(num ?? 0)}
            erase={{
              title: "Delete this evaluation?",
              text: "This will delete the evaluation.",
              send: (etag) => deleting.save({ Path: { EvaluationNum: num ?? 0 } }, { etag }),
            }}
            lists={["listEvaluations"]}
            done="The evaluation is saved."
            onClose={onClose}
          >
            {({ mine, set, take, faults }, readOnly) => {
              const counted = overall(fixed.GradingScaleNum, gradedOf(mine.Criterions), scales);
              const change = (at: number, row: Partial<Row>) =>
                set({ Criterions: mine.Criterions.map((one, index) => (index === at ? { ...one, ...row } : one)) });
              return (
                <>
                  <Facts
                    facts={[
                      { name: "Instructor", value: personText(personOf(fixed.InstructNum)) },
                      { name: "Grading Scale", value: scale?.Description ?? "" },
                    ]}
                  />
                  <Fields>
                    <DateField
                      label="Date"
                      required
                      value={mine.DateEval}
                      fault={faults.DateEval}
                      readOnly={readOnly}
                      onChange={take("DateEval")}
                    />
                    <PickField
                      label="Student"
                      required
                      value={mine.StudentNum}
                      fault={faults.StudentNum}
                      readOnly={readOnly}
                      choices={(lists?.Providers ?? [])
                        .filter((one) => (one.SchoolClassNum && !one.IsInstructor) || one.ProvNum === mine.StudentNum)
                        .map((one) => ({
                          value: one.ProvNum,
                          text: personText(one),
                          isHidden: one.IsHidden && one.ProvNum !== mine.StudentNum,
                        }))}
                      onChange={take("StudentNum")}
                    />
                  </Fields>
                  <Section title="Criteria">
                    {faults.Criterions && <Bar kind="danger">{faults.Criterions}</Bar>}
                    <ol className={styles.rows}>
                      {mine.Criterions.map((row, at) =>
                        row.IsCategoryName ? (
                          // biome-ignore lint/suspicious/noArrayIndexKey: the rows of a form never change their places here
                          <li key={at}>
                            <strong>{row.CriterionDescript}</strong>
                          </li>
                        ) : (
                          // biome-ignore lint/suspicious/noArrayIndexKey: the rows of a form never change their places here
                          <li key={at} className={styles.row}>
                            <GradeOf
                              row={row}
                              scales={scales}
                              readOnly={readOnly}
                              onChange={(next) => change(at, next)}
                            />
                          </li>
                        ),
                      )}
                    </ol>
                  </Section>
                  <Section
                    title={`Overall grade: ${mine.ownShowing.trim() || counted.showing || shown(counted.number)}`}
                  >
                    <p
                      className={styles.quiet}
                    >{`Worked out from the criteria: ${shown(counted.number)}, shown as ${counted.showing || "nothing"}`}</p>
                    <Fields>
                      <TextField
                        label="Number, to go over it"
                        letters={8}
                        inputMode="decimal"
                        value={mine.ownNumber}
                        fault={faults.ownNumber}
                        readOnly={readOnly}
                        onChange={take("ownNumber")}
                      />
                      <TextField
                        label="Showing, to go over it"
                        letters={8}
                        maxLength={255}
                        value={mine.ownShowing}
                        readOnly={readOnly}
                        onChange={take("ownShowing")}
                      />
                    </Fields>
                  </Section>
                  <NoteField label="Notes" value={mine.Notes} readOnly={readOnly} onChange={take("Notes")} />
                </>
              );
            }}
          </Record>
        );
      }}
    </Loaded>
  );
}

/** One criterion: a grade from its list, or a number; what shows follows from it. */
function GradeOf({
  row,
  scales,
  readOnly,
  onChange,
}: {
  row: Row;
  scales: Scales;
  readOnly: boolean;
  onChange: (row: Partial<Row>) => void;
}) {
  const scale = scales.get(row.GradingScaleNum ?? 0);
  const label = row.CriterionDescript || "Grade";
  return (
    <>
      {scale?.ScaleType === "PickList" ? (
        <PickField
          label={label}
          hint={scale.Description}
          value={row.GradeShowing || Number(row.GradeNumber) ? Number(row.GradeNumber) : null}
          none="No grade yet"
          readOnly={readOnly}
          choices={scale.Items.map((one) => ({
            value: one.GradeNumber ?? 0,
            text: [one.GradeShowing || shown(one.GradeNumber ?? 0), one.Description].filter(Boolean).join(": "),
          }))}
          onChange={(number) => {
            const found = scale.Items.find(({ GradeNumber }) => GradeNumber === number);
            if (found) onChange({ GradeNumber: shown(found.GradeNumber ?? 0), GradeShowing: found.GradeShowing ?? "" });
          }}
        />
      ) : (
        <TextField
          label={label}
          letters={8}
          inputMode="decimal"
          hint={scale?.ScaleType === "Weighted" ? `Points, of ${shown(row.MaxPointsPoss)}` : "0 to 100"}
          value={row.GradeNumber}
          fault={faultOfGrade(row.GradeNumber, scale)}
          readOnly={readOnly}
          onChange={(GradeNumber) => {
            const number = numberOf(GradeNumber);
            onChange({ GradeNumber, ...(number !== null && { GradeShowing: shown(number) }) });
          }}
        />
      )}
      <TextField
        label={`Note: ${label}`}
        value={row.Notes}
        readOnly={readOnly}
        onChange={(Notes) => onChange({ Notes })}
      />
    </>
  );
}
