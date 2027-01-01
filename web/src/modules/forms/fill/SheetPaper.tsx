// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet on its paper, with each field in its place: to fill on the screen, and to print. It is as wide as there is room, and everything on
// it grows and shrinks with it.
import {
  type CSSProperties,
  memo,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Schemas } from "../../../api/types";
import { familyOf } from "../../../app/sheets/SheetPaper";
import { fromArgb } from "../../../ui/colors";
import { dollars } from "../../../ui/money";
import { NoteHelp } from "../../../ui/noteHelp";
import type { Opened } from "./draft";
import styles from "./Fill.module.css";
import { OpenImage } from "./PatientImage";
import { LayoutPicture, NotDrawn, PatientPicture, picturesOf } from "./Pictures";
import {
  drawingOf,
  endsOf,
  type Field,
  grows,
  heightOf,
  isBox,
  isChecked,
  isText,
  type Laid,
  laidOut,
  listOf,
  nameOf,
  type Paper,
  type Point,
  pointsOf,
  settled,
  ticked,
  touched,
  withChosen,
} from "./paper";
import { SealantChart } from "./SealantChart";

export type Tool = "type" | "pen" | "eraser";

const size = (units: number) => `calc(var(--unit) * ${units})`;
const placeOf = ({ XPos, YPos, Width, Height }: Field): CSSProperties => ({
  left: size(XPos),
  top: size(YPos),
  width: size(Width),
  height: size(Height),
});
/** As on the paper, also while somebody types. */
const lettersOf = ({ written, FontIsBold, TextAlign, ItemColor, FieldType }: Laid): CSSProperties =>
  written
    ? {
        fontFamily: `${familyOf(written.family)}, var(--font)`,
        fontSize: size(written.size),
        lineHeight: written.pitch,
        ...(FontIsBold && { fontWeight: 700 }),
        textAlign: TextAlign === "Center" ? "center" : TextAlign === "Right" ? "right" : "left",
        ...(FieldType !== "InputField" && { color: (ItemColor && fromArgb(ItemColor)) || "var(--drawn-line)" }),
      }
    : {};

/**
 * The lines of a text where the paper has them. They are drawn only: the text itself is under them in one piece, for whoever marks, copies or
 * hears it.
 */
