// SPDX-License-Identifier: AGPL-3.0-or-later
// An appointment view as one edits it: which operatories and providers, and what each appointment shows (FormApptViewEdit.cs).
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { timeFrom, timeTo } from "../../../ui/times";

export type Whole = Schemas["ApptViewWhole"];
type Item = Schemas["ApptViewItem"];
export type Area = Schemas["ApptViewAlignment"];

/** By the names that the database has too. */
export const elements = [
  "Address",
  "AddrNote",
  "Age",
  "ASAP",
  "ASAP[A]",
  "AssistantAbbr",
  "Birthdate",
  "Patient number and name",
  "Patient number",
  "ConfirmedColor",
  "CreditType",
  "DiscountPlan",
  "EstPatientPortion",
  "Guardians",
  "HasDiscount[D]",
  "HasFamilyBalance[$]",
  "HasIns[I]",
  "HmPhone",
  "InsToSend[!]",
  "Insurance",
  "InsuranceColor",
  "IsLate[L]",
  "Lab",
  "LateColor",
  "MedOrPremed[+]",
  "MedUrgNote",
  "NetProduction",
  "Note",
  "PatientName",
  "PatientNameF",
  "PatientNamePref",
  "PatNum",
  "PatNumAndName",
  "PatientWard",
  "PremedFlag",
  "Procs",
  "ProcsColored",
  "Production",
  "Prophy/PerioPastDue[P]",
  "Provider",
  "RecallPastDue[R]",
  "TimeAskedToArrive",
  "VerifyIns[V]",
  "WirelessPhone",
  "WkPhone",
  "PreAuthFlag",
] as const;

/** Their color is that of the ground, not of the letters. */
const onGround: ReadonlySet<string> = new Set([
  "MedOrPremed[+]",
  "HasIns[I]",
  "InsToSend[!]",
  "RecallPastDue[R]",
  "Prophy/PerioPastDue[P]",
  "LateColor",
]);
export const hasGround = ({ kind, name }: Pick<Row, "kind" | "name">): boolean =>
  kind === "element" && onGround.has(name);

const black = -0x1000000;
const white = -1;

export interface Row {
  key: number;
  kind: "element" | "appointment" | "patient";
  /** The element; of a field its name. */
  name: string;
  /** Of a field. */
  field: number;
  color: number;
  area: Area;
  /** Its row in the database, where it has one. */
  item: number | null;
}

export interface Draft {
  Description: string;
  ClinicNum: number;
  operatories: readonly number[];
  providers: readonly number[];
  rows: readonly Row[];
  rowsPerStep: string;
  width: string;
  /** Minutes of the day. */
  scroll: number | null;
  before: number | null;
  after: number | null;
  IsScrollStartDynamic: boolean;
  IsApptBubblesDisabled: boolean;
  OnlyScheduledProvs: boolean;
  OnlyScheduledProvDays: boolean;
  ShowMirroredAppts: boolean;
  WaitingRmName: Schemas["EnumWaitingRmName"];
  StackBehavUR: Schemas["ApptViewStackBehavior"];
  StackBehavLR: Schemas["ApptViewStackBehavior"];
}

export const waitingNames: readonly { value: Draft["WaitingRmName"]; text: string }[] = [
  { value: "LastFirst", text: "Last, First" },
  { value: "FirstLastI", text: "First, Last Initial" },
  { value: "First", text: "First" },
];
export const areas: readonly { value: Area; text: string }[] = [
  { value: "Main", text: "Main List" },
  { value: "UR", text: "Upper Right Corner" },
  { value: "LR", text: "Lower Right Corner" },
];

export interface Names {
  appointment: readonly ListRows["ApptFieldDefs"][];
  patient: readonly ListRows["PatFieldDefs"][];
  /** Which fields show nowhere (Setup > Display Fields). */
  links: readonly ListRows["FieldDefLinks"][];
}

const isHiddenField = (key: number, { links }: Names) =>
  links.some(({ FieldDefNum, FieldDefType }) => FieldDefNum === key && FieldDefType === "Appointment");
const fieldName = (key: number, names: Names) => {
  const name = names.appointment.find(({ ApptFieldDefNum }) => ApptFieldDefNum === key)?.FieldName ?? "";
  return isHiddenField(key, names) ? `${name} (Hidden)` : name;
};

