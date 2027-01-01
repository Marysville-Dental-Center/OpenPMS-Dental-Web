// SPDX-License-Identifier: AGPL-3.0-or-later
// The forms that an instructor evaluates with: a course, a scale and the criteria in their order (FormEvaluationDefs, FormEvaluationDefEdit,
// FormEvaluationCriterionDefEdit).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { CheckField, Fields, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { numberOf, rowsToSend, type Scale, shown } from "./grades";
import { courseChoices } from "./Lists";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";
import { useScales } from "./Scales";
import styles from "./School.module.css";

export type Form = Schemas["EvaluationDef"];
export const useForms = () =>
  useApi("listEvaluationDefs", { Query: { Limit: 1_000 } }, { old: { types: ["evaluationdef.*"] } });

export function EvaluationForms() {
  const memory = useQueryClient();
  const tell = useTell();
  const [{ course }, setAddress] = useAddress();
  const answer = useForms();
  const { lists, error, refetch } = useLists("SchoolCourses");
  const { open, close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const copying = useSave("copyEvaluationDef", { record: "the copy" });
  const [chosen, setChosen] = useState<number | null>(null);
  const wanted = Number(course) || null;
  const rows = (answer.data?.data.Items ?? []).filter((one) => !wanted || one.SchoolCourseNum === wanted);
  const courseOf = (num: number | null | undefined) =>
    lists?.SchoolCourses.find((one) => one.SchoolCourseNum === num)?.CourseID ?? "";
  const columns: readonly Column<Form>[] = [
    { id: "course", head: "Course", width: 130, text: ({ SchoolCourseNum }) => courseOf(SchoolCourseNum) },
    { id: "title", head: "Evaluation Title", width: 260, grow: 1, text: ({ EvalTitle }) => EvalTitle ?? "" },
  ];
  const show = (num: number | null) =>
    void open(<FormPanel num={num} onClose={close} />, { name: `evaluation form ${num ?? "new"}` });
  const isThere = rows.some((one) => one.EvaluationDefNum === chosen);
  const copy = async () => {
    if (chosen === null) return;
    const saved = await copying.save({ Path: { EvaluationDefNum: chosen } });
    void memory.invalidateQueries({ queryKey: ["listEvaluationDefs"] });
    tell(
      saved.ok
        ? { kind: "done", text: `Copied: ${saved.data.EvalTitle ?? ""}` }
        : { kind: "danger", text: troubleOf(saved.error).title },
    );
  };
  return (
    <Part
      title="Evaluation Definitions"
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      buttons={
        <Button
          busy={copying.isSaving}
          {...blocked}
          {...(!isThere && { why: "Please select an evaluation to duplicate" })}
          onPress={() => void copy()}
        >
          Duplicate
        </Button>
      }
      add={{ ...blocked, onPress: () => show(null) }}
    >
      <div className={styles.filters}>
        <PickField
          label="Course"
          canBeNone
          none="All"
          value={wanted}
          choices={courseChoices(lists?.SchoolCourses ?? [])}
          onChange={(next) => setAddress({ course: next ? String(next) : undefined }, { replace: true })}
        />
      </div>
      <Table
        label="Evaluation Definitions"
        rows={rows}
        columns={columns}
        keyOf={({ EvaluationDefNum }) => EvaluationDefNum ?? 0}
        onSelect={setChosen}
        onOpen={({ EvaluationDefNum }) => show(EvaluationDefNum ?? 0)}
        empty="No forms yet."
      />
    </Part>
  );
}

interface Row {
  EvaluationCriterionDefNum: number | null;
  CriterionDescript: string;
  IsCategoryName: boolean;
  GradingScaleNum: number | null;
  /** As it is typed. */
  MaxPointsPoss: string;
}
interface Draft {
  EvalTitle: string;
  SchoolCourseNum: number | null;
  GradingScaleNum: number | null;
  Criterions: readonly Row[];
}
const draftOf = (one: Schemas["EvaluationDefWhole"]): Draft => ({
  EvalTitle: one.EvalTitle ?? "",
  SchoolCourseNum: one.SchoolCourseNum || null,
  GradingScaleNum: one.GradingScaleNum || null,
  Criterions: (one.Criterions ?? []).map((row) => ({
    EvaluationCriterionDefNum: row.EvaluationCriterionDefNum ?? null,
    CriterionDescript: row.CriterionDescript ?? "",
    IsCategoryName: row.IsCategoryName ?? false,
    GradingScaleNum: row.GradingScaleNum || null,
    MaxPointsPoss: shown(row.MaxPointsPoss ?? 0),
  })),
});
const sentRows = (before: readonly Row[], mine: readonly Row[]) =>
  rowsToSend(before, mine, "EvaluationCriterionDefNum").map(({ MaxPointsPoss, ...row }) => ({
    ...row,
    ...(MaxPointsPoss !== undefined && { MaxPointsPoss: numberOf(MaxPointsPoss) ?? 0 }),
  }));

function FormPanel({ num, onClose }: { num: number | null; onClose: () => void }) {
  const blocked = useRights().missing("Setup");
  const ask = useAsk();
  const { lists } = useLists("SchoolCourses");
  const scales = useScales().data?.data.Items ?? [];
  const saving = useSave("saveEvaluationDef", { record: "the evaluation definition" });
  const deleting = useSave("deleteEvaluationDef");
  const read = async (EvaluationDefNum: number) => {
    const { data, etag } = await readNow("getEvaluationDefWhole", { Path: { EvaluationDefNum } });
    return { fields: draftOf(data), etag: etag ?? undefined };
  };
  const isWeighted = (GradingScaleNum: number | null) =>
    scales.find((one) => one.GradingScaleNum === GradingScaleNum)?.ScaleType === "Weighted";
  return (
    <Loaded num={num} blank={draftOf({})} read={read} title="Evaluation Definition" onClose={onClose}>
      {(stored) => (
        <Record<Draft>
          title={num === null ? "New Evaluation Definition" : "Evaluation Definition"}
          isWide
          num={num}
          stored={stored}
          blocked={blocked}
          check={({ SchoolCourseNum, GradingScaleNum, Criterions }) => ({
            SchoolCourseNum: SchoolCourseNum ? null : "A course must be selected.",
            GradingScaleNum: GradingScaleNum ? null : "A grading scale must be selected.",
            Criterions: Criterions.some(({ CriterionDescript }) => !CriterionDescript.trim())
              ? "Description cannot be blank."
              : Criterions.some((row) => isWeighted(row.GradingScaleNum) && numberOf(row.MaxPointsPoss) === null)
                ? "The points have to be a number."
                : null,
          })}
          before={async ({ EvalTitle }, before) =>
            num === null ||
            !before.EvalTitle.trim() ||
            EvalTitle === before.EvalTitle ||
            (await ask({
              title: "Change the title?",
              text: "Changing the titles during a term could interfere with grading reports.",
              yes: "Change",
            }))
          }
          send={(mine, { Criterions: _, ...changes }, etag, before) => {
            const { Criterions, ...rest } = mine;
            return saving.save(
              {
                Body: {
                  ...(num === null ? rest : { ...changes, EvaluationDefNum: num }),
                  Criterions: sentRows(before.Criterions, Criterions),
                },
              },
              num === null ? {} : { etag },
            );
          }}
          readAgain={() => read(num ?? 0)}
          erase={{
            title: "Delete this evaluation definition?",
            text: "This will delete the evaluation def. Evaluations that were made with it stay.",
            send: (etag) => deleting.save({ Path: { EvaluationDefNum: num ?? 0 } }, { etag }),
          }}
          lists={["listEvaluationDefs"]}
          done="The evaluation definition is saved."
          onClose={onClose}
        >
          {({ mine, set, take, faults }, readOnly) => (
            <>
              <TextField
                label="Title"
                maxLength={255}
                value={mine.EvalTitle}
                readOnly={readOnly}
                onChange={take("EvalTitle")}
              />
              <Fields>
                <PickField
                  label="Course"
                  required
                  value={mine.SchoolCourseNum}
                  fault={faults.SchoolCourseNum}
                  readOnly={readOnly}
                  choices={courseChoices(lists?.SchoolCourses ?? [])}
                  onChange={take("SchoolCourseNum")}
                />
                <PickField
                  label="Grading Scale"
                  required
                  value={mine.GradingScaleNum}
                  fault={faults.GradingScaleNum}
                  readOnly={readOnly}
                  choices={scaleChoices(scales)}
                  onChange={take("GradingScaleNum")}
                />
              </Fields>
              <Criteria
                rows={mine.Criterions}
                own={mine.GradingScaleNum}
                scales={scales}
                isWeighted={isWeighted}
                fault={faults.Criterions}
                readOnly={readOnly}
                onChange={(Criterions) => set({ Criterions })}
              />
            </>
          )}
        </Record>
      )}
    </Loaded>
  );
}

const scaleChoices = (scales: readonly Scale[]) =>
  scales.map((one) => ({ value: one.GradingScaleNum ?? 0, text: one.Description ?? "" }));

function Criteria({
  rows,
  own,
  scales,
  isWeighted,
  fault,
  readOnly,
  onChange,
}: {
  rows: readonly Row[];
  own: number | null;
  scales: readonly Scale[];
  isWeighted: (GradingScaleNum: number | null) => boolean;
  fault: string | null | undefined;
  readOnly: boolean;
  onChange: (rows: readonly Row[]) => void;
}) {
  const change = (at: number, row: Partial<Row>) =>
    onChange(rows.map((one, index) => (index === at ? { ...one, ...row } : one)));
  const swap = (at: number, to: number) =>
    onChange(rows.map((one, index) => (index === at ? rows[to] : index === to ? rows[at] : one) ?? one));
  const points = rows.reduce((all, row) => all + (numberOf(row.MaxPointsPoss) ?? 0), 0);
  return (
    <Section title={`Criteria: ${rows.length}${isWeighted(own) ? `, ${shown(points)} points in all` : ""}`}>
      {fault && <Bar kind="danger">{fault}</Bar>}
      <ol className={styles.rows}>
        {rows.map((row, at) => {
          const name = row.CriterionDescript || `criterion ${at + 1}`;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a new one has no number yet; nothing in a row is its own
            <li key={at} className={styles.row}>
              <TextField
                label="Description"
                maxLength={255}
                value={row.CriterionDescript}
                readOnly={readOnly}
                onChange={(CriterionDescript) => change(at, { CriterionDescript })}
              />
              <CheckField
                label="Category name, without a grade"
                checked={row.IsCategoryName}
                readOnly={readOnly}
                onChange={(IsCategoryName) => change(at, { IsCategoryName })}
              />
              {!row.IsCategoryName && (
                <Fields>
                  <PickField
                    label="Grading Scale"
                    value={row.GradingScaleNum}
                    readOnly={readOnly}
                    choices={scaleChoices(scales)}
                    onChange={(GradingScaleNum) => change(at, { GradingScaleNum })}
                  />
                  {isWeighted(row.GradingScaleNum) && (
                    <TextField
                      label="Max Points"
                      letters={6}
                      inputMode="decimal"
                      value={row.MaxPointsPoss}
                      readOnly={readOnly}
                      onChange={(MaxPointsPoss) => change(at, { MaxPointsPoss })}
                    />
                  )}
                </Fields>
              )}
              {!readOnly && (
                <div className={styles.buttons}>
                  <Button why={at === 0 ? "It is the first." : undefined} onPress={() => swap(at, at - 1)}>
                    {`Up: ${name}`}
                  </Button>
                  <Button why={at === rows.length - 1 ? "It is the last." : undefined} onPress={() => swap(at, at + 1)}>
                    {`Down: ${name}`}
                  </Button>
                  <Button kind="subtle" onPress={() => onChange(rows.filter((_, index) => index !== at))}>
                    {`Remove ${name}`}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!readOnly && (
        <Button
          icon="add"
          why={own ? undefined : "Please select a grading scale before adding criterion."}
          onPress={() =>
            onChange([
              ...rows,
              {
                EvaluationCriterionDefNum: null,
                CriterionDescript: "",
                IsCategoryName: false,
                GradingScaleNum: own,
                MaxPointsPoss: "0",
              },
            ])
          }
        >
          Add a criterion
        </Button>
      )}
    </Section>
  );
}