const Lettering = memo(function Lettering({ field: { written, FontIsBold, ItemColor, FieldType } }: { field: Laid }) {
  if (!written || written.pieces.length === 0) return null;
  return (
    <g
      style={{
        fontFamily: familyOf(written.family),
        fontSize: `${written.size}px`,
        ...(FontIsBold && { fontWeight: 700 }),
        ...(FieldType !== "InputField" && { fill: (ItemColor && fromArgb(ItemColor)) || "var(--drawn-line)" }),
      }}
    >
      {written.pieces.map((piece, at) => (
        // Also where a computer has neither font: the line is as long as it was measured.
        <text
          // biome-ignore lint/suspicious/noArrayIndexKey: a line has no name but its place
          key={at}
          x={piece.x}
          y={piece.baseline}
          textLength={piece.width || undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {piece.text}
        </text>
      ))}
    </g>
  );
});
/** A printed text, which nobody changes here. */
const Printed = memo(function Printed({ field }: { field: Laid }) {
  return (
    <p className={styles.text} style={{ ...placeOf(field), ...lettersOf(field) }}>
      {field.FieldValue}
    </p>
  );
});

function Table({ field, grids }: { field: Field; grids: Opened["grids"] }) {
  const grid = grids.find(({ FieldName }) => FieldName === field.FieldName);
  if (!grid) return <span className={styles.missing}>This table can't be shown here yet</span>;
  const isLetter = grid.FieldName === "ReferralLetterProceduresCompleted";
  const hasFee = grid.FieldName === "ProcsWithFee";
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {isLetter && <th scope="col">Date</th>}
          {isLetter && <th scope="col">Prov</th>}
          <th scope="col">Code</th>
          <th scope="col">Description</th>
          <th scope="col">Th</th>
          <th scope="col">Surf</th>
          {hasFee && <th scope="col">Fee</th>}
          {isLetter && <th scope="col">Note</th>}
        </tr>
      </thead>
      <tbody>
        {grid.Rows.map((row: Schemas["SheetGrid"]["Rows"][number]) => (
          <tr key={row.ProcNum}>
            {isLetter && <td>{row.ProcDate}</td>}
            {isLetter && <td>{row.ProvAbbr}</td>}
            <td>{row.ProcCode}</td>
            <td>{row.Descript}</td>
            <td>{row.ToothNum}</td>
            <td>{row.Surf}</td>
            {hasFee && <td data-right="">{dollars(row.ProcFee ?? 0)}</td>}
            {isLetter && <td>{row.Note}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const colorOf = ({ ItemColor }: Field): string => (ItemColor && fromArgb(ItemColor)) || "var(--drawn-line)";

/** Lines, frames and what was drawn by pen, all in one picture over the paper. */
function Lines({
  fields,
  width,
  height,
  pen,
}: {
  fields: readonly Field[];
  width: number;
  height: number;
  pen?: readonly Point[];
}) {
  const drawn = (points: readonly Point[], key: string) => (
    <polyline key={key} points={points.map((point) => point.join(",")).join(" ")} className={styles.pen} />
  );
  return (
    <svg
      className={styles.lines}
      style={{ width: size(width), height: size(height) }}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {fields.map((field) => {
        const { key, FieldType, XPos, YPos, Width, Height, FieldValue } = field;
        if (FieldType === "Line")
          return <line key={key} x1={XPos} y1={YPos} x2={XPos + Width} y2={YPos + Height} stroke={colorOf(field)} />;
        if (FieldType === "Rectangle")
          return <rect key={key} x={XPos} y={YPos} width={Width} height={Height} fill="none" stroke={colorOf(field)} />;
        return FieldType === "Drawing" ? drawn(pointsOf(FieldValue), key) : null;
      })}
      {pen && pen.length > 0 && drawn(pen, "now")}
    </svg>
  );
}

/** What nobody can change by itself: pictures, tables, what isn't built. */
function still(field: Field, opened: Opened): ReactNode {
  const { grids, sheet } = opened;
  const { key, FieldType, FieldName, FieldValue } = field;
  if (FieldType === "Image")
    return FieldName && <LayoutPicture of={key} name={FieldName} ClinicNum={sheet.ClinicNum} />;
  if (FieldType === "PatImage")
    return <PatientPicture of={key} value={FieldValue} pictures={picturesOf(opened, field)} />;
  if (FieldType === "Grid") return <Table field={field} grids={grids} />;
  if (FieldType === "Special") return <NotDrawn of={key}>The tooth chart can't be shown here yet</NotDrawn>;
  return null;
}
const isStill = ({ FieldType }: Field): boolean => ["Image", "PatImage", "Grid", "Special"].includes(FieldType ?? "");

/** Of a text in which one types: how large its place is, and a line, as the letters of a single one stand at the top and not in the middle. */
const roomOf = ({ XPos, YPos, Width, Height, written }: Laid) =>
  ({
    left: size(XPos),
    top: size(YPos),
    "--across": size(Width),
    "--high": size(Height),
    "--line": size((written?.size ?? 0) * (written?.pitch ?? 0)),
  }) as CSSProperties;

/** How high each table is now, measured where it stands, in the units of the paper. A text is measured without the page. */
function useTables(fields: readonly Field[], width: number) {
  const page = useRef<HTMLDivElement>(null);
  const [tables, setTables] = useState<ReadonlyMap<string, number>>(new Map());
  // biome-ignore lint/correctness/useExhaustiveDependencies: the fields are what is measured
  useLayoutEffect(() => {
    const all = page.current?.querySelectorAll<HTMLElement>("[data-measure]") ?? [];
    // To ask how wide the page is makes the browser lay it out at once, so only where a table stands on it.
    const unit = all.length > 0 ? (page.current?.clientWidth ?? 0) / width : 0;
    if (!unit) return;
    const next = new Map([...all].map((one) => [one.dataset.measure ?? "", Math.floor(one.offsetHeight / unit)]));
    setTables((before) =>
      before.size === next.size && [...next].every(([key, height]) => before.get(key) === height) ? before : next,
    );
  }, [fields, width]);
  return { page, tables };
}

interface TextActs {
  put: (key: string, value: string) => void;
  onText: (key: string, at: number | null) => void;
  onPrompt: (key: string) => void;
}
/** A text in which one types. `acts` stays the same one, so that at each key only this text is drawn anew, and what moves with it. */
const Typed = memo(function Typed({
  field,
  id,
  name,
  isLocked,
  acts,
}: {
  field: Laid;
  id: string;
  name: string | undefined;
  isLocked: boolean;
  acts: RefObject<TextActs>;
}) {
  const { key, FieldValue } = field;
  const own = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const Help = use(NoteHelp);
  const [Width, Height] = [Math.max(1, field.Width), Math.max(1, field.Height)];
  const text = {
    id,
    "aria-label": name,
    "aria-required": field.IsRequired || undefined,
    className: styles.input,
    "data-printed": field.FieldType !== "InputField" || undefined,
    style: { ...lettersOf(field), ...roomOf(field) },
    value: FieldValue,
    readOnly: isLocked || field.IsLocked,
    autoComplete: "off",
    spellCheck: false,
    onSelect: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) =>
      acts.current.onText(key, event.currentTarget.selectionStart),
    onClick: () => FieldValue.includes('[Prompt:"') && acts.current.onPrompt(key),
    onChange: (event: { target: HTMLInputElement | HTMLTextAreaElement }) => acts.current.put(key, event.target.value),
  };
  const isLong = grows(field) || FieldValue.includes("\n") || field.Height >= ((field.FontSize ?? 10) * 96 * 2.2) / 72;
  return (
    <>
      {isLong ? <textarea {...text} ref={own} /> : <input {...text} ref={own} />}
      {Help && !text.readOnly && <Help field={own} kind="Sheets" isSilent />}
      {field.written && field.written.pieces.length > 0 && (
        <svg
          className={styles.written}
          style={placeOf({ ...field, Width, Height })}
          viewBox={`${field.XPos} ${field.YPos} ${Width} ${Height}`}
          aria-hidden="true"
        >
          <Lettering field={field} />
        </svg>
      )}
    </>
  );
});

export function SheetPaper({
  opened,
  fields,
  paper,
  isLocked,
  areTextsOpen,
  tool,
  prefix = "field",
  box,
  onChange,
  onText,
  onPrompt,
  onImage,
}: {
  opened: Opened;
  /** As they are now, in the places of the layout. */
  fields: readonly Field[];
  paper: Paper;
  isLocked: boolean;
  /** The printed texts can be changed too. */
  areTextsOpen: boolean;
  tool: Tool;
  /** Before the key of each field, in the name by which it is found on the page. */
  prefix?: string;
  /** What stands in a box for a signature. */
  box: (field: Field) => ReactNode;
  onChange: (fields: readonly Field[]) => void;
  /** In which text somebody is, and where: for an auto note. */
  onText: (key: string, at: number | null) => void;
  /** A text with a prompt that is still open was pressed. */
  onPrompt: (key: string) => void;
  /** An image of the patient was pressed. Without it there is nothing to press. */
  onImage?: (field: Field) => void;
}) {
  const { page, tables } = useTables(fields, paper.width);
  const stood = useRef<ReadonlyMap<string, Laid>>(new Map());
  const { laid, pages } = useMemo(() => {
    const now = laidOut(fields, tables, paper);
    return { laid: settled(stood.current, now.fields), pages: now.pages };
  }, [fields, tables, paper]);
  useEffect(() => {
    stood.current = new Map(laid.map((one) => [one.key, one]));
  }, [laid]);
  const [pen, setPen] = useState<readonly Point[]>([]);
  const height = heightOf(paper, laid);
  const names = useMemo(() => new Map(opened.fields.map((one) => [one.key, nameOf(one, opened.fields)])), [opened]);

  const put = (key: string, FieldValue: string) =>
    onChange(fields.map((one) => (one.key === key ? { ...one, FieldValue } : one)));
  const acts = useRef<TextActs>({ put, onText, onPrompt });
  acts.current = { put, onText, onPrompt };
  const isOpen = (field: Field) =>
    field.FieldType === "InputField" || (areTextsOpen && isText(field) && !field.IsLocked && !isLocked);
  const printed = laid.filter((one) => isText(one) && !isOpen(one));
  // Tab goes as the layout says, and to the rest in the order of the paper.
  const order = (field: Field) => field.TabOrder || Number.MAX_SAFE_INTEGER;
  const controls = laid
    .filter((one) => isOpen(one) || isBox(one) || ["CheckBox", "ComboBox", "ScreenChart"].includes(one.FieldType ?? ""))
    .sort((one, other) => order(one) - order(other) || one.YPos - other.YPos || one.XPos - other.XPos);

  const pointAt = (event: PointerEvent): Point => {
    const place = event.currentTarget.getBoundingClientRect();
    const unit = place.width / paper.width || 1;
    return [Math.round((event.clientX - place.left) / unit), Math.round((event.clientY - place.top) / unit)];
  };
  const erase = (event: PointerEvent) => {
    const found = touched(laid, pointAt(event));
    if (found) onChange(fields.filter(({ key }) => key !== found.key));
  };

  const control = (field: Laid): ReactNode => {
    const { key, FieldValue } = field;
    const shared = {
      id: `${prefix}-${key}`,
      "aria-label": names.get(key),
      "aria-required": field.IsRequired || undefined,
    };
    if (isBox(field))
      return (
        <div key={key} id={`${prefix}-${key}`} className={styles.field} style={placeOf(field)}>
          {box(field)}
        </div>
      );
    if (field.FieldType === "CheckBox")
      return (
        <label key={key} className={styles.tick} style={placeOf(field)}>
          <input
            {...shared}
            type="checkbox"
            checked={isChecked(field)}
            disabled={isLocked}
            onChange={() => onChange(ticked(fields, field))}
          />
        </label>
      );
    if (field.FieldType === "ScreenChart")
      return (
        <div key={key} className={styles.field} style={placeOf(field)}>
          <SealantChart
            field={field}
            id={`${prefix}-${key}`}
            isLocked={isLocked}
            onChange={(value) => put(key, value)}
          />
        </div>
      );
    if (field.FieldType === "ComboBox") {
      const { chosen, choices } = listOf(FieldValue);
      return (
        <select
          key={key}
          {...shared}
          className={styles.list}
          style={{ ...placeOf(field), fontSize: size(field.Height * 0.68) }}
          value={chosen}
          disabled={isLocked}
          onChange={(event) => put(key, withChosen(FieldValue, event.target.value))}
        >
          {!choices.includes(chosen) && <option value={chosen}>{chosen}</option>}
          {choices.map((one) => (
            <option key={one}>{one}</option>
          ))}
        </select>
      );
    }
    return (
      <Typed key={key} field={field} id={`${prefix}-${key}`} name={names.get(key)} isLocked={isLocked} acts={acts} />
    );
  };

  return (
    <div className={styles.around} data-scrolls-sideways="">
      <div
        ref={page}
        className={styles.paper}
        style={{ "--wide": paper.width, height: size(height) } as CSSProperties}
        data-locked={isLocked || undefined}
      >
        {laid.filter(isStill).map((field) => (
          <div key={field.key} className={styles.field} style={placeOf(field)}>
            {still(field, opened)}
            {onImage && !isLocked && field.FieldType === "PatImage" && <OpenImage onOpen={() => onImage(field)} />}
          </div>
        ))}
        {printed.map((field) => (
          <Printed key={field.key} field={field} />
        ))}
        <svg
          className={styles.written}
          style={{ top: 0, left: 0, width: size(paper.width), height: size(height) }}
          viewBox={`0 0 ${paper.width} ${height}`}
          aria-hidden="true"
        >
          {printed.map((field) => (
            <Lettering key={field.key} field={field} />
          ))}
        </svg>
        <Lines fields={laid} width={paper.width} height={height} pen={pen} />
        {controls.map(control)}
        {endsOf(paper, pages).map((end) => (
          <div key={end} className={styles.end} style={{ top: size(end) }} />
        ))}
        {tool !== "type" && !isLocked && (
          <div
            className={styles.over}
            data-tool={tool}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              if (tool === "pen") setPen([pointAt(event)]);
              else erase(event);
            }}
            onPointerMove={(event) => {
              if (tool === "pen" && pen.length > 0) setPen([...pen, pointAt(event)]);
              else if (tool === "eraser" && event.buttons & 1) erase(event);
            }}
            onPointerUp={() => {
              if (pen.length > 1) onChange([...fields, drawingOf(pen, `drawn ${crypto.randomUUID()}`)]);
              setPen([]);
            }}
            onPointerCancel={() => setPen([])}
          />
        )}
        <div className={styles.measures} aria-hidden="true">
          {fields
            .filter((field) => field.FieldType === "Grid" && grows(field))
            .map((field) => (
              <div key={field.key} data-measure={field.key} style={{ width: size(field.Width) }}>
                <Table field={field} grids={opened.grids} />
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
