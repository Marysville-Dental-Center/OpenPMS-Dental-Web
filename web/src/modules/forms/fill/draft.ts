// SPDX-License-Identifier: AGPL-3.0-or-later
// A sheet as it was opened, what somebody makes of it, and what of that a save sends: only what has changed. After FormSheetFillEdit and
// SheetSaves of the Windows app.
import type { Signer } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type Stroke, signatureOf } from "../../../ui/SignatureBox";
import { newField } from "../layouts";
import {
  autoNoteOf,
  boxNameOf,
  type Field,
  fieldOf,
  isBox,
  isChecked,
  isOneOfSeveral,
  isText,
  nameOf,
  type Sheet,
} from "./paper";
import type { SignatureBox } from "./whose";

type Whole = Schemas["SheetWhole"];
type Save = Schemas["SheetSave"];

/** What the card beside the paper has. */
export interface Head {
  PatNum: number | null;
  Description: string;
  DateTimeSheet: string;
  ShowInTerminal: number;
  InternalNote: string;
  DateTimeSubmitted: string | null;
  IsDeleted: boolean;
}

/** What was done in one box for a signature since the sheet was opened. */
export interface Signing {
  strokes: readonly Stroke[];
  isElectronic: boolean;
  /** The stored signature is to go. */
  isCleared: boolean;
  /** Who signs, when it is somebody else than who is signed in. */
  signer: Signer | null;
}

/** With which question the API shows the pictures of the sheet. */
export type PicturesOf =
  | { SheetNum: number }
  | { SheetDefNum: number; PatNum: number }
  /** One that was chosen just now and isn't on the sheet as it is stored. */
  | { For: "Sheet"; PatNum: number; SheetNum?: number };

export interface Opened {
  /** Null: a new sheet, nothing of which is stored. */
  SheetNum: number | null;
  etag: string | null;
  sheet: Sheet;
  head: Head;
  /** As they show when the page opens. */
  fields: readonly Field[];
  /** As they are stored, by key. */
  stored: ReadonlyMap<string, string>;
  signatures: ReadonlyMap<string, { IsSigned: boolean; Valid: boolean | null }>;
  grids: readonly Schemas["SheetGrid"][];
  pictures: PicturesOf | null;
  /** The sheet that this one was copied from. */
  from: { SheetNum: number; IsPreFill: boolean } | null;
  /** Of a lab slip: the address of its laboratory. Empty when there is none. */
  laboratoryEmail: string;
  /** Somebody has written the text of this new letter elsewhere, and it is kept nowhere yet. */
  isWritten?: boolean;
}

export interface Draft {
  head: Head;
  fields: readonly Field[];
  signing: ReadonlyMap<string, Signing>;
  /** Somebody has unlocked a signed sheet. */
  isUnlocked: boolean;
}

const plain = (text: string): string => text.replace(/\r\n?/g, "\n");
/** As the text boxes of the Windows app write it. */
const asStored = (text: string): string => plain(text).trim().replaceAll("\n", "\r\n");

const headOf = (sheet: Sheet): Head => ({
  PatNum: sheet.PatNum ?? null,
  Description: sheet.Description ?? "",
  DateTimeSheet: sheet.DateTimeSheet ?? "",
  ShowInTerminal: sheet.ShowInTerminal ?? 0,
  InternalNote: plain(sheet.InternalNote ?? ""),
  DateTimeSubmitted: sheet.DateTimeSubmitted ?? null,
  IsDeleted: sheet.IsDeleted ?? false,
});

/** The texts of the auto notes by their numbers. One that is gone leaves the field empty. */
export type AutoNotes = ReadonlyMap<number, string>;

function shown(all: readonly Schemas["SheetField"][], autoNotes: AutoNotes) {
  const fields = all.map((one, index) => fieldOf(one, one.SheetFieldNum ? String(one.SheetFieldNum) : `new ${index}`));
  return {
    stored: new Map(fields.map((one) => [one.key, one.FieldValue])),
    fields: fields.map((one) => {
      const note = autoNoteOf(one.FieldValue);
      const value = note === null ? one.FieldValue : (autoNotes.get(note) ?? "");
      // A size that was never stored would hide the text.
      const size = isText(one) && !((one.FontSize ?? 0) > 0);
      return { ...one, FieldValue: isText(one) ? plain(value) : value, ...(size && { FontSize: 0 }) };
    }),
  };
}