const areaOf = (item: Item): Area => item.ElementAlignment ?? "Main";
const inOrder = (items: readonly Item[]) =>
  items
    .filter(({ OpNum, ProvNum }) => !OpNum && !ProvNum)
    .sort((one, other) => (one.ElementOrder ?? 0) - (other.ElementOrder ?? 0));

const rowOf = (item: Item, key: number, names: Names): Row => {
  const { ApptFieldDefNum, PatFieldDefNum, ElementDesc = "", ElementColor = black } = item;
  const own = ApptFieldDefNum
    ? { kind: "appointment" as const, name: fieldName(ApptFieldDefNum, names), field: ApptFieldDefNum }
    : PatFieldDefNum
      ? {
          kind: "patient" as const,
          name: names.patient.find((one) => one.PatFieldDefNum === PatFieldDefNum)?.FieldName ?? "",
          field: PatFieldDefNum,
        }
      : { kind: "element" as const, name: ElementDesc, field: 0 };
  return { key, ...own, color: ElementColor, area: areaOf(item), item: item.ApptViewItemNum ?? null };
};

const timeOrNone = (text: string | undefined) => timeFrom(text) || null;
const morning = 8 * 60;

/** Without a view a new one. */
export function draftOf(
  whole: Whole | undefined,
  { clinic, names, hasNoBubbles }: { clinic: number; names: Names; hasNoBubbles: boolean },
): Draft {
  const items = whole?.Items ?? [];
  const keys = (name: "OpNum" | "ProvNum") => items.flatMap((item) => (item[name] ? [item[name]] : []));
  return {
    Description: whole?.Description ?? "",
    ClinicNum: whole ? (whole.ClinicNum ?? 0) : clinic,
    operatories: keys("OpNum"),
    providers: keys("ProvNum"),
    rows: inOrder(items).map((item, at) => rowOf(item, at + 1, names)),
    rowsPerStep: String(whole?.RowsPerIncr || 1),
    width: String(whole?.WidthOpMinimum ?? 0),
    scroll: whole ? timeFrom(whole.ApptTimeScrollStart) : morning,
    before: timeOrNone(whole?.OnlySchedBeforeTime),
    after: timeOrNone(whole?.OnlySchedAfterTime),
    IsScrollStartDynamic: whole?.IsScrollStartDynamic ?? false,
    IsApptBubblesDisabled: whole?.IsApptBubblesDisabled ?? hasNoBubbles,
    OnlyScheduledProvs: whole?.OnlyScheduledProvs ?? false,
    OnlyScheduledProvDays: whole?.OnlyScheduledProvDays ?? false,
    ShowMirroredAppts: whole?.ShowMirroredAppts ?? false,
    WaitingRmName: whole?.WaitingRmName ?? "LastFirst",
    StackBehavUR: whole?.StackBehavUR ?? "Vertical",
    StackBehavLR: whole?.StackBehavLR ?? "Vertical",
  };
}

/** Those of the view's clinic; a view of no clinic has all. One that was hidden since stays with its view. */
export const operatoriesFor = (
  all: readonly ListRows["Operatories"][],
  clinic: number,
  first: Draft,
): readonly ListRows["Operatories"][] =>
  all
    .filter(
      ({ OperatoryNum, IsHidden, ClinicNum }) =>
        (!IsHidden || first.operatories.includes(OperatoryNum)) && (clinic === 0 || ClinicNum === clinic),
    )
    .sort((one, other) => one.ItemOrder - other.ItemOrder);

/** What a row can still be made of. */
export function availableIn(draft: Draft, names: Names): readonly Omit<Row, "key" | "item">[] {
  const has = (kind: Row["kind"], name: string, field: number) =>
    draft.rows.some((row) => row.kind === kind && (kind === "element" ? row.name === name : row.field === field));
  const ofKind = (kind: Row["kind"], name: string, field: number) =>
    has(kind, name, field)
      ? []
      : [{ kind, name, field, color: hasGround({ kind, name }) ? white : black, area: "Main" as const }];
  return [
    ...elements.flatMap((name) => ofKind("element", name, 0)),
    ...names.appointment.flatMap(({ ApptFieldDefNum }) =>
      ofKind("appointment", fieldName(ApptFieldDefNum, names), ApptFieldDefNum),
    ),
    ...names.patient
      .filter(({ IsHidden }) => !IsHidden)
      .flatMap(({ PatFieldDefNum, FieldName }) => ofKind("patient", FieldName, PatFieldDefNum)),
  ];
}

