// SPDX-License-Identifier: AGPL-3.0-or-later
// The scales that evaluations are graded with: a list of grades, percent, or points (FormGradingScales, FormGradingScaleEdit,
// FrmGradingScaleItemEdit).
import { ask as readNow } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { ChoiceField, Fields, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Section } from "../../ui/Panel";
import { numberOf, rowsToSend, type Scale, scaleWords, shown } from "./grades";
import { Part, Table } from "./Part";
import { Loaded, Record } from "./Record";
import styles from "./School.module.css";

export const useScales = () =>
  useApi("listGradingScales", { Query: { Limit: 1_000 } }, { old: { types: ["gradingscale.*"] } });

const columns: readonly Column<Scale>[] = [
  { id: "description", head: "Description", width: 240, grow: 1, text: ({ Description }) => Description ?? "" },
  { id: "type", head: "Type", width: 120, text: ({ ScaleType }) => scaleWords[ScaleType ?? "PickList"] },
];

export function GradingScales() {
  const answer = useScales();
  const { open, close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const show = (num: number | null) =>
    void open(<ScalePanel num={num} onClose={close} />, { name: `grading scale ${num ?? "new"}` });
  return (
    <Part
      title="Grading Scales"
      isReady={answer.data !== undefined}
      error={answer.error}
      onRetry={() => void answer.refetch()}
      add={{ ...blocked, onPress: () => show(null) }}
    >
      <Table
        label="Grading Scales"
        rows={answer.data?.data.Items ?? []}
        columns={columns}
        keyOf={({ GradingScaleNum }) => GradingScaleNum ?? 0}
        onOpen={({ GradingScaleNum }) => show(GradingScaleNum ?? 0)}
        empty="No scales yet."
      />
    </Part>
  );
}

interface Row {
  GradingScaleItemNum: number | null;
  GradeShowing: string;
  /** As it is typed. */
  GradeNumber: string;
  Description: string;
}
interface Draft {
  Description: string;
  ScaleType: NonNullable<Scale["ScaleType"]>;
  Items: readonly Row[];
}
const draftOf = ({ Description = "", ScaleType = "PickList", Items = [] }: Schemas["GradingScaleWhole"]): Draft => ({
  Description,
  ScaleType,
  Items: Items.map(({ GradingScaleItemNum = null, GradeShowing = "", GradeNumber = 0, Description: about = "" }) => ({
    GradingScaleItemNum,
    GradeShowing,
    GradeNumber: shown(GradeNumber),
    Description: about,
  })),
});
const sentRows = (before: readonly Row[], mine: readonly Row[]) =>
  rowsToSend(before, mine, "GradingScaleItemNum").map(({ GradeNumber, ...row }) => ({
    ...row,
    ...(GradeNumber !== undefined && { GradeNumber: numberOf(GradeNumber) ?? 0 }),
  }));

function ScalePanel({ num, onClose }: { num: number | null; onClose: () => void }) {
  const right = useRights().missing("Setup");
  const saving = useSave("saveGradingScale", { record: "the grading scale" });
  const deleting = useSave("deleteGradingScale");
  const read = async (GradingScaleNum: number) => {
    const { data, etag } = await readNow("getGradingScaleWhole", { Path: { GradingScaleNum } });
    return { fields: { ...draftOf(data), isInUse: data.IsInUse ?? false }, etag: etag ?? undefined };
  };
  return (
    <Loaded num={num} blank={{ ...draftOf({}), isInUse: false }} read={read} title="Grading Scale" onClose={onClose}>
      {(stored) => (
        <Record
          title={num === null ? "New Grading Scale" : "Grading Scale"}
          num={num}
          stored={stored}
          blocked={
            stored.fields.isInUse
              ? { why: "Grading scale is not editable. It is currently in use by an evaluation." }
              : right
          }
          check={({ Description, ScaleType, Items }) => ({
            Description: Description.trim() ? null : "Please input a description.",
            Items:
              ScaleType === "PickList" && Items.some(({ GradeNumber }) => numberOf(GradeNumber) === null)
                ? "Each grade needs a number."
                : null,
          })}
          send={(mine, { isInUse: _, Items, ...changes }, etag, before) => {
            const rows = mine.ScaleType === "PickList" ? sentRows(before.Items, mine.Items) : [];
            return saving.save(
              {
                Body:
                  num === null
                    ? { Description: mine.Description, ScaleType: mine.ScaleType, Items: rows }
                    : { ...changes, GradingScaleNum: num, Items: rows },
              },
              num === null ? {} : { etag },
            );
          }}
          readAgain={() => read(num ?? 0)}
          erase={{
            title: "Delete this grading scale?",
            text: "This will delete the grading scale.",
            send: (etag) => deleting.save({ Path: { GradingScaleNum: num ?? 0 } }, { etag }),
          }}
          lists={["listGradingScales"]}
          done="The grading scale is saved."
          onClose={onClose}
        >
          {({ mine, set, take, faults }, readOnly) => {
            const change = (at: number, row: Partial<Row>) =>
              set({ Items: mine.Items.map((one, index) => (index === at ? { ...one, ...row } : one)) });
            return (
              <>
                <TextField
                  label="Description"
                  required
                  maxLength={255}
                  value={mine.Description}
                  fault={faults.Description}
                  readOnly={readOnly}
                  onChange={take("Description")}
                />
                <ChoiceField
                  label="Scale Type"
                  value={mine.ScaleType}
                  readOnly={readOnly}
                  choices={[
                    { value: "PickList", text: "Pick list: one of the grades below, an average" },
                    { value: "Percentage", text: "Percentage: 0 to 100, an average" },
                    { value: "Weighted", text: "Weighted: points, a sum" },
                  ]}
                  onChange={take("ScaleType")}
                />
                {mine.ScaleType === "PickList" ? (
                  <Section title="Grades">
                    {faults.Items && <Bar kind="danger">{faults.Items}</Bar>}
                    <ul className={styles.rows}>
                      {mine.Items.map((row, at) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: a new one has no number yet, and none changes its place
                        <li key={at} className={styles.row}>
                          <Fields>
                            <TextField
                              label="Number"
                              letters={6}
                              inputMode="decimal"
                              value={row.GradeNumber}
                              readOnly={readOnly}
                              onChange={(GradeNumber) => change(at, { GradeNumber })}
                            />
                            <TextField
                              label="Shown"
                              letters={6}
                              maxLength={255}
                              hint="Empty: the number"
                              value={row.GradeShowing}
                              readOnly={readOnly}
                              onChange={(GradeShowing) => change(at, { GradeShowing })}
                            />
                          </Fields>
                          <TextField
                            label="What it means"
                            maxLength={255}
                            value={row.Description}
                            readOnly={readOnly}
                            onChange={(Description) => change(at, { Description })}
                          />
                          {!readOnly && (
                            <div>
                              <Button
                                kind="subtle"
                                onPress={() => set({ Items: mine.Items.filter((_, index) => index !== at) })}
                              >
                                {`Remove ${row.GradeShowing || row.GradeNumber || "this grade"}`}
                              </Button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                    {!readOnly && (
                      <Button
                        icon="add"
                        onPress={() =>
                          set({
                            Items: [
                              ...mine.Items,
                              { GradingScaleItemNum: null, GradeShowing: "", GradeNumber: "", Description: "" },
                            ],
                          })
                        }
                      >
                        Add a grade
                      </Button>
                    )}
                  </Section>
                ) : (
                  mine.Items.length > 0 && (
                    <Bar kind="warning">Only a pick list has grades. Save deletes the ones there are.</Bar>
                  )
                )}
              </>
            );
          }}
        </Record>
      )}
    </Loaded>
  );
}