const sized = (fields: readonly Field[], sheet: Sheet): readonly Field[] =>
  fields.map((one) => (isText(one) && !one.FontSize ? { ...one, FontSize: sheet.FontSize || 10 } : one));

export function openedOf(whole: Whole, etag: string | null, notes: AutoNotes): Opened {
  const { Sheet, Fields, Signatures, Grids } = whole;
  const { stored, fields } = shown(Fields, notes);
  const SheetNum = Sheet.SheetNum ?? null;
  return {
    SheetNum,
    etag,
    sheet: Sheet,
    head: headOf(Sheet),
    fields: sized(fields, Sheet),
    stored,
    signatures: new Map(
      Signatures.map(({ SheetFieldNum, IsSigned, Valid }) => [
        String(SheetFieldNum),
        { IsSigned, Valid: Valid ?? null },
      ]),
    ),
    grids: Grids ?? [],
    pictures: SheetNum === null ? null : { SheetNum },
    from: null,
    laboratoryEmail: whole.LaboratoryEmail ?? "",
  };
}

export function newSheet({ Sheet, Fields, Grids }: Schemas["SheetFilled"], notes: AutoNotes): Opened {
  const { stored, fields } = shown(Fields, notes);
  const { SheetDefNum, PatNum } = Sheet;
  return {
    SheetNum: null,
    etag: null,
    sheet: Sheet,
    head: headOf(Sheet),
    fields: sized(fields, Sheet),
    stored,
    signatures: new Map(),
    grids: Grids,
    pictures: SheetDefNum && PatNum ? { SheetDefNum, PatNum } : null,
    from: null,
    laboratoryEmail: "",
  };
}

/** The same answers as a new sheet of today that nobody has signed, given in, or waits for. */
export function copyOf({ Sheet, Fields, Grids }: Whole, now: string, notes: AutoNotes): Opened {
  const { SheetNum = 0, DateTSheetEdited: _, WebFormSheetID: __, DocNum: ___, ...sheet } = Sheet;
  const copy = newSheet(
    {
      Sheet: {
        ...sheet,
        DateTimeSheet: now,
        ShowInTerminal: 0,
        DateTimeSubmitted: null,
        IsWebForm: false,
        IsDeleted: false,
      },
      Fields: Fields.map(({ SheetFieldNum: _, SheetNum: __, DateTimeSig: ___, UserSigned: ____, ...one }) =>
        isBox(one) ? { ...one, FieldValue: "" } : one,
      ),
      Grids: Grids ?? [],
    },
    notes,
  );
  return { ...copy, pictures: { SheetNum }, from: { SheetNum, IsPreFill: false } };
}

/**
 * Somebody else has changed the sheet meanwhile, and one says to go on. The answers then are all as they show here, and not only what was typed
 * here: else a signature that was just made would stand under values that its signer never saw. On a sheet that was locked here nobody could
 * change one, so theirs stay, with the signature over them. Of what stands beside the paper only what was changed here is written: their note
 * stays, and a form that was finished doesn't go back into the kiosk.
 */
export function overwriting(opened: Opened, draft: Draft, fresh: Opened): Draft {
  const ours = headFields.filter((name) => draft.head[name] !== opened.head[name]);
  const head: Head = {
    ...fresh.head,
    ...Object.fromEntries(ours.map((name) => [name, draft.head[name]])),
    // Who goes on takes it back from the deleted ones.
    IsDeleted: draft.head.IsDeleted && fresh.head.IsDeleted,
  };
  if (isLocked(opened, draft) && draft.signing.size === 0) return { ...draftOf(fresh), head };
  const mine = new Set(draft.fields.map(({ key }) => key));
  const others = fresh.fields.filter(
    ({ key, FieldType }) => !mine.has(key) && FieldType !== "Drawing" && FieldType !== "PatImage",
  );
  return { ...draft, head, fields: [...draft.fields, ...others], isUnlocked: true };
}

export const draftOf = ({ head, fields }: Opened): Draft => ({ head, fields, signing: new Map(), isUnlocked: false });

