// SPDX-License-Identifier: AGPL-3.0-or-later
// What one sets of something that the program draws by itself, and how it looks on the paper: a table with its columns, a tooth chart in its shape, the chart
// of a screening.
import { Button } from "../../../../ui/Button";
import { ChoiceField } from "../../../../ui/Field";
import { calledByProgram, chartWithin, heightOfChart, isPrimary, specialOf, tableOf, withTeeth } from "./byProgram";
import type { FieldDef } from "./draft";
import styles from "./Editor.module.css";
import type { Offered, SheetKind } from "./offered";
import type { DeskWork } from "./useDesk";

const growths = [
  { value: "None", text: "None: it ends at its foot" },
  { value: "DownLocal", text: "Down, moving what it meets" },
  { value: "DownGlobal", text: "Down, moving everything below" },
] as const;

export function ProgramPart({
  work,
  field,
  offered,
  readOnly,
}: {
  work: DeskWork;
  field: FieldDef;
  offered: Offered;
  readOnly: boolean;
}) {
  const { FieldType, FieldName = "", Width = 0 } = field;
  const { kind } = offered;
  const wide = `${styles.wide} ${styles.ticks}`;
  if (FieldType === "ScreenChart")
    return (
      <div className={wide}>
        <p
          className={styles.quiet}
        >{`${calledByProgram(FieldName)}. Its teeth are marked when the sheet is filled.`}</p>
        <ChoiceField
          label="Teeth"
          value={isPrimary(field) ? "primary" : "permanent"}
          choices={[
            { value: "permanent", text: "Permanent" },
            { value: "primary", text: "Primary" },
          ]}
          readOnly={readOnly}
          onChange={(next) => work.set({ FieldValue: withTeeth(kind, field, next === "primary") })}
        />
      </div>
    );
  if (FieldType === "Special") {
    const special = specialOf(kind, field);
    const isChart = FieldName === "toothChart";
    return (
      <div className={wide}>
        <p className={styles.quiet}>
          {FieldName === "toothChartLegend"
            ? "What the colors of the tooth chart mean. It keeps its size, and is printed in the middle of the page wherever it stands."
            : isChart
              ? "The patient's tooth chart. It keeps its shape within the frame."
              : calledByProgram(FieldName)}
          {special?.IsSizeFixed && FieldName !== "toothChartLegend" && " Its size is the program's."}
        </p>
        {isChart && (
          <Button
            {...(readOnly && { needs: "Setup" })}
            onPress={() => work.set({ Height: Math.max(1, heightOfChart(Width)) })}
          >
            Its own shape
          </Button>
        )}
      </div>
    );
  }
  const table = tableOf(kind, field);
  const growth = field.GrowthBehavior ?? "None";
  return (
    <div className={wide}>
      <p className={styles.quiet}>
        {table
          ? "Its columns and its width are the program's, and of some tables those that the practice has chosen (Display Fields). It has as many rows as there are."
          : `Its columns are the program's. ${offered.why ?? "This kind of layout has no such table any more: it stays as it is."}`}
      </p>
      {table && (
        <table className={styles.columnsOf} aria-label={`Columns of ${FieldName}`}>
          <thead>
            <tr>
              <th scope="col">Column</th>
              <th scope="col">Width</th>
            </tr>
          </thead>
          <tbody>
            {table.Columns.map(({ Name, Heading, Width: wideOf }) => (
              <tr key={Name}>
                <td>{Heading || Name}</td>
                <td>{wideOf}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ChoiceField<string>
        label="Growth"
        hint={
          table?.CanChangeGrowth
            ? "Another growth than that of the program can move things in an unexpected way"
            : undefined
        }
        value={growth}
        choices={[
          ...growths,
          ...(growths.some(({ value }) => value === growth)
            ? []
            : [{ value: growth, text: `${growth} (kept as it is)` }]),
        ]}
        readOnly={readOnly || !table?.CanChangeGrowth}
        onChange={(next) => work.set({ GrowthBehavior: next as NonNullable<FieldDef["GrowthBehavior"]> })}
      />
    </div>
  );
}

/** The heading and one row; above them some tables have a title. */
const headAndRow = 30;
const headHeight = 15;
/** So wide is a letter of a heading, about. */
const letter = 5.2;

/** On the paper: the columns as far as the server has said them, and the chart where it is drawn within its frame. */
export function DrawnByProgram({ field, kind }: { field: FieldDef; kind: SheetKind | null }) {
  const { XPos = 0, YPos = 0, Width = 0, Height = 0, FieldName = "" } = field;
  const table = tableOf(kind, field);
  if (field.FieldType === "Special" && FieldName === "toothChart") {
    const at = chartWithin(field);
    return <rect className={styles.drawnPart} {...at} />;
  }
  if (!table) return null;
  const top = YPos + Math.max(0, Height - headAndRow);
  let left = XPos;
  return (
    <>
      <rect className={styles.tableHead} x={XPos} y={top} width={Width} height={headHeight} />
      {table.Columns.map(({ Name, Heading, Width: wide }) => {
        const x = left;
        left += wide;
        const most = Math.max(1, Math.floor((wide - 4) / letter));
        const words = Heading || Name;
        return (
          <g key={Name}>
            <line className={styles.drawnPart} x1={x} x2={x} y1={top} y2={YPos + Height} />
            <text className={styles.name} x={x + 2} y={top + 11}>
              {words.length > most ? `${words.slice(0, most - 1)}…` : words}
            </text>
          </g>
        );
      })}
    </>
  );
}
