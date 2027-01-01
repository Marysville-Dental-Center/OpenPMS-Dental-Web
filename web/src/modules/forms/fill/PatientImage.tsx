// SPDX-License-Identifier: AGPL-3.0-or-later
// One image of the patient on a sheet: which one, where it stands, how large it is. After FormSheetFieldEditPatImage and FormSheetFieldAdd of the
// Windows app. It changes the sheet that one fills; the sheet's own Save stores it.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { Inside } from "../../../app/Inside";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "./PatientImage.module.css";
import { type Field, fieldOf, type Paper, pagesOf } from "./paper";

type Row = Schemas["ImagesModuleRow"];

const mountWord = "MountNum:";
/** What the field has for it: the number of a document, or the word and the number of a mount. */
const valueIn = (row: Row): string => (row.MountNum !== undefined ? `${mountWord}${row.MountNum}` : `${row.DocNum}`);
const pickedIn = (value: string) => {
  const isMount = value.startsWith(mountWord);
  const number = Number(isMount ? value.slice(mountWord.length) : value);
  if (!value || !Number.isInteger(number) || number < 1) return undefined;
  return isMount ? { MountNum: number } : { DocNum: number };
};

/** These sheets have no image of a patient. */
export const hasImages = (SheetType: string | undefined): boolean =>
  !["DepositSlip", "ERA", "ERAGridHeader", "ChartModule"].includes(SheetType ?? "");

const sides = [
  { name: "XPos", label: "X Pos", least: -100 },
  { name: "YPos", label: "Y Pos", least: -100 },
  { name: "Width", label: "Width", least: 1 },
  { name: "Height", label: "Height", least: 1 },
] as const;
const largest = 2000;
type Side = (typeof sides)[number]["name"];
type Typed = Record<Side, string>;

const numberIn = (text: string): number | null => (/^-?\d{1,5}$/.test(text.trim()) ? Number(text) : null);

/** Why one of the four can't stand. The image must end on the last page. */
function faultOf(name: Side, typed: Typed, bottom: number): string | undefined {
  const side = sides.find((one) => one.name === name);
  const number = numberIn(typed[name]);
  const least = side?.least ?? 0;
  const most = name === "YPos" ? Math.min(largest, bottom - (numberIn(typed.Height) ?? 0)) : largest;
  if (number !== null && number >= least && number <= most) return undefined;
  return most < least ? "The image is too high for the page." : `A whole number from ${least} to ${most}.`;
}

/** The place on the paper that opens it. */
export const OpenImage = ({ onOpen }: { onOpen: () => void }) => (
  <button
    type="button"
    className={styles.open}
    aria-label="Edit Image Field"
    title="Edit Image Field"
    onClick={onOpen}
  />
);

export function PatientImage({
  field,
  PatNum,
  SheetNum,
  paper,
  fields,
  onApply,
  onDelete,
  onClose,
}: {
  /** Null: a new one. */
  field: Field | null;
  PatNum: number;
  SheetNum: number | null;
  paper: Paper;
  /** All of the sheet, for its pages. */
  fields: readonly Field[];
  onApply: (changed: Field) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const zone = useInPractice();
  const [start] = useState(
    () =>
      field ??
      fieldOf({ FieldType: "PatImage", XPos: 0, YPos: 0, Width: 100, Height: 100 }, `image ${crypto.randomUUID()}`),
  );
  const [image, setImage] = useState({ FieldValue: start.FieldValue, FieldName: start.FieldName });
  const [typed, setTyped] = useState<Typed>({
    XPos: String(start.XPos),
    YPos: String(start.YPos),
    Width: String(start.Width),
    Height: String(start.Height),
  });
  const [isChoosing, setChoosing] = useState(field === null);
  const chosenFor = { For: "Sheet" as const, ...(SheetNum !== null && { SheetNum }) };
  const list = useApi("getImagesToChoose", { Path: { PatNum }, Query: chosenFor });

  const now = pickedIn(image.FieldValue);
  const row = now && list.data?.data.Images.find((one) => valueIn(one) === image.FieldValue);
  const day = row?.DateCreated ? shortDate(zone(row.DateCreated).day) : "";
  const nameNow = !now
    ? "None"
    : row
      ? [day, row.Description].filter(Boolean).join(" ") || "Without a description"
      : list.data
        ? "It isn't among the patient's images any more."
        : list.error
          ? `It can't be read now. ${troubleOf(list.error).text}`
          : "";

  const bottom = pagesOf(paper, fields) * (paper.height - paper.top - paper.bottom) + paper.top - 1;
  const faults = sides.map(({ name }) => faultOf(name, typed, bottom));
  const isWrong = faults.some(Boolean);
  const isUnsaved =
    image.FieldValue !== start.FieldValue || sides.some(({ name }) => numberIn(typed[name]) !== start[name]);

  const apply = () => {
    const places = Object.fromEntries(sides.map(({ name }) => [name, numberIn(typed[name])])) as Record<Side, number>;
    onClose();
    onApply({ ...start, ...image, ...places });
  };
  const remove = async () => {
    const isSure = await ask({
      title: "Delete this image from the form?",
      text: "It stays among the patient's images.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    onClose();
    onDelete();
  };

  if (isChoosing)
    return (
      <Panel title={field ? "Edit Image Field" : "Add Patient Image"} isWide isUnsaved={isUnsaved} onClose={onClose}>
        <Inside
          id="image-picker"
          PatNum={PatNum}
          chosenFor={chosenFor}
          now={now}
          onPick={(_, picked) => {
            setImage({ FieldValue: valueIn(picked), FieldName: String(picked.DocCategory ?? 0) });
            setChoosing(false);
          }}
          onCancel={() => (now || field ? setChoosing(false) : onClose())}
        />
      </Panel>
    );
  return (
    <Panel
      title={field ? "Edit Image Field" : "Add Patient Image"}
      isUnsaved={isUnsaved}
      hasCancel
      onClose={onClose}
      buttons={
        <Button
          kind="primary"
          onPress={apply}
          {...(isWrong
            ? { why: "Please fix data entry errors first." }
            : !field && !now && { why: "Choose an image first." })}
        >
          {field ? "Apply" : "Put on the form"}
        </Button>
      }
    >
      <div className={styles.form}>
        <Facts facts={[{ name: now && "MountNum" in now ? "Mount" : "Document", value: nameNow }]} />
        <div className={styles.buttons}>
          <Button onPress={() => setChoosing(true)}>Change</Button>
          {field && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </div>
        <div className={styles.places}>
          {sides.map(({ name, label }, index) => (
            <TextField
              key={name}
              label={label}
              value={typed[name]}
              fault={faults[index]}
              inputMode="numeric"
              onChange={(value) => setTyped((before) => ({ ...before, [name]: value }))}
            />
          ))}
        </div>
        <p className={styles.hint}>In hundredths of an inch, from the top left of the paper.</p>
      </div>
    </Panel>
  );
}