// ---- What it is now --------------------------------------------------------------------------------------------------------------------

export const isSigned = ({ signatures }: Opened): boolean => [...signatures.values()].some(({ IsSigned }) => IsSigned);
/** What was signed is every value, so nothing changes before somebody unlocks it. */
export const isLocked = (opened: Opened, { isUnlocked }: Draft): boolean => isSigned(opened) && !isUnlocked;

/** Of an image of the patient somebody may also change where it stands and how large it is. Its name is the number of its category. */
const ofImage = ["FieldName", "XPos", "YPos", "Width", "Height"] as const satisfies readonly (keyof Field)[];
const imageChanges = (was: Field | undefined, field: Field): Partial<Field> =>
  field.FieldType === "PatImage" && was
    ? Object.fromEntries(ofImage.filter((name) => was[name] !== field[name]).map((name) => [name, field[name]]))
    : {};
const isMoved = (was: Field | undefined, field: Field): boolean => Object.keys(imageChanges(was, field)).length > 0;

export function hasNewValues(opened: Opened, { fields }: Draft): boolean {
  const before = new Map(opened.fields.map((one) => [one.key, one]));
  return (
    fields.length !== opened.fields.length ||
    fields.some((one) => {
      const was = before.get(one.key);
      return was?.FieldValue !== one.FieldValue || isMoved(was, one);
    })
  );
}

export type BoxState =
  | { is: "empty" }
  /** Here, and not saved yet. */
  | { is: "new"; signing: Signing }
  | { is: "stored"; isValid: boolean | null }
  /** It goes with the save: somebody has cleared it, or changed a value. */
  | { is: "going" };

export function boxOf(opened: Opened, draft: Draft, key: string): BoxState {
  const signing = draft.signing.get(key);
  if (signing && (signing.strokes.length > 0 || signing.isElectronic)) return { is: "new", signing };
  const stored = opened.signatures.get(key);
  if (!stored?.IsSigned) return { is: "empty" };
  return signing?.isCleared || hasNewValues(opened, draft) ? { is: "going" } : { is: "stored", isValid: stored.Valid };
}

/** Another value: what was signed here just now no longer holds. */
export const withFields = (draft: Draft, fields: readonly Field[]): Draft => ({
  ...draft,
  fields,
  signing: draft.signing.size > 0 ? new Map() : draft.signing,
});

/** Patient forms, medical histories and consents: a patient gives them in. */
export const isGivenIn = ({ SheetType }: Sheet): boolean =>
  SheetType === "PatientForm" || SheetType === "MedicalHistory" || SheetType === "Consent";

/** A referral letter with a chart or a table of procedures is kept as a PDF, which this page can't make. */
export const isKeptAsPdf = ({ sheet, fields, SheetNum }: Opened): boolean =>
  sheet.SheetType === "ReferralLetter" &&
  SheetNum === null &&
  fields.some(
    ({ FieldType, FieldName }) =>
      (FieldType === "Special" && FieldName === "toothChart") ||
      (FieldType === "Grid" && FieldName === "ReferralLetterProceduresCompleted"),
  );

// ---- What is missing -------------------------------------------------------------------------------------------------------------------

export interface Fault {
  key: string;
  text: string;
}

const inGroup = (one: Field, other: Field): boolean =>
  other.FieldType === "CheckBox" &&
  other.FieldName === one.FieldName &&
  (other.RadioButtonGroup ?? "").toLowerCase() === (one.RadioButtonGroup ?? "").toLowerCase();

/** Nobody but the practice signs there. */
export const isOfPractice = ({ FieldType, IsSigProvRestricted }: Field): boolean =>
  FieldType === "SigBoxPractice" || IsSigProvRestricted === true;

export const isOfPatient = (field: Field): boolean => field.FieldType === "SigBox" && !isOfPractice(field);
export const signatureBoxes = (opened: Opened, draft: Draft): readonly SignatureBox[] =>
  draft.fields.filter(isBox).map((field) => ({
    key: field.key,
    label: boxNameOf(field, draft.fields),
    isSigned: ["new", "stored"].includes(boxOf(opened, draft, field.key).is),
    isOfPractice: isOfPractice(field),
  }));
