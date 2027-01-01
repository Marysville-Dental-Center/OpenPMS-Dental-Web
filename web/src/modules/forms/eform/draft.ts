// SPDX-License-Identifier: AGPL-3.0-or-later
// An eForm as it was opened, what is typed and signed on it, and what of that is sent. After EFormWindowSave of the Windows app.
import type { Schemas } from "../../../api/types";
import { type Stroke, signatureSize } from "../../../ui/SignatureBox";
import type { Answers, Field } from "./rules";

type Form = Schemas["EForm"];
/** Where the server lists `SignatureStrokes` on `/eforms`, in `getEFormWhole`: what somebody drew in a box, of a valid signature. */
type Signed = Schemas["EFormWhole"]["Signatures"][number] & {
  Strokes?: readonly (readonly number[])[][];
  BoxWidth?: number;
  BoxHeight?: number;
};
type Whole = Omit<Schemas["EFormWhole"], "Signatures"> & {
  Signatures: readonly Signed[];
  /** Where it lists `UnfinishedForms`: stored for a patient to fill, and not given in yet. */
  IsUnfinished?: boolean;
};
type Save = Schemas["EFormSaveWhole"];
type FieldSave = NonNullable<Save["Fields"]>[number];

/** What the practice keeps about the form, beside its answers. */
export interface Head {
  Description: string;
  DateTimeShown: string | null;
  DateTimeSubmitted: string | null;
  SaveImageCategory: number | null;
  PatNum: number;
}
/** A stored signature as it was drawn, in the box of that time. */
export interface Drawn {
  strokes: readonly Stroke[];
  width: number;
  height: number;
}
export interface Opened {
  /** `null`: nothing of it is stored yet. */
  EFormNum: number | null;
  form: Form;
  head: Head;
  /** In their order. */
  fields: readonly Field[];
  answers: Answers;
  /** Of the boxes that are signed. `isValid`: `null` for one of a signature pad, which only the Windows app can read. */
  signatures: ReadonlyMap<string, { isValid: boolean | null; drawn: Drawn | null }>;
  isMinor: boolean | null | undefined;
  /** It is being filled: what is required may be missing. Nobody imports or prints it yet. */
  isUnfinished: boolean;
  etag: string | undefined;
}
export interface Draft {
  head: Head;
  answers: Answers;
  /** Signed here just now, or cleared (no strokes). */
  signing: ReadonlyMap<string, readonly Stroke[]>;
  /** "None" below a list of medications, which no answer keeps. */
  hasNoMedication: boolean;
  /** Somebody knows that the signatures go with the first changed answer. */
  isUnlocked: boolean;
}

/** A field of which the server says nothing more. */
export const empty: Omit<Field, "key"> = {
  EFormFieldNum: 0,
  EFormNum: 0,
  PatNum: 0,
  FieldType: "TextField",
  DbLink: "",
  ValueLabel: "",
  ValueString: "",
  ItemOrder: 0,
  PickListVis: "",
  PickListDb: "",
  IsHorizStacking: false,
  IsTextWrap: false,
  Width: 0,
  FontScale: 100,
  IsRequired: false,
  ConditionalParent: "",
  ConditionalValue: "",
  LabelAlign: "TopLeft",
  SpaceBelow: -1,
  ReportableName: "",
  IsLocked: false,
  Border: "None",
  IsWidthPercentage: false,
  MinWidth: 0,
  WidthLabel: 0,
  SpaceToRight: -1,
  AutoImport: false,
  PrefillFromGuar: false,
  ValueLabelEnglish: "",
  PickListVisEnglish: "",
  DateTimeSig: null,
};
const isBox = ({ FieldType }: Pick<Field, "FieldType">): boolean => FieldType === "SigBox";

function start(form: Form, given: readonly Schemas["EFormField"][]) {
  const fields = given.map((one, at): Field => ({ ...empty, ...one, key: String(one.EFormFieldNum || `new ${at}`) }));
  return {
    form,
    head: {
      Description: form.Description ?? "",
      DateTimeShown: form.DateTimeShown ?? null,
      DateTimeSubmitted: form.DateTimeSubmitted ?? null,
      SaveImageCategory: form.SaveImageCategory || null,
      PatNum: form.PatNum ?? 0,
    },
    fields,
    // What is in a box for a signature is no answer.
    answers: new Map(fields.filter((one) => !isBox(one)).map(({ key, ValueString }) => [key, ValueString])),
  };
}
export const newForm = ({ EForm, Fields, IsMinor }: Schemas["EFormFilled"], PatNum: number): Opened => ({
  ...start({ ...EForm, PatNum }, Fields),
  EFormNum: null,
  signatures: new Map(),
  isMinor: IsMinor,
  isUnfinished: false,
  etag: undefined,
});
function drawnOf({ Strokes = [], BoxWidth, BoxHeight }: Signed): Drawn | null {
  const strokes = Strokes.map((stroke) => stroke.map(([x = 0, y = 0]) => [x, y] as const)).filter(
    (one) => one.length > 0,
  );
  return strokes.length > 0
    ? { strokes, width: BoxWidth || signatureSize.width, height: BoxHeight || signatureSize.height }
    : null;
}
export const openedOf = (
  { EForm, Fields, Signatures, IsMinor, IsUnfinished = false }: Whole,
  etag: string | null | undefined,
): Opened => ({
  ...start(EForm, Fields),
  EFormNum: EForm.EFormNum ?? null,
  signatures: new Map(
    Signatures.flatMap((one) =>
      one.IsSigned ? [[String(one.EFormFieldNum), { isValid: one.Valid, drawn: drawnOf(one) }] as const] : [],
    ),
  ),
  isMinor: IsMinor,
  isUnfinished: IsUnfinished,
  etag: etag ?? undefined,
});