export const withRow = (draft: Draft, row: Omit<Row, "key" | "item">): Draft => ({
  ...draft,
  rows: [...draft.rows, { ...row, item: null, key: Math.max(0, ...draft.rows.map(({ key }) => key)) + 1 }],
});

const wholeNumber = (text: string, least: number, most: number) =>
  /^\d+$/.test(text.trim()) && Number(text) >= least && Number(text) <= most;

/** `operatories`: those of the view's clinic that are chosen. */
export function faultOf(draft: Draft, operatories: readonly number[]): string | null {
  if (!wholeNumber(draft.rowsPerStep, 1, 3)) return "Rows per time increment must be a number between 1 and 3.";
  if (draft.providers.length === 0) return "At least one provider must be selected.";
  if (operatories.length === 0) return "At least one operatory must be selected.";
  if (!draft.Description) return "A description must be entered.";
  if (!wholeNumber(draft.width, 0, 2000)) return "Invalid Minimum Op width.";
  if (!draft.rows.some(({ area }) => area === "Main")) return "At least one row type must be displayed.";
  return null;
}

/** The whole view as it is to be. Rows that were there keep their numbers; of a copy nothing has one. */
export function requestOf(
  draft: Draft,
  operatories: readonly number[],
  whole: Whole | undefined,
  isCopy: boolean,
): Schemas["ApptViewSave"] {
  const items = isCopy ? [] : (whole?.Items ?? []);
  const numberOf = (name: "OpNum" | "ProvNum", key: number) => {
    const found = items.find((item) => item[name] === key)?.ApptViewItemNum;
    return found ? { ApptViewItemNum: found } : {};
  };
  const { Description, ClinicNum, IsScrollStartDynamic, IsApptBubblesDisabled, OnlyScheduledProvs } = draft;
  const { OnlyScheduledProvDays, ShowMirroredAppts, WaitingRmName, StackBehavUR, StackBehavLR } = draft;
  const time = (minutes: number | null) => timeTo(OnlyScheduledProvs && minutes ? minutes : 0);
  return {
    ...(whole?.ApptViewNum && !isCopy && { ApptViewNum: whole.ApptViewNum }),
    Description,
    ClinicNum: ClinicNum || null,
    IsScrollStartDynamic,
    IsApptBubblesDisabled,
    OnlyScheduledProvs,
    OnlyScheduledProvDays,
    ShowMirroredAppts,
    WaitingRmName,
    StackBehavUR,
    StackBehavLR,
    RowsPerIncr: Number(draft.rowsPerStep),
    WidthOpMinimum: Number(draft.width),
    ApptTimeScrollStart: timeTo(draft.scroll ?? morning),
    OnlySchedBeforeTime: time(draft.before),
    OnlySchedAfterTime: time(draft.after),
    Items: [
      ...operatories.map((OpNum) => ({ ...numberOf("OpNum", OpNum), OpNum })),
      ...draft.providers.map((ProvNum) => ({ ...numberOf("ProvNum", ProvNum), ProvNum })),
      // Their order within an area is that of the list.
      ...draft.rows.map(({ kind, name, field, color, area, item }) => ({
        ...(item && !isCopy && { ApptViewItemNum: item }),
        ElementDesc: kind === "element" ? name : "",
        ...(kind === "appointment" && { ApptFieldDefNum: field }),
        ...(kind === "patient" && { PatFieldDefNum: field }),
        ElementColor: color,
        ElementAlignment: area,
      })),
    ],
  };
}

/** The view one place earlier or later among those that show. Nothing when it is at the end already. */
export function movedView(
  views: readonly ListRows["ApptViews"][],
  key: number,
  by: 1 | -1,
): { ApptViewNum: number; ItemOrder: number }[] | null {
  const at = views.findIndex(({ ApptViewNum }) => ApptViewNum === key);
  const to = at + by;
  if (at < 0 || to < 0 || to >= views.length) return null;
  const next = [...views];
  next.splice(to, 0, ...next.splice(at, 1));
  return next
    .map(({ ApptViewNum, ItemOrder }, place) => ({ ApptViewNum, ItemOrder: place, was: ItemOrder }))
    .filter(({ ItemOrder, was }) => ItemOrder !== was)
    .map(({ ApptViewNum, ItemOrder }) => ({ ApptViewNum, ItemOrder }));
}