/** What a consent leaves open, by the names of its fields: the tooth that is to be taken out. On other forms it is the patient who fills in. */
export const openInConsent = ({ sheet }: Opened, { fields }: Draft): readonly string[] =>
  sheet.SheetType !== "Consent"
    ? []
    : fields
        .filter((one) => one.FieldType === "InputField" && one.FieldValue.trim() === "")
        .map((one) => nameOf(one, fields).replace(/\s*:$/, ""));

/** The first thing that must be there and isn't. In a patient's hands nobody is asked for what the practice signs. */
export function missingIn(opened: Opened, draft: Draft, isInHand = false): Fault | null {
  for (const field of draft.fields) {
    if (!isBox(field) || !field.IsRequired || (isInHand && isOfPractice(field))) continue;
    const box = boxOf(opened, draft, field.key);
    const isThere = box.is === "new" || (box.is === "stored" && box.isValid !== false);
    if (!isThere) return { key: field.key, text: "Signature required" };
  }
  for (const field of draft.fields) {
    if (!field.IsRequired) continue;
    const { key, FieldName, FieldValue, RadioButtonGroup, ReportableName } = field;
    if (field.FieldType === "InputField" && !FieldValue.trim()) {
      const name = (FieldName === "misc" && ReportableName?.trim()) || FieldName;
      return { key, text: `You must enter a value for ${name} before continuing.` };
    }
    if (field.FieldType !== "CheckBox" || isChecked(field)) continue;
    if (!isOneOfSeveral(field)) return { key, text: "You must check the required checkbox." };
    if (!draft.fields.some((one) => inGroup(field, one) && isChecked(one)))
      return { key, text: `You must select a value for radio button group '${RadioButtonGroup || FieldName}'.` };
  }
  return null;
}

export function wrongState({ sheet }: Opened, { fields }: Draft): Fault | null {
  if (sheet.SheetType !== "PatientForm") return null;
  const state = fields.find(
    ({ FieldType, FieldName, FieldValue }) =>
      FieldType === "InputField" && FieldName === "State" && ![0, 2].includes(FieldValue.trim().length),
  );
  return state ? { key: state.key, text: "The State field must be exactly two characters in length." } : null;
}

// ---- What is saved ---------------------------------------------------------------------------------------------------------------------

/** Those who sign in this save beside who is signed in, each once. */
export function signersIn({ signing }: Draft): readonly Signer[] {
  const found = new Map<number, Signer>();
  for (const { signer, strokes, isElectronic } of signing.values())
    if (signer && (strokes.length > 0 || isElectronic)) found.set(signer.User.UserNum, signer);
  return [...found.values()];
}

function signatureIn(signing: Signing | undefined, isAmongOthers: boolean, own: number) {
  if (!signing) return undefined;
  const who = isAmongOthers ? { SignerUserNum: signing.signer?.User.UserNum ?? own } : {};
  if (signing.strokes.length > 0) return { ...signatureOf(signing.strokes), ...who };
  if (signing.isElectronic) return { Digital: true, ...who };
  return signing.isCleared ? { Clear: true } : undefined;
}

const headFields = [
  "PatNum",
  "Description",
  "DateTimeSheet",
  "ShowInTerminal",
  "InternalNote",
  "DateTimeSubmitted",
  "IsDeleted",
] as const satisfies readonly (keyof Head)[];

export interface How {
  /** It goes on paper or to the kiosk: something may still be missing. */
  RequiredSkipped?: true;
  ToKiosk?: true;
  /** The patient fills it, on a device that the staff has handed over. */
  InKiosk?: true;
}
/** `isForHand`: the last save of the staff before a patient gets the sheet. Only this page knows it. */
export interface Saving extends How {
  isForHand?: true;
}