export const draftOf = ({ head, answers }: Opened): Draft => ({
  head,
  answers,
  signing: new Map(),
  hasNoMedication: false,
  isUnlocked: false,
});

const changedIn = ({ fields, answers }: Opened, draft: Draft): readonly Field[] =>
  fields.filter(({ key }) => answers.has(key) && draft.answers.get(key) !== answers.get(key));
export const isSigned = ({ signatures }: Opened): boolean => signatures.size > 0;
export const isLocked = (opened: Opened, { isUnlocked }: Draft): boolean => isSigned(opened) && !isUnlocked;
export const isChanged = (opened: Opened, draft: Draft): boolean =>
  opened.EFormNum === null ||
  changedIn(opened, draft).length > 0 ||
  draft.signing.size > 0 ||
  Object.entries(opened.head).some(([name, value]) => draft.head[name as keyof Head] !== value);

/** What was signed here just now stood for the answers as they were: it goes, and the page says so. What was stored goes with the save. */
export const withAnswer = (draft: Draft, key: string, answer: string): Draft => ({
  ...draft,
  answers: new Map(draft.answers).set(key, answer),
  signing: new Map(),
});

/** Whether a stored signature would outlast a save now: then ages go on counting by the day of the form, as the API counts them. */
export const staysSigned = (opened: Opened, draft: Draft): boolean =>
  isSigned(opened) && changedIn(opened, draft).length === 0 && !(draft.isUnlocked && draft.signing.size > 0);

export type BoxState = "empty" | "new" | "stored" | "going";
/** `going`: it was signed for other answers, and the save takes it away. */
export function boxOf(opened: Opened, draft: Draft, key: string): BoxState {
  const strokes = draft.signing.get(key);
  if (strokes) return strokes.length > 0 ? "new" : "empty";
  if (!opened.signatures.has(key)) return "empty";
  return changedIn(opened, draft).length > 0 ? "going" : "stored";
}

const signatureOf = (strokes: readonly Stroke[]): NonNullable<FieldSave["Signature"]> =>
  strokes.length === 0
    ? { Clear: true }
    : {
        Strokes: strokes.map((stroke) => stroke.map(([x, y]) => [x, y])),
        BoxWidth: signatureSize.width,
        BoxHeight: signatureSize.height,
      };

/** `null`: nothing is different, and nothing is to be sent. What is being filled is sent all the same: the save is what finishes it. */
export function bodyOf(opened: Opened, draft: Draft): Save | null {
  const { EFormNum, form, fields } = opened;
  const { head, answers, signing, hasNoMedication, isUnlocked } = draft;
  const none = hasNoMedication ? { IsMedicationNone: true } : {};
  if (EFormNum === null) {
    const { EFormNum: _, DateTEdited: __, ...others } = form;
    return {
      EForm: { ...others, ...head },
      Fields: fields.map(
        ({ key, EFormFieldNum: _, EFormNum: __, ValueString: ___, DateTimeSig: ____, ...field }, ItemOrder) => {
          const strokes = signing.get(key) ?? [];
          return {
            ...field,
            PatNum: head.PatNum,
            ItemOrder,
            ...(!isBox(field) && { ValueString: answers.get(key) ?? "" }),
            ...(strokes.length > 0 && { Signature: signatureOf(strokes) }),
          };
        },
      ),
      ...none,
    };
  }
  if (!isChanged(opened, draft) && !opened.isUnfinished) return null;
  const changed = changedIn(opened, draft);
  const names = Object.keys(head) as (keyof Head)[];
  const Fields: FieldSave[] = [
    ...changed.map(({ key, EFormFieldNum }) => ({ EFormFieldNum, ValueString: answers.get(key) ?? "" })),
    ...fields.flatMap(({ key, EFormFieldNum }) => {
      const strokes = signing.get(key);
      return strokes ? [{ EFormFieldNum, Signature: signatureOf(strokes) }] : [];
    }),
  ];
  return {
    EFormNum,
    EForm: {
      // The API wants one of them at least, and this one is as it is stored.
      Description: head.Description,
      ...Object.fromEntries(names.filter((name) => head[name] !== opened.head[name]).map((name) => [name, head[name]])),
    },
    ...(Fields.length > 0 && { Fields }),
    ...(isSigned(opened) && isUnlocked && (changed.length > 0 || signing.size > 0) && { ClearSignatures: true }),
    ...none,
  };
}

/**
 * What a patient gives in, with the one form that they hold: their answers, their signature and when. The web server lets exactly these members
 * through, and refuses a save with any other.
 */
export function handedBody(
  opened: Opened & { EFormNum: number },
  { answers, signing, hasNoMedication }: Draft,
  now: string,
): Save {
  const Fields = opened.fields.flatMap(({ key, EFormFieldNum }): FieldSave[] => {
    const strokes = signing.get(key) ?? [];
    if (strokes.length > 0) return [{ EFormFieldNum, Signature: signatureOf(strokes) }];
    const answer = answers.get(key);
    return answer !== undefined && answer !== opened.answers.get(key) ? [{ EFormFieldNum, ValueString: answer }] : [];
  });
  return {
    EFormNum: opened.EFormNum,
    EForm: { DateTimeSubmitted: now },
    ...(Fields.length > 0 && { Fields }),
    ...(hasNoMedication && { IsMedicationNone: true }),
  };
}

/** Somebody else has saved it meanwhile: what stands here goes over that, whole, as it was seen and signed here. */
export function overwriting(draft: Draft, fresh: Opened): Draft {
  return { ...draft, isUnlocked: draft.isUnlocked || isSigned(fresh) };
}