/** What Save sends; null when nothing has changed. `own` is who is signed in. */
export function bodyOf(opened: Opened, draft: Draft, own: number, saving: Saving = {}): Save | null {
  const { isForHand, ...how } = saving;
  const isAmongOthers = signersIn(draft).length > 0;
  const { head } = draft;
  const signatureFor = (key: string) => signatureIn(draft.signing.get(key), isAmongOthers, own);
  const before = new Map(opened.fields.map((one) => [one.key, one]));
  const sentNew = (field: Field) => {
    const { key, ...rest } = field;
    const Signature = isBox(field) ? signatureFor(key) : undefined;
    const stored = opened.stored.get(key);
    // What nobody has touched goes as the layout has it, with its spaces and line ends.
    const isAsIs =
      stored !== undefined && autoNoteOf(stored) === null && before.get(key)?.FieldValue === field.FieldValue;
    const value = isAsIs ? stored : isText(field) ? asStored(field.FieldValue) : field.FieldValue;
    return { ...newField({ ...rest, FieldValue: value }), ...(Signature && { Signature }) };
  };
  if (opened.SheetNum === null) {
    const { SheetNum: _, DateTSheetEdited: __, ...sheet } = opened.sheet;
    const InternalNote = asStored(head.InternalNote);
    return { Sheet: { ...sheet, ...head, InternalNote }, Fields: draft.fields.map(sentNew), ...how };
  }

  const isStillLocked = isSigned(opened) && !(draft.isUnlocked && hasNewValues(opened, draft));
  let isAnyField = draft.fields.length !== opened.fields.length;
  const fields = draft.fields.map((field): NonNullable<Save["Fields"]>[number] => {
    const was = before.get(field.key);
    if (!was) {
      isAnyField = true;
      return sentNew(field);
    }
    const changes = imageChanges(was, field);
    if (Object.keys(changes).length > 0) {
      isAnyField = true;
      // The API leaves a new place of a signed sheet aside, as it is no value. The same image anew is one.
      if (isSigned(opened) && !isStillLocked && field.FieldValue === was.FieldValue) return sentNew(field);
    }
    const Signature = isBox(field) ? signatureFor(field.key) : undefined;
    const isTyped = field.FieldValue !== was.FieldValue;
    const value = isText(field) ? asStored(field.FieldValue) : field.FieldValue;
    const isNew = value !== opened.stored.get(field.key) && plain(value) !== plain(opened.stored.get(field.key) ?? "");
    // The text of an auto note takes the place of its number with the first save of the staff that may change a value.
    const isNote = !how.InKiosk && !isStillLocked && autoNoteOf(opened.stored.get(field.key) ?? "") !== null;
    const isSent = isNew && (isTyped || isNote);
    const FontSize = field.FontSize === was.FontSize ? undefined : field.FontSize;
    // A patient reads and signs the text of the auto note, so it is stored before they have it, also when nothing else was changed.
    if ((isTyped && isNew) || Signature || FontSize !== undefined || (isForHand && isSent)) isAnyField = true;
    return {
      SheetFieldNum: field.SheetFieldNum ?? null,
      ...(isSent && !isBox(field) && { FieldValue: value }),
      ...changes,
      ...(FontSize !== undefined && { FontSize }),
      ...(Signature && { Signature }),
    };
  });
  const isHeadChanged = headFields.filter((name) => head[name] !== opened.head[name]);
  if (!isAnyField && isHeadChanged.length === 0 && !how.ToKiosk) return null;
  const changes = Object.fromEntries(
    isHeadChanged.map((name) => [name, name === "InternalNote" ? asStored(head.InternalNote) : head[name]]),
  );
  return {
    SheetNum: opened.SheetNum,
    Sheet: changes,
    ...(isAnyField && { Fields: fields }),
    ...(isAnyField && isSigned(opened) && draft.isUnlocked && !how.InKiosk && { ClearSignatures: true }),
    ...how,
  };
}

/** Whether the staff has something to save before a patient gets it. */
export const isHandSaveDue = (opened: Opened, draft: Draft): boolean =>
  bodyOf(opened, draft, 0, { isForHand: true }) !== null;

/** Whether somebody would lose something by leaving. A new sheet counts only once something was done with it. */
export function isChanged(opened: Opened, draft: Draft): boolean {
  if (opened.SheetNum !== null) return bodyOf(opened, draft, 0) !== null;
  return (
    opened.isWritten === true ||
    hasNewValues(opened, draft) ||
    headFields.some((name) => draft.head[name] !== opened.head[name]) ||
    [...draft.signing.values()].some(({ strokes, isElectronic }) => strokes.length > 0 || isElectronic)
  );
}
